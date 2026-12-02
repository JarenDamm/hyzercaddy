-- HyzerCaddy Shared Courses, Creator Ownership, and Correction Reports
-- Apply to Supabase project (e.g. byeiowzimnghawzsnrdq) via Supabase SQL Editor or CLI.
-- Enforces public reads of published courses, creator-only writes on parent + child tables,
-- atomic complete-course publishing, consistent revision downloads, and private correction reports.

create extension if not exists pgcrypto;

-- 1. Core shared course tables
create table if not exists public.courses (
  id uuid primary key,
  creator_id uuid not null references auth.users(id),
  name text not null check (length(trim(name)) > 0),
  city text not null default '',
  region text not null default '',
  country text not null default '',
  location_note text not null default '',
  revision integer not null default 1 check (revision >= 1),
  intended_hole_count integer not null check (intended_hole_count between 1 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.course_holes (
  id uuid primary key,
  course_id uuid not null references public.courses(id) on delete cascade,
  hole_number integer not null check (hole_number >= 1),
  label text not null default '',
  default_par integer not null check (default_par between 1 and 20),
  movable_baskets boolean not null default false,
  notes text not null default '',
  unique (course_id, hole_number)
);

create table if not exists public.course_tees (
  id uuid primary key,
  course_id uuid not null references public.courses(id) on delete cascade,
  hole_id uuid not null references public.course_holes(id) on delete cascade,
  sort_order integer not null check (sort_order >= 0),
  label text not null check (length(trim(label)) > 0)
);

create table if not exists public.course_baskets (
  id uuid primary key,
  course_id uuid not null references public.courses(id) on delete cascade,
  hole_id uuid not null references public.course_holes(id) on delete cascade,
  sort_order integer not null check (sort_order >= 0),
  label text not null check (length(trim(label)) > 0)
);

create table if not exists public.course_par_overrides (
  course_id uuid not null references public.courses(id) on delete cascade,
  hole_id uuid not null references public.course_holes(id) on delete cascade,
  tee_id uuid not null references public.course_tees(id) on delete cascade,
  basket_id uuid not null references public.course_baskets(id) on delete cascade,
  par integer not null check (par between 1 and 20),
  primary key (hole_id, tee_id, basket_id)
);

create table if not exists public.course_reports (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  hole_number integer check (hole_number is null or hole_number >= 1),
  reporter_id uuid not null references auth.users(id),
  note text not null check (length(trim(note)) > 0),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists idx_courses_name_loc
  on public.courses (lower(name), lower(city), lower(region), lower(country));
create index if not exists idx_course_holes_course on public.course_holes (course_id, hole_number);
create index if not exists idx_course_tees_hole on public.course_tees (hole_id, sort_order);
create index if not exists idx_course_baskets_hole on public.course_baskets (hole_id, sort_order);
create index if not exists idx_course_reports_course on public.course_reports (course_id, status, created_at desc);

-- 2. Prevent ownership transfer on ordinary updates and restrict report edits
create or replace function public.prevent_course_owner_change()
returns trigger
language plpgsql
as $$
begin
  if new.creator_id is distinct from old.creator_id then
    raise exception 'Course ownership cannot be transferred through ordinary updates.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_course_owner_change on public.courses;
create trigger trg_prevent_course_owner_change
  before update on public.courses
  for each row execute function public.prevent_course_owner_change();

create or replace function public.prevent_report_tampering()
returns trigger
language plpgsql
as $$
begin
  if new.course_id is distinct from old.course_id
     or new.hole_number is distinct from old.hole_number
     or new.reporter_id is distinct from old.reporter_id
     or new.note is distinct from old.note then
    raise exception 'Only report resolution status may be updated.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_report_tampering on public.course_reports;
create trigger trg_prevent_report_tampering
  before update on public.course_reports
  for each row execute function public.prevent_report_tampering();

-- 3. Row-Level Security (RLS)
alter table public.courses enable row level security;
alter table public.course_holes enable row level security;
alter table public.course_tees enable row level security;
alter table public.course_baskets enable row level security;
alter table public.course_par_overrides enable row level security;
alter table public.course_reports enable row level security;

-- Public read for published course data
drop policy if exists courses_public_read on public.courses;
create policy courses_public_read on public.courses
  for select using (true);

drop policy if exists course_holes_public_read on public.course_holes;
create policy course_holes_public_read on public.course_holes
  for select using (true);

drop policy if exists course_tees_public_read on public.course_tees;
create policy course_tees_public_read on public.course_tees
  for select using (true);

drop policy if exists course_baskets_public_read on public.course_baskets;
create policy course_baskets_public_read on public.course_baskets
  for select using (true);

drop policy if exists course_par_overrides_public_read on public.course_par_overrides;
create policy course_par_overrides_public_read on public.course_par_overrides
  for select using (true);

-- Creator-only mutations on courses
drop policy if exists courses_creator_insert on public.courses;
create policy courses_creator_insert on public.courses
  for insert with check (auth.uid() is not null and auth.uid() = creator_id);

drop policy if exists courses_creator_update on public.courses;
create policy courses_creator_update on public.courses
  for update using (auth.uid() = creator_id) with check (auth.uid() = creator_id);

drop policy if exists courses_creator_delete on public.courses;
create policy courses_creator_delete on public.courses
  for delete using (auth.uid() = creator_id);

-- Creator-only mutations on child tables (verified via parent course ownership)
drop policy if exists course_holes_creator_all on public.course_holes;
create policy course_holes_creator_all on public.course_holes
  for all
  using (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()))
  with check (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()));

drop policy if exists course_tees_creator_all on public.course_tees;
create policy course_tees_creator_all on public.course_tees
  for all
  using (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()))
  with check (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()));

drop policy if exists course_baskets_creator_all on public.course_baskets;
create policy course_baskets_creator_all on public.course_baskets
  for all
  using (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()))
  with check (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()));

drop policy if exists course_par_overrides_creator_all on public.course_par_overrides;
create policy course_par_overrides_creator_all on public.course_par_overrides
  for all
  using (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()))
  with check (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()));

-- Correction reports: visible ONLY to sender and course creator; never public.
drop policy if exists course_reports_select_sender_or_creator on public.course_reports;
create policy course_reports_select_sender_or_creator on public.course_reports
  for select using (
    auth.uid() = reporter_id
    or exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid())
  );

drop policy if exists course_reports_insert_authenticated on public.course_reports;
create policy course_reports_insert_authenticated on public.course_reports
  for insert with check (
    auth.uid() is not null
    and auth.uid() = reporter_id
    and status = 'open'
  );

drop policy if exists course_reports_update_creator_only on public.course_reports;
create policy course_reports_update_creator_only on public.course_reports
  for update
  using (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()))
  with check (exists (select 1 from public.courses c where c.id = course_id and c.creator_id = auth.uid()));

-- 4. Atomic publish_course RPC (SECURITY INVOKER so RLS is enforced)
create or replace function public.publish_course(p_course jsonb)
returns jsonb
language plpgsql
security invoker
as $$
declare
  v_uid uuid := auth.uid();
  v_course_id uuid;
  v_name text;
  v_intended int;
  v_holes jsonb;
  v_existing public.courses%rowtype;
  v_next_revision int := 1;
  v_now timestamptz := now();
  v_hole jsonb;
  v_hole_id uuid;
  v_hole_num int;
  v_tee jsonb;
  v_tee_idx int;
  v_basket jsonb;
  v_basket_idx int;
  v_override_key text;
  v_override_val text;
  v_parts text[];
begin
  if v_uid is null then
    raise exception 'Authentication required to publish a shared course.';
  end if;

  v_course_id := (p_course->>'id')::uuid;
  v_name := trim(coalesce(p_course->>'name', ''));
  v_intended := (p_course->>'intendedHoleCount')::int;
  v_holes := p_course->'holes';

  if length(v_name) = 0 then
    raise exception 'Course name is required.';
  end if;
  if v_intended is null or v_intended < 1 or v_intended > 99 then
    raise exception 'Intended hole count must be between 1 and 99.';
  end if;
  if v_holes is null or jsonb_typeof(v_holes) <> 'array' or jsonb_array_length(v_holes) <> v_intended then
    raise exception 'All % intended holes must be configured before publishing.', v_intended;
  end if;

  -- Check existing course ownership and compute next revision
  select * into v_existing from public.courses where id = v_course_id;
  if found then
    if v_existing.creator_id <> v_uid then
      raise exception 'Only the course creator may edit this shared course.';
    end if;
    v_next_revision := v_existing.revision + 1;
    update public.courses
    set name = v_name,
        city = coalesce(p_course->>'city', ''),
        region = coalesce(p_course->>'region', ''),
        country = coalesce(p_course->>'country', ''),
        location_note = coalesce(p_course->>'locationNote', ''),
        revision = v_next_revision,
        intended_hole_count = v_intended,
        updated_at = v_now
    where id = v_course_id;
    delete from public.course_holes where course_id = v_course_id;
  else
    insert into public.courses (
      id, creator_id, name, city, region, country, location_note,
      revision, intended_hole_count, created_at, updated_at
    ) values (
      v_course_id, v_uid, v_name,
      coalesce(p_course->>'city', ''),
      coalesce(p_course->>'region', ''),
      coalesce(p_course->>'country', ''),
      coalesce(p_course->>'locationNote', ''),
      1, v_intended, v_now, v_now
    );
  end if;

  -- Insert all holes, tees, baskets, and par overrides atomically
  for v_hole_num in 1..v_intended loop
    v_hole := v_holes->(v_hole_num - 1);
    v_hole_id := (v_hole->>'id')::uuid;

    if coalesce(jsonb_array_length(v_hole->'tees'), 0) < 1
       or coalesce(jsonb_array_length(v_hole->'baskets'), 0) < 1 then
      raise exception 'Hole % must have at least one tee and one basket position.', v_hole_num;
    end if;

    insert into public.course_holes (
      id, course_id, hole_number, label, default_par, movable_baskets, notes
    ) values (
      v_hole_id,
      v_course_id,
      v_hole_num,
      coalesce(v_hole->>'label', ''),
      (v_hole->>'defaultPar')::int,
      coalesce((v_hole->>'movableBaskets')::boolean, false),
      coalesce(v_hole->>'notes', '')
    );

    v_tee_idx := 0;
    for v_tee in select * from jsonb_array_elements(v_hole->'tees') loop
      if length(trim(coalesce(v_tee->>'label', ''))) = 0 then
        raise exception 'Hole % has an unlabeled tee.', v_hole_num;
      end if;
      insert into public.course_tees (id, course_id, hole_id, sort_order, label)
      values ((v_tee->>'id')::uuid, v_course_id, v_hole_id, v_tee_idx, trim(v_tee->>'label'));
      v_tee_idx := v_tee_idx + 1;
    end loop;

    v_basket_idx := 0;
    for v_basket in select * from jsonb_array_elements(v_hole->'baskets') loop
      if length(trim(coalesce(v_basket->>'label', ''))) = 0 then
        raise exception 'Hole % has an unlabeled basket position.', v_hole_num;
      end if;
      insert into public.course_baskets (id, course_id, hole_id, sort_order, label)
      values ((v_basket->>'id')::uuid, v_course_id, v_hole_id, v_basket_idx, trim(v_basket->>'label'));
      v_basket_idx := v_basket_idx + 1;
    end loop;

    if v_hole ? 'parOverrides' and jsonb_typeof(v_hole->'parOverrides') = 'object' then
      for v_override_key, v_override_val in select * from jsonb_each_text(v_hole->'parOverrides') loop
        v_parts := string_to_array(v_override_key, ':');
        if array_length(v_parts, 1) = 2 then
          insert into public.course_par_overrides (course_id, hole_id, tee_id, basket_id, par)
          values (v_course_id, v_hole_id, v_parts[1]::uuid, v_parts[2]::uuid, v_override_val::int);
        end if;
      end loop;
    end if;
  end loop;

  return public.get_course_revision(v_course_id);
end;
$$;

-- 5. Transactional full-revision read RPC
create or replace function public.get_course_revision(p_course_id uuid)
returns jsonb
language sql
stable
security invoker
as $$
  select jsonb_build_object(
    'schemaVersion', 1,
    'id', c.id,
    'creatorId', c.creator_id,
    'origin', 'shared',
    'name', c.name,
    'city', c.city,
    'region', c.region,
    'country', c.country,
    'locationNote', c.location_note,
    'revision', c.revision,
    'intendedHoleCount', c.intended_hole_count,
    'createdAt', c.created_at,
    'updatedAt', c.updated_at,
    'holes', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', h.id,
          'number', h.hole_number,
          'label', h.label,
          'defaultPar', h.default_par,
          'movableBaskets', h.movable_baskets,
          'notes', h.notes,
          'tees', coalesce((
            select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label) order by t.sort_order)
            from public.course_tees t where t.hole_id = h.id
          ), '[]'::jsonb),
          'baskets', coalesce((
            select jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label) order by b.sort_order)
            from public.course_baskets b where b.hole_id = h.id
          ), '[]'::jsonb),
          'parOverrides', coalesce((
            select jsonb_object_agg(o.tee_id::text || ':' || o.basket_id::text, o.par)
            from public.course_par_overrides o where o.hole_id = h.id
          ), '{}'::jsonb)
        ) order by h.hole_number
      )
      from public.course_holes h where h.course_id = c.id
    ), '[]'::jsonb)
  )
  from public.courses c
  where c.id = p_course_id;
$$;

-- 6. Search courses & advisory duplicate check RPC
create or replace function public.search_courses(
  p_query text default '',
  p_city text default '',
  p_region text default '',
  p_country text default ''
)
returns table (
  id uuid,
  creator_id uuid,
  name text,
  city text,
  region text,
  country text,
  location_note text,
  revision integer,
  intended_hole_count integer,
  updated_at timestamptz
)
language sql
stable
security invoker
as $$
  select
    c.id, c.creator_id, c.name, c.city, c.region, c.country,
    c.location_note, c.revision, c.intended_hole_count, c.updated_at
  from public.courses c
  where (trim(coalesce(p_query, '')) = '' or c.name ilike '%' || trim(p_query) || '%' or c.location_note ilike '%' || trim(p_query) || '%')
    and (trim(coalesce(p_city, '')) = '' or c.city ilike '%' || trim(p_city) || '%')
    and (trim(coalesce(p_region, '')) = '' or c.region ilike '%' || trim(p_region) || '%')
    and (trim(coalesce(p_country, '')) = '' or c.country ilike '%' || trim(p_country) || '%')
  order by c.updated_at desc
  limit 40;
$$;
