-- HyzerCaddy Self-Service Cloud Account & Backup Deletion
-- Satisfies Google Play Account Deletion requirements for optional email-OTP accounts.
-- Strictly scoped to auth.uid(); removes the caller's personal backup, submitted reports,
-- published shared courses/layouts, unlinks hosted live league director references,
-- and deletes the caller's auth.users record.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in before deleting your cloud account.';
  end if;

  delete from public.user_personal_backups where user_id = v_uid;
  delete from public.course_reports where reporter_id = v_uid;
  update public.live_league_events
    set director_user_id = null
    where director_user_id = v_uid;
  delete from public.course_layouts where creator_id = v_uid;
  delete from public.courses where creator_id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
