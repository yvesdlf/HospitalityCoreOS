-- ---------------------------------------------------------------------------
-- HSK-004: a room inspection follows a versioned checklist, and what fails
-- becomes work
-- ---------------------------------------------------------------------------
-- Until now an inspection was a pass or fail, a score typed by hand and a
-- free-text finding. Two inspectors scored the same room differently, and a
-- broken lamp written in the findings went nowhere.
--
-- Checklists:
--   - A checklist is a list of items, each with a key, a label, whether it is
--     critical (a failed critical item fails the room) and whether a failure
--     is a maintenance job rather than a cleaning one.
--   - It can apply to one room type or to every room.
--   - It is versioned. A change makes a new version and retires the old one;
--     no version is edited or deleted. An inspection keeps a copy of the
--     items it was made against, so last year's inspection still reads as it
--     was answered.
--   - Changes go only through save_housekeeping_checklist, with HOUSEKEEPING
--     write, and every version is stamped with who made it and when.
--
-- An inspection against a checklist:
--   - answers every item, passed or not;
--   - cannot pass with a critical item failed;
--   - gets its score from the answers (items passed out of items), not typed;
--   - writes its findings from the failed items when none are typed;
--   - must use a checklist meant for that room's type, or for every room.
--
-- Not enforced, deliberately for now: an inspection without a checklist is
-- still accepted, as before, so the demo seed's 145 inspections and the
-- older suites keep working. The screen always uses the checklist when the
-- venue has one. Making it required is a one-line rule once the seed is
-- rewritten; until then it is listed as a gap in PROGRESS.
--
-- What fails becomes work, in the same transaction as the inspection:
--   - A failed room gets a new cleaning task for today, the venue's day, with
--     the failed items in its note. It goes back to the attendant who cleaned
--     it if they are still rostered, and is otherwise left unassigned for a
--     supervisor. That is the rota rule (0056); the inspection does not get
--     round it.
--   - Each failed maintenance item raises a work order (source INSPECTION),
--     whether or not the room passed. A loose tile in a clean room is still
--     a loose tile.
--     The inspector may have no Maintenance access, and a broken lamp should
--     not wait for that. So the work order is raised by the system, the way
--     0155 raises scheduled reports: the caller's claims are cleared for that
--     one insert, and raised_by_email names the inspector.
--   - The inspection row records the task and work orders it created.
--
-- Starting data: every venue gets one "Room inspection" checklist through
-- organization_seeders (AGENTS.md section 6), never a bare insert here.
-- Decided on yves's behalf: the default list's eight items and which of them
-- are critical (bed, bathroom, hair and stains, guest items left) or
-- maintenance (anything broken or not working).
-- ---------------------------------------------------------------------------

create table if not exists public.housekeeping_checklists (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations (id) on delete cascade,
  family_id        uuid not null,
  name             text not null check (btrim(name) <> ''),
  room_type_id     uuid references public.room_types (id) on delete set null,
  version          integer not null check (version > 0),
  items            jsonb not null,
  active           boolean not null default true,
  created_by_email text,
  created_at       timestamptz not null default now(),
  retired_at       timestamptz,
  unique (family_id, version)
);
create unique index if not exists housekeeping_checklists_one_active
  on public.housekeeping_checklists (family_id) where active;

alter table public.housekeeping_checklists enable row level security;
revoke all on public.housekeeping_checklists from anon, authenticated;
grant select on public.housekeeping_checklists to authenticated;
drop policy if exists housekeeping_checklists_read on public.housekeeping_checklists;
create policy housekeeping_checklists_read on public.housekeeping_checklists for select to authenticated
  using (org_id in (select public.auth_org_ids()) and public.can_read_section('HOUSEKEEPING', org_id));

create or replace function public.refuse_housekeeping_checklist_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('hcos.checklist_write', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'a checklist is changed by saving a new version, never edited or deleted';
end $$;
drop trigger if exists zz_housekeeping_checklists_guard on public.housekeeping_checklists;
create trigger zz_housekeeping_checklists_guard before insert or update or delete on public.housekeeping_checklists
  for each row execute function public.refuse_housekeeping_checklist_edit();

-- Items: [{key, label, critical, maintenance}], keys unique and non-empty.
create or replace function public.housekeeping_checklist_items_ok(p_items jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then 'a checklist needs at least one item'
    when exists (select 1 from jsonb_array_elements(p_items) i
                  where btrim(coalesce(i ->> 'key', '')) = '' or btrim(coalesce(i ->> 'label', '')) = '')
      then 'every item needs a key and a label'
    when (select count(distinct i ->> 'key') from jsonb_array_elements(p_items) i) <> jsonb_array_length(p_items)
      then 'two items have the same key'
  end
$$;

create or replace function public.save_housekeeping_checklist(
  p_org uuid, p_family uuid, p_name text, p_room_type uuid, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  bad text := public.housekeeping_checklist_items_ok(p_items);
  fam uuid := coalesce(p_family, gen_random_uuid());
  next_version integer;
  id_out uuid;
begin
  if not public.can_write_section('HOUSEKEEPING', p_org) then
    raise exception 'changing an inspection checklist needs Housekeeping write access' using errcode = '42501';
  end if;
  if bad is not null then raise exception '%', bad using errcode = '23514'; end if;
  if p_family is not null and not exists (select 1 from public.housekeeping_checklists c where c.family_id = p_family and c.org_id = p_org) then
    raise exception 'that checklist is not this venue''s' using errcode = '42501';
  end if;
  select coalesce(max(version), 0) + 1 into next_version from public.housekeeping_checklists where family_id = fam;

  perform set_config('hcos.checklist_write', 'on', true);
  update public.housekeeping_checklists set active = false, retired_at = now() where family_id = fam and active;
  insert into public.housekeeping_checklists (org_id, family_id, name, room_type_id, version, items, created_by_email)
  values (p_org, fam, btrim(p_name), p_room_type, next_version,
          (select jsonb_agg(jsonb_build_object(
             'key', btrim(i ->> 'key'), 'label', btrim(i ->> 'label'),
             'critical', coalesce((i ->> 'critical')::boolean, false),
             'maintenance', coalesce((i ->> 'maintenance')::boolean, false)) order by o)
             from jsonb_array_elements(p_items) with ordinality as x(i, o)),
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''))
  returning id into id_out;
  perform set_config('hcos.checklist_write', '', true);
  return id_out;
end $$;

create or replace function public.retire_housekeeping_checklist(p_family uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o uuid;
begin
  select org_id into o from public.housekeeping_checklists where family_id = p_family limit 1;
  if o is null or not public.can_write_section('HOUSEKEEPING', o) then
    raise exception 'retiring an inspection checklist needs Housekeeping write access' using errcode = '42501';
  end if;
  perform set_config('hcos.checklist_write', 'on', true);
  update public.housekeeping_checklists set active = false, retired_at = now() where family_id = p_family and active;
  perform set_config('hcos.checklist_write', '', true);
end $$;

revoke all on function public.save_housekeeping_checklist(uuid, uuid, text, uuid, jsonb),
                       public.retire_housekeeping_checklist(uuid) from public, anon;
grant execute on function public.save_housekeeping_checklist(uuid, uuid, text, uuid, jsonb),
                          public.retire_housekeeping_checklist(uuid) to authenticated;

-- The starting checklist, through the seeder registry.
create or replace function public.seed_housekeeping_checklist(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.housekeeping_checklists where org_id = p_org) then return; end if;
  perform set_config('hcos.checklist_write', 'on', true);
  insert into public.housekeeping_checklists (org_id, family_id, name, version, items, created_by_email)
  values (p_org, gen_random_uuid(), 'Room inspection', 1, jsonb_build_array(
    jsonb_build_object('key', 'bed', 'label', 'Bed made, linen clean and unstained', 'critical', true, 'maintenance', false),
    jsonb_build_object('key', 'bathroom', 'label', 'Bathroom clean: toilet, shower, basin, mirror', 'critical', true, 'maintenance', false),
    jsonb_build_object('key', 'hair', 'label', 'No hair, stains or marks on surfaces and floor', 'critical', true, 'maintenance', false),
    jsonb_build_object('key', 'left_items', 'label', 'Nothing left by the last guest', 'critical', true, 'maintenance', false),
    jsonb_build_object('key', 'amenities', 'label', 'Towels, toiletries and amenities stocked', 'critical', false, 'maintenance', false),
    jsonb_build_object('key', 'bins', 'label', 'Bins emptied and lined', 'critical', false, 'maintenance', false),
    jsonb_build_object('key', 'working', 'label', 'Lights, air conditioning, TV, safe and phone working', 'critical', false, 'maintenance', true),
    jsonb_build_object('key', 'damage', 'label', 'No damage to furniture, walls, fittings or windows', 'critical', false, 'maintenance', true)
  ), 'system');
  perform set_config('hcos.checklist_write', '', true);
end $$;

-- A seeder writes into any venue it is handed, so nobody signed in may call it (test 23).
revoke all on function public.seed_housekeeping_checklist(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
values (115, 'seed_housekeeping_checklist', 'The default room inspection checklist. 0292.')
on conflict do nothing;

select public.seed_housekeeping_checklist(o.id) from public.organizations o;

-- The inspection's copy of what it was answered against, and what it raised.
alter table public.housekeeping_inspections
  add column if not exists checklist_id       uuid references public.housekeeping_checklists (id),
  add column if not exists checklist_version  integer,
  add column if not exists items_at_the_time  jsonb,
  add column if not exists answers            jsonb,
  add column if not exists follow_up_task_id  uuid references public.housekeeping_tasks (id) on delete set null,
  add column if not exists work_order_ids     uuid[] not null default '{}';

create or replace function public.assess_housekeeping_inspection() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.housekeeping_checklists;
  total integer;
  ok integer;
  failed_labels text;
  critical_failed boolean;
begin
  if new.checklist_id is null then return new; end if;
  select * into c from public.housekeeping_checklists where id = new.checklist_id;
  if not found or c.org_id <> (select t.org_id from public.housekeeping_tasks t where t.id = new.task_id) then
    raise exception 'that checklist is not this venue''s' using errcode = '42501';
  end if;
  if c.room_type_id is not null and c.room_type_id is distinct from
     (select r.room_type_id from public.housekeeping_tasks t join public.rooms r on r.id = t.room_id where t.id = new.task_id) then
    raise exception 'that checklist is for another type of room' using errcode = '23514';
  end if;
  if not c.active then
    raise exception 'that checklist version has been replaced; inspect against the current one' using errcode = '23514';
  end if;
  new.checklist_version := c.version;
  new.items_at_the_time := c.items;

  if jsonb_typeof(new.answers) <> 'object'
     or exists (select 1 from jsonb_array_elements(c.items) i
                 where jsonb_typeof(new.answers -> (i ->> 'key')) is distinct from 'object'
                    or jsonb_typeof(new.answers -> (i ->> 'key') -> 'passed') is distinct from 'boolean') then
    raise exception 'answer every item on the checklist, passed or not' using errcode = '23514';
  end if;

  select count(*), count(*) filter (where (new.answers -> (i ->> 'key') ->> 'passed')::boolean),
         string_agg(i ->> 'label' || coalesce(': ' || nullif(btrim(new.answers -> (i ->> 'key') ->> 'note'), ''), ''), '; ' order by o)
           filter (where not (new.answers -> (i ->> 'key') ->> 'passed')::boolean),
         bool_or((i ->> 'critical')::boolean and not (new.answers -> (i ->> 'key') ->> 'passed')::boolean)
    into total, ok, failed_labels, critical_failed
    from jsonb_array_elements(c.items) with ordinality as x(i, o);

  if critical_failed and new.passed then
    raise exception 'a critical item failed, so the room cannot pass' using errcode = '23514';
  end if;
  new.score := round(100.0 * ok / total);
  if failed_labels is not null and coalesce(btrim(new.findings), '') = '' then
    new.findings := 'Failed: ' || failed_labels;
  end if;
  return new;
end $$;

-- Sorts before housekeeping_inspections_enforce, which needs the findings.
drop trigger if exists housekeeping_inspections_checklist on public.housekeeping_inspections;
create trigger housekeeping_inspections_checklist before insert on public.housekeeping_inspections
  for each row execute function public.assess_housekeeping_inspection();

create or replace function public.follow_up_housekeeping_inspection() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t public.housekeeping_tasks;
  r public.rooms;
  claims text := current_setting('request.jwt.claims', true);
  task_out uuid;
  wo uuid;
  wos uuid[] := '{}';
  item jsonb;
  redo_note text;
begin
  select * into t from public.housekeeping_tasks where id = new.task_id;
  select * into r from public.rooms where id = t.room_id;

  if not new.passed then
    redo_note := 'Again after inspection by ' || new.inspector_email || ': ' || coalesce(new.findings, 'failed');
    begin
      insert into public.housekeeping_tasks (org_id, room_id, location_id, kind, task_date, assigned_to, standard_minutes, note)
      values (t.org_id, t.room_id, t.location_id, t.kind, public.venue_today(t.org_id), t.assigned_to,
              greatest(10, coalesce(t.standard_minutes, 30) / 2), redo_note)
      returning id into task_out;
    exception when raise_exception then
      -- The attendant cannot take it now: not rostered, on leave, out of
      -- hours or no longer working (enforce_housekeeping_assignment, all
      -- raised as plain exceptions). The rota rule stands, so the task waits
      -- for a supervisor to give it to whoever is on. Anything else, such as
      -- a broken constraint, is not caught and fails the inspection.
      insert into public.housekeeping_tasks (org_id, room_id, location_id, kind, task_date, assigned_to, standard_minutes, note)
      values (t.org_id, t.room_id, t.location_id, t.kind, public.venue_today(t.org_id), null,
              greatest(10, coalesce(t.standard_minutes, 30) / 2), redo_note)
      returning id into task_out;
    end;
  end if;

  if new.checklist_id is not null then
    for item in select i from jsonb_array_elements(new.items_at_the_time) i
                 where (i ->> 'maintenance')::boolean
                   and not (new.answers -> (i ->> 'key') ->> 'passed')::boolean
    loop
      perform set_config('request.jwt.claims', '', true);
      insert into public.work_orders (org_id, title, detail, location_id, source, raised_by_email)
      values (t.org_id,
              left('Room ' || coalesce(r.room_number, '?') || ': ' || (item ->> 'label'), 200),
              nullif(btrim(coalesce(new.answers -> (item ->> 'key') ->> 'note', '')), ''),
              r.location_id, 'INSPECTION', new.inspector_email)
      returning id into wo;
      perform set_config('request.jwt.claims', coalesce(claims, ''), true);
      wos := wos || wo;
    end loop;
  end if;

  if task_out is not null or cardinality(wos) > 0 then
    update public.housekeeping_inspections
       set follow_up_task_id = task_out, work_order_ids = wos
     where id = new.id;
  end if;
  return new;
end $$;

-- After housekeeping_inspections_apply, so the failed task is REJECTED and
-- the room DIRTY before the new task is added.
drop trigger if exists housekeeping_inspections_zz_follow_up on public.housekeeping_inspections;
create trigger housekeeping_inspections_zz_follow_up after insert on public.housekeeping_inspections
  for each row execute function public.follow_up_housekeeping_inspection();
