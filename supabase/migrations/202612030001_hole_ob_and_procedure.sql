-- Additive migration: split hole notes into OB definition (ob_notes) and Play procedure (play_procedure)
-- Safe to run on an existing HyzerCaddy Supabase database; preserves legacy notes column.

alter table public.course_holes
  add column if not exists ob_notes text not null default '',
  add column if not exists play_procedure text not null default '';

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

  for v_hole_num in 1..v_intended loop
    v_hole := v_holes->(v_hole_num - 1);
    v_hole_id := (v_hole->>'id')::uuid;

    if coalesce(jsonb_array_length(v_hole->'tees'), 0) < 1
       or coalesce(jsonb_array_length(v_hole->'baskets'), 0) < 1 then
      raise exception 'Hole % must have at least one tee and one basket position.', v_hole_num;
    end if;

    insert into public.course_holes (
      id, course_id, hole_number, label, default_par, movable_baskets, ob_notes, play_procedure, notes
    ) values (
      v_hole_id,
      v_course_id,
      v_hole_num,
      coalesce(v_hole->>'label', ''),
      (v_hole->>'defaultPar')::int,
      coalesce((v_hole->>'movableBaskets')::boolean, false),
      coalesce(v_hole->>'obNotes', ''),
      coalesce(v_hole->>'playProcedure', ''),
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
          'obNotes', h.ob_notes,
          'playProcedure', h.play_procedure,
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
