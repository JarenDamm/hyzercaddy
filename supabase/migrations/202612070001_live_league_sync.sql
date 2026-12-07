-- HyzerCaddy Live Multi-Card League Sync & Public Standings
-- Apply to Supabase project (e.g. byeiowzimnghawzsnrdq) via Supabase SQL Editor or CLI.
-- Separates public read-only event standings from private buy-ins (never stored here)
-- and protects score/CTP writes with per-card SHA-256 hashed scorekeeper codes + director secret.

create extension if not exists pgcrypto;

-- 1. Core live league tables (RLS locked down; access strictly via SECURITY DEFINER RPCs)
create table if not exists public.live_league_events (
  id uuid primary key default gen_random_uuid(),
  event_code text not null unique,
  format text not null check (format in ('doubles', 'bag-tags')),
  title text not null check (length(trim(title)) > 0),
  course_id text not null,
  course_name text not null,
  course_snapshot jsonb not null,
  round_mode text not null default 'random' check (round_mode in ('fixed', 'random')),
  ctp_hole_indices integer[] not null default '{}',
  confirmed_ctp_winners jsonb not null default '{}'::jsonb,
  director_user_id uuid references auth.users(id),
  director_secret_hash text not null,
  status text not null default 'live' check (status in ('live', 'finalized')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.live_league_cards (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.live_league_events(id) on delete cascade,
  card_index integer not null check (card_index >= 0),
  starting_hole_index integer not null check (starting_hole_index >= 0),
  starting_hole_number integer not null check (starting_hole_number >= 1),
  scorekeeper_code_hash text not null,
  participants jsonb not null default '[]'::jsonb,
  scores jsonb not null default '[]'::jsonb,
  submission_version integer not null default 0 check (submission_version >= 0),
  last_submitted_at timestamptz,
  unique (event_id, card_index)
);

create table if not exists public.live_league_ctp_reports (
  id text primary key,
  event_id uuid not null references public.live_league_events(id) on delete cascade,
  card_id uuid not null references public.live_league_cards(id) on delete cascade,
  hole_index integer not null check (hole_index >= 0),
  hole_number integer not null check (hole_number >= 1),
  player_name text not null check (length(trim(player_name)) > 0),
  recorded_at timestamptz not null,
  submitted_at timestamptz not null default now()
);

create index if not exists idx_live_league_events_code
  on public.live_league_events (event_code);
create index if not exists idx_live_league_cards_event
  on public.live_league_cards (event_id, card_index);
create index if not exists idx_live_league_ctp_event
  on public.live_league_ctp_reports (event_id, hole_index, recorded_at);

alter table public.live_league_events enable row level security;
alter table public.live_league_cards enable row level security;
alter table public.live_league_ctp_reports enable row level security;

-- Revoke direct table access from anon/authenticated; RPCs control every read/write projection.
revoke all on public.live_league_events from anon, authenticated;
revoke all on public.live_league_cards from anon, authenticated;
revoke all on public.live_league_ctp_reports from anon, authenticated;

-- 2. Internal helpers
create or replace function public.generate_league_code(p_len integer)
returns text
language plpgsql
set search_path = public, extensions
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := gen_random_bytes(p_len);
  v_out text := '';
  v_i integer;
  v_idx integer;
begin
  for v_i in 0..(p_len - 1) loop
    v_idx := (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1;
    v_out := v_out || substr(v_alphabet, v_idx, 1);
  end loop;
  return v_out;
end;
$$;

create or replace function public.build_live_league_snapshot(p_event_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'id', e.id,
    'eventCode', e.event_code,
    'format', e.format,
    'title', e.title,
    'courseId', e.course_id,
    'courseName', e.course_name,
    'courseSnapshot', e.course_snapshot,
    'roundMode', e.round_mode,
    'ctpHoleIndices', coalesce(to_jsonb(e.ctp_hole_indices), '[]'::jsonb),
    'confirmedCtpWinners', coalesce(e.confirmed_ctp_winners, '{}'::jsonb),
    'status', e.status,
    'updatedAt', e.updated_at,
    'cards', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'cardIndex', c.card_index,
          'startingHoleIndex', c.starting_hole_index,
          'startingHoleNumber', c.starting_hole_number,
          'participants', c.participants,
          'scores', c.scores,
          'submissionVersion', c.submission_version,
          'lastSubmittedAt', c.last_submitted_at
        ) order by c.card_index
      )
      from public.live_league_cards c
      where c.event_id = e.id
    ), '[]'::jsonb),
    'ctpReports', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'cardId', r.card_id,
          'holeIndex', r.hole_index,
          'holeNumber', r.hole_number,
          'playerName', r.player_name,
          'recordedAt', r.recorded_at
        ) order by r.recorded_at asc, r.submitted_at asc
      )
      from public.live_league_ctp_reports r
      where r.event_id = e.id
    ), '[]'::jsonb)
  )
  from public.live_league_events e
  where e.id = p_event_id;
$$;

-- 3. Publish a live league event & generate Event Code + per-card Scorekeeper Codes
create or replace function public.publish_live_league_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_format text := coalesce(p_payload->>'format', '');
  v_title text := trim(coalesce(p_payload->>'title', ''));
  v_course_id text := trim(coalesce(p_payload->>'courseId', ''));
  v_course_name text := trim(coalesce(p_payload->>'courseName', ''));
  v_course_snapshot jsonb := p_payload->'courseSnapshot';
  v_round_mode text := case when p_payload->>'roundMode' = 'fixed' then 'fixed' else 'random' end;
  v_ctp_holes integer[] := coalesce(
    (select array_agg(v::int order by v::int)
     from jsonb_array_elements_text(coalesce(p_payload->'ctpHoleIndices', '[]'::jsonb)) v),
    '{}'::integer[]
  );
  v_cards jsonb := p_payload->'cards';
  v_event_code text;
  v_director_secret text := encode(gen_random_bytes(16), 'hex');
  v_event_id uuid;
  v_card jsonb;
  v_card_idx integer := 0;
  v_card_id uuid;
  v_card_code text;
  v_card_codes jsonb := '{}'::jsonb;
  v_attempt integer := 0;
begin
  if v_format not in ('doubles', 'bag-tags') then
    raise exception 'League format must be doubles or bag-tags.';
  end if;
  if length(v_title) = 0 or length(v_course_id) = 0 or v_course_snapshot is null then
    raise exception 'Event title and complete course snapshot are required.';
  end if;
  if v_cards is null or jsonb_typeof(v_cards) <> 'array' or jsonb_array_length(v_cards) < 1 then
    raise exception 'Publish at least one starting card before going live.';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_event_code := public.generate_league_code(6);
    exit when not exists (select 1 from public.live_league_events where event_code = v_event_code);
    if v_attempt > 20 then
      raise exception 'Could not allocate a unique event code. Please retry.';
    end if;
  end loop;

  insert into public.live_league_events (
    event_code, format, title, course_id, course_name, course_snapshot,
    round_mode, ctp_hole_indices, director_user_id, director_secret_hash
  ) values (
    v_event_code,
    v_format,
    v_title,
    v_course_id,
    v_course_name,
    v_course_snapshot,
    v_round_mode,
    v_ctp_holes,
    auth.uid(),
    encode(digest(v_director_secret, 'sha256'), 'hex')
  )
  returning id into v_event_id;

  for v_card in select * from jsonb_array_elements(v_cards) loop
    v_card_code := public.generate_league_code(4);
    insert into public.live_league_cards (
      event_id, card_index, starting_hole_index, starting_hole_number,
      scorekeeper_code_hash, participants
    ) values (
      v_event_id,
      v_card_idx,
      coalesce((v_card->>'startingHoleIndex')::int, 0),
      coalesce((v_card->>'startingHoleNumber')::int, 1),
      encode(digest(upper(v_card_code), 'sha256'), 'hex'),
      coalesce(v_card->'participants', '[]'::jsonb)
    )
    returning id into v_card_id;

    v_card_codes := v_card_codes || jsonb_build_object(v_card_id::text, v_card_code);
    v_card_idx := v_card_idx + 1;
  end loop;

  return jsonb_build_object(
    'snapshot', public.build_live_league_snapshot(v_event_id),
    'directorSecret', v_director_secret,
    'cardCodes', v_card_codes
  );
end;
$$;

-- 4. Public read-only standings lookup by 6-char Event Code
create or replace function public.get_live_league_event(p_event_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_event_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_event_id uuid;
begin
  if length(v_code) < 4 then
    raise exception 'Enter a valid event code.';
  end if;
  select id into v_event_id from public.live_league_events where event_code = v_code;
  if v_event_id is null then
    raise exception 'No live league event found for code %.', v_code;
  end if;
  return public.build_live_league_snapshot(v_event_id);
end;
$$;

-- 5. Claim a designated card using Event Code + 4-char Scorekeeper Code
create or replace function public.claim_live_league_card(
  p_event_code text,
  p_scorekeeper_code text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_event_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_card_code text := upper(regexp_replace(coalesce(p_scorekeeper_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_event_id uuid;
  v_card record;
begin
  if length(v_code) < 4 or length(v_card_code) < 4 then
    raise exception 'Enter both the event code and your card scorekeeper code.';
  end if;
  select id into v_event_id from public.live_league_events where event_code = v_code;
  if v_event_id is null then
    raise exception 'No live league event found for code %.', v_code;
  end if;

  select id, card_index, starting_hole_number
  into v_card
  from public.live_league_cards
  where event_id = v_event_id
    and scorekeeper_code_hash = encode(digest(v_card_code, 'sha256'), 'hex')
  limit 1;

  if not found then
    raise exception 'That scorekeeper code does not match any card in event %.', v_code;
  end if;

  return jsonb_build_object(
    'cardId', v_card.id,
    'cardIndex', v_card.card_index,
    'startingHoleNumber', v_card.starting_hole_number,
    'snapshot', public.build_live_league_snapshot(v_event_id)
  );
end;
$$;

-- 6. Submit card scores & CTP reports (authorized via card scorekeeper code or director secret)
create or replace function public.submit_live_card_progress(
  p_event_code text,
  p_card_id uuid,
  p_scorekeeper_code text,
  p_scores jsonb,
  p_ctp_reports jsonb default '[]'::jsonb,
  p_client_version integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_event_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_secret_clean text := trim(coalesce(p_scorekeeper_code, ''));
  v_code_upper text := upper(regexp_replace(v_secret_clean, '[^A-Za-z0-9]', '', 'g'));
  v_event public.live_league_events%rowtype;
  v_card public.live_league_cards%rowtype;
  v_authorized boolean := false;
  v_report jsonb;
  v_next_version integer;
begin
  select * into v_event from public.live_league_events where event_code = v_code;
  if not found then
    raise exception 'Live league event % was not found.', v_code;
  end if;

  select * into v_card
  from public.live_league_cards
  where id = p_card_id and event_id = v_event.id;
  if not found then
    raise exception 'That card does not belong to event %.', v_code;
  end if;

  if v_card.scorekeeper_code_hash = encode(digest(v_code_upper, 'sha256'), 'hex') then
    v_authorized := true;
  elsif v_event.director_secret_hash = encode(digest(v_secret_clean, 'sha256'), 'hex') then
    v_authorized := true;
  elsif auth.uid() is not null and v_event.director_user_id = auth.uid() then
    v_authorized := true;
  end if;

  if not v_authorized then
    raise exception 'Invalid scorekeeper code for this card.';
  end if;

  -- Idempotent CTP report upsert keyed by client UUID (preserves late-arriving offline claims).
  if p_ctp_reports is not null and jsonb_typeof(p_ctp_reports) = 'array' then
    for v_report in select * from jsonb_array_elements(p_ctp_reports) loop
      if length(trim(coalesce(v_report->>'id', ''))) > 0
         and length(trim(coalesce(v_report->>'playerName', ''))) > 0 then
        insert into public.live_league_ctp_reports (
          id, event_id, card_id, hole_index, hole_number, player_name, recorded_at
        ) values (
          trim(v_report->>'id'),
          v_event.id,
          v_card.id,
          coalesce((v_report->>'holeIndex')::int, 0),
          coalesce((v_report->>'holeNumber')::int, 1),
          trim(v_report->>'playerName'),
          coalesce((v_report->>'recordedAt')::timestamptz, now())
        )
        on conflict (id) do nothing;
      end if;
    end loop;
  end if;

  -- Apply latest score snapshot monotonically (accepts retries at same/higher version).
  v_next_version := greatest(v_card.submission_version, coalesce(p_client_version, 1));
  if coalesce(p_client_version, 1) >= v_card.submission_version then
    update public.live_league_cards
    set scores = coalesce(p_scores, '[]'::jsonb),
        submission_version = v_next_version,
        last_submitted_at = now()
    where id = v_card.id;
  end if;

  update public.live_league_events
  set updated_at = now()
  where id = v_event.id;

  return public.build_live_league_snapshot(v_event.id);
end;
$$;

-- 7. Director updates (confirmed CTP winners & event finalization)
create or replace function public.update_live_league_director_state(
  p_event_code text,
  p_director_secret text,
  p_confirmed_ctp_winners jsonb default null,
  p_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_event_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_event public.live_league_events%rowtype;
  v_authorized boolean := false;
begin
  select * into v_event from public.live_league_events where event_code = v_code;
  if not found then
    raise exception 'Live league event % was not found.', v_code;
  end if;

  if v_event.director_secret_hash = encode(digest(trim(coalesce(p_director_secret, '')), 'sha256'), 'hex') then
    v_authorized := true;
  elsif auth.uid() is not null and v_event.director_user_id = auth.uid() then
    v_authorized := true;
  end if;

  if not v_authorized then
    raise exception 'Only the event director can update official event state.';
  end if;

  update public.live_league_events
  set confirmed_ctp_winners = coalesce(p_confirmed_ctp_winners, confirmed_ctp_winners),
      status = case when p_status in ('live', 'finalized') then p_status else status end,
      updated_at = now()
  where id = v_event.id;

  return public.build_live_league_snapshot(v_event.id);
end;
$$;

revoke execute on function public.generate_league_code(integer) from public;
revoke execute on function public.build_live_league_snapshot(uuid) from public;
grant execute on function public.publish_live_league_event(jsonb) to anon, authenticated;
grant execute on function public.get_live_league_event(text) to anon, authenticated;
grant execute on function public.claim_live_league_card(text, text) to anon, authenticated;
grant execute on function public.submit_live_card_progress(text, uuid, text, jsonb, jsonb, integer) to anon, authenticated;
grant execute on function public.update_live_league_director_state(text, text, jsonb, text) to anon, authenticated;
