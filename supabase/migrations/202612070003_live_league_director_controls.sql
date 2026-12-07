-- HyzerCaddy Live League Director Controls (Finalize Lock, Reissue Card Code, Score Override)
-- Apply to Supabase project (e.g. byeiowzimnghawzsnrdq) via Supabase SQL Editor or CLI.

-- 1. Update submit_live_card_progress to reject non-director writes once event is finalized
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
  v_is_director boolean := false;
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

  if v_event.director_secret_hash = encode(digest(v_secret_clean, 'sha256'), 'hex')
     or (auth.uid() is not null and v_event.director_user_id = auth.uid()) then
    v_is_director := true;
    v_authorized := true;
  elsif v_card.scorekeeper_code_hash = encode(digest(v_code_upper, 'sha256'), 'hex') then
    v_authorized := true;
  end if;

  if not v_authorized then
    raise exception 'Invalid or revoked scorekeeper code for this card.';
  end if;

  if v_event.status = 'finalized' and not v_is_director then
    raise exception 'Event % is finalized. Ask the League Director for score corrections.', v_code;
  end if;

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

-- 2. Reissue a card's 4-char scorekeeper code (revokes prior scorekeeper code immediately)
create or replace function public.reissue_live_card_code(
  p_event_code text,
  p_card_id uuid,
  p_director_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_event_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_event public.live_league_events%rowtype;
  v_card public.live_league_cards%rowtype;
  v_authorized boolean := false;
  v_new_code text;
begin
  select * into v_event from public.live_league_events where event_code = v_code;
  if not found then
    raise exception 'Live league event % was not found.', v_code;
  end if;

  if v_event.director_secret_hash = encode(digest(trim(coalesce(p_director_secret, '')), 'sha256'), 'hex')
     or (auth.uid() is not null and v_event.director_user_id = auth.uid()) then
    v_authorized := true;
  end if;

  if not v_authorized then
    raise exception 'Only the event director can reissue a card scorekeeper code.';
  end if;

  select * into v_card from public.live_league_cards where id = p_card_id and event_id = v_event.id;
  if not found then
    raise exception 'That card does not belong to event %.', v_code;
  end if;

  v_new_code := public.generate_league_code(4);
  update public.live_league_cards
  set scorekeeper_code_hash = encode(digest(upper(v_new_code), 'sha256'), 'hex')
  where id = v_card.id;

  update public.live_league_events
  set updated_at = now()
  where id = v_event.id;

  return jsonb_build_object(
    'cardId', v_card.id,
    'scorekeeperCode', v_new_code,
    'snapshot', public.build_live_league_snapshot(v_event.id)
  );
end;
$$;

-- 3. Director score override (bumps submission_version so stale offline writes cannot overwrite)
create or replace function public.director_override_live_card_scores(
  p_event_code text,
  p_card_id uuid,
  p_director_secret text,
  p_scores jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_event_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_event public.live_league_events%rowtype;
  v_card public.live_league_cards%rowtype;
  v_authorized boolean := false;
begin
  select * into v_event from public.live_league_events where event_code = v_code;
  if not found then
    raise exception 'Live league event % was not found.', v_code;
  end if;

  if v_event.director_secret_hash = encode(digest(trim(coalesce(p_director_secret, '')), 'sha256'), 'hex')
     or (auth.uid() is not null and v_event.director_user_id = auth.uid()) then
    v_authorized := true;
  end if;

  if not v_authorized then
    raise exception 'Only the event director can override card scores.';
  end if;

  select * into v_card from public.live_league_cards where id = p_card_id and event_id = v_event.id;
  if not found then
    raise exception 'That card does not belong to event %.', v_code;
  end if;

  update public.live_league_cards
  set scores = coalesce(p_scores, '[]'::jsonb),
      submission_version = submission_version + 1,
      last_submitted_at = now()
  where id = v_card.id;

  update public.live_league_events
  set updated_at = now()
  where id = v_event.id;

  return public.build_live_league_snapshot(v_event.id);
end;
$$;

grant execute on function public.reissue_live_card_code(text, uuid, text) to anon, authenticated;
grant execute on function public.director_override_live_card_scores(text, uuid, text, jsonb) to anon, authenticated;
