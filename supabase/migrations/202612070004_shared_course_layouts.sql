-- HyzerCaddy Cloud-Shared Official Course Layouts
-- Apply to Supabase project (e.g. byeiowzimnghawzsnrdq) via Supabase SQL Editor or CLI.
-- Allows a shared course's creator to publish official predefined layouts alongside the course,
-- and allows any player downloading the shared course to pull those layouts for offline play.

create table if not exists public.course_layouts (
  id uuid primary key,
  course_id uuid not null references public.courses(id) on delete cascade,
  creator_id uuid not null references auth.users(id),
  name text not null check (length(trim(name)) > 0),
  holes jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_course_layouts_course
  on public.course_layouts (course_id, updated_at desc);

alter table public.course_layouts enable row level security;

drop policy if exists course_layouts_public_read on public.course_layouts;
create policy course_layouts_public_read on public.course_layouts
  for select using (true);

drop policy if exists course_layouts_creator_all on public.course_layouts;
create policy course_layouts_creator_all on public.course_layouts
  for all
  using (
    exists (
      select 1 from public.courses c
      where c.id = course_id and c.creator_id = auth.uid()
    )
  )
  with check (
    auth.uid() = creator_id
    and exists (
      select 1 from public.courses c
      where c.id = course_id and c.creator_id = auth.uid()
    )
  );

-- List all official shared layouts for a shared course
create or replace function public.list_shared_course_layouts(p_course_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'schemaVersion', 1,
        'id', l.id,
        'courseId', l.course_id,
        'name', l.name,
        'holes', l.holes,
        'createdAt', l.created_at,
        'updatedAt', l.updated_at
      ) order by l.updated_at desc
    ),
    '[]'::jsonb
  )
  from public.course_layouts l
  where l.course_id = p_course_id;
$$;

-- Publish or update an official layout for a creator-owned shared course
create or replace function public.publish_shared_course_layout(p_layout jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_layout_id uuid;
  v_course_id uuid;
  v_name text;
  v_holes jsonb;
  v_now timestamptz := now();
  v_row public.course_layouts%rowtype;
begin
  if v_uid is null then
    raise exception 'Sign in to publish an official course layout.';
  end if;

  v_layout_id := (p_layout->>'id')::uuid;
  v_course_id := (p_layout->>'courseId')::uuid;
  v_name := trim(coalesce(p_layout->>'name', ''));
  v_holes := p_layout->'holes';

  if length(v_name) = 0 then
    raise exception 'Layout name is required.';
  end if;
  if v_holes is null or jsonb_typeof(v_holes) <> 'array' or jsonb_array_length(v_holes) < 1 then
    raise exception 'Layout must contain at least one hole.';
  end if;

  if not exists (
    select 1 from public.courses c
    where c.id = v_course_id and c.creator_id = v_uid
  ) then
    raise exception 'Only the course creator can publish official layouts for this shared course.';
  end if;

  insert into public.course_layouts (id, course_id, creator_id, name, holes, created_at, updated_at)
  values (v_layout_id, v_course_id, v_uid, v_name, v_holes, v_now, v_now)
  on conflict (id) do update
  set name = excluded.name,
      holes = excluded.holes,
      updated_at = v_now
  returning * into v_row;

  return jsonb_build_object(
    'schemaVersion', 1,
    'id', v_row.id,
    'courseId', v_row.course_id,
    'name', v_row.name,
    'holes', v_row.holes,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at
  );
end;
$$;

grant execute on function public.list_shared_course_layouts(uuid) to anon, authenticated;
grant execute on function public.publish_shared_course_layout(jsonb) to authenticated;
