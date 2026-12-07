-- HyzerCaddy Personal Cloud Backup & Cross-Device Sync
-- Apply to Supabase project (e.g. byeiowzimnghawzsnrdq) via Supabase SQL Editor or CLI.
-- Strictly private per authenticated user (RLS enforced by auth.uid() = user_id).
-- Stores each user's personal profile, disc bag, caddy book, saved courses/layouts,
-- finished round history, priority starting holes, and bag tag roster/history.

create table if not exists public.user_personal_backups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  schema_version integer not null default 1 check (schema_version >= 1),
  revision integer not null default 1 check (revision >= 1),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_personal_backups enable row level security;

drop policy if exists user_personal_backups_select_own on public.user_personal_backups;
create policy user_personal_backups_select_own on public.user_personal_backups
  for select using (auth.uid() = user_id);

drop policy if exists user_personal_backups_insert_own on public.user_personal_backups;
create policy user_personal_backups_insert_own on public.user_personal_backups
  for insert with check (auth.uid() is not null and auth.uid() = user_id);

drop policy if exists user_personal_backups_update_own on public.user_personal_backups;
create policy user_personal_backups_update_own on public.user_personal_backups
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists user_personal_backups_delete_own on public.user_personal_backups;
create policy user_personal_backups_delete_own on public.user_personal_backups
  for delete using (auth.uid() = user_id);

-- Atomic RPCs (SECURITY INVOKER so RLS enforces auth.uid() = user_id)
create or replace function public.get_personal_backup()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'revision', b.revision,
    'updatedAt', b.updated_at,
    'payload', b.payload
  )
  from public.user_personal_backups b
  where b.user_id = auth.uid();
$$;

create or replace function public.upsert_personal_backup(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.user_personal_backups%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in to back up and sync your personal data.';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Personal backup payload must be a JSON object.';
  end if;

  insert into public.user_personal_backups (user_id, schema_version, revision, payload, created_at, updated_at)
  values (v_uid, 1, 1, p_payload, now(), now())
  on conflict (user_id) do update
  set revision = public.user_personal_backups.revision + 1,
      payload = excluded.payload,
      updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'revision', v_row.revision,
    'updatedAt', v_row.updated_at,
    'payload', v_row.payload
  );
end;
$$;

revoke all on function public.get_personal_backup() from public;
revoke all on function public.upsert_personal_backup(jsonb) from public;
grant execute on function public.get_personal_backup() to authenticated;
grant execute on function public.upsert_personal_backup(jsonb) to authenticated;
