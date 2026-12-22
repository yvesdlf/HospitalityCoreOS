-- ---------------------------------------------------------------------------
-- HSK-003: an attendant is told which rooms are theirs
-- ---------------------------------------------------------------------------
-- Rooms were already given out through the shared engine's rules: the rota
-- decides who may take one (enforce_housekeeping_assignment, 0056 and later),
-- and My day lists a person's rooms beside their other work (NOT-004). What
-- was missing is the part every other assignment has. A shift published to
-- somebody tells them (0268), and a room given to somebody did not. An
-- attendant learned about a room sent back after inspection (0292) only by
-- opening the portal and noticing it.
--
-- So a change to housekeeping_tasks now tells the people it affects, through
-- notify_recipients like everything else, addressed to the employee (0211)
-- so it reaches the staff portal and not the managers' bell:
--   ROOMS_ASSIGNED   a room became theirs, on a task not cancelled or sent
--                    back, for today or later;
--   ROOMS_WITHDRAWN  a room that was theirs was given to someone else or
--                    cancelled.
--
-- One notice per person, per day and per statement, not one per room. A
-- supervisor handing out a floor of fourteen rooms sends each attendant one
-- notice listing them, not fourteen. That is why these are statement
-- triggers with transition tables rather than row triggers. A re-clean
-- raised by an inspection is named as one, so the attendant knows why a room
-- they finished is back.
--
-- A task dated before the venue's today tells nobody: a correction to last
-- week's sheet is not news to the attendant. A finished room (DONE,
-- INSPECTED) is not "withdrawn" either; the work happened.
--
-- Definer, because the person moving rooms can write housekeeping_tasks but
-- not notifications. It reads only the transition tables, which hold the
-- rows that statement was already allowed to write.
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('ROOMS_ASSIGNED', 'HOUSEKEEPING', 'Rooms given to an attendant, one notice per person and day (0295).'),
  ('ROOMS_WITHDRAWN', 'HOUSEKEEPING', 'Rooms taken from an attendant (0295).')
on conflict (kind) do nothing;

create or replace function public.housekeeping_task_place(p_room uuid, p_location uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select 'Room ' || r.room_number from public.rooms r where r.id = p_room),
                  (select l.name from public.locations l where l.id = p_location),
                  'A room');
$$;
revoke execute on function public.housekeeping_task_place(uuid, uuid) from public, anon, authenticated;

-- Both triggers send through one function. A query naming old_rows cannot
-- even be planned in an INSERT trigger, so "what was it before" is passed
-- in as jsonb: empty for an insert.
create or replace function public.send_room_notices(p_new jsonb, p_old jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g record;
begin
  -- Given: a live task that is now this person's and was not before.
  for g in
    with n as (select * from jsonb_to_recordset(p_new) as x(id uuid, org_id uuid, room_id uuid, location_id uuid,
                 task_date date, assigned_to uuid, status text, note text)),
         o as (select * from jsonb_to_recordset(p_old) as x(id uuid, assigned_to uuid, status text))
    select n.org_id, n.assigned_to, n.task_date,
           string_agg(public.housekeeping_task_place(n.room_id, n.location_id)
                      || case when n.note like 'Again after inspection%' then ' (again, after inspection)' else '' end,
                      ', ' order by public.housekeeping_task_place(n.room_id, n.location_id)) as places,
           count(*) as how_many,
           min(n.id::text)::uuid as first_id
      from n
     where n.assigned_to is not null
       and n.status not in ('CANCELLED', 'REJECTED', 'DONE', 'INSPECTED')
       and n.task_date >= public.venue_today(n.org_id)
       and not exists (select 1 from o where o.id = n.id and o.assigned_to is not distinct from n.assigned_to
                                         and o.status not in ('CANCELLED', 'REJECTED'))
     group by n.org_id, n.assigned_to, n.task_date
  loop
    perform public.notify_recipients(g.org_id, 'ROOMS_ASSIGNED',
      case when g.how_many = 1 then 'A room for you' else g.how_many || ' rooms for you' end,
      g.places || ' on ' || to_char(g.task_date, 'Dy DD Mon') || '.',
      p_employee => g.assigned_to, p_entity_type => 'housekeeping_task', p_entity_id => g.first_id);
  end loop;

  -- Taken: a live task of theirs that is now someone else's, or cancelled.
  for g in
    with n as (select * from jsonb_to_recordset(p_new) as x(id uuid, assigned_to uuid, status text)),
         o as (select * from jsonb_to_recordset(p_old) as x(id uuid, org_id uuid, room_id uuid, location_id uuid,
                 task_date date, assigned_to uuid, status text))
    select o.org_id, o.assigned_to, o.task_date,
           string_agg(public.housekeeping_task_place(o.room_id, o.location_id), ', '
                      order by public.housekeeping_task_place(o.room_id, o.location_id)) as places,
           count(*) as how_many,
           min(o.id::text)::uuid as first_id
      from o join n on n.id = o.id
     where o.assigned_to is not null
       and o.status in ('PENDING', 'IN_PROGRESS')
       and o.task_date >= public.venue_today(o.org_id)
       and (n.assigned_to is distinct from o.assigned_to or n.status = 'CANCELLED')
     group by o.org_id, o.assigned_to, o.task_date
  loop
    perform public.notify_recipients(g.org_id, 'ROOMS_WITHDRAWN',
      case when g.how_many = 1 then 'A room is no longer yours' else g.how_many || ' rooms are no longer yours' end,
      g.places || ' on ' || to_char(g.task_date, 'Dy DD Mon') || '.',
      p_employee => g.assigned_to, p_entity_type => 'housekeeping_task', p_entity_id => g.first_id);
  end loop;
end $$;
revoke execute on function public.send_room_notices(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.notify_rooms_inserted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.send_room_notices((select coalesce(jsonb_agg(to_jsonb(n)), '[]') from new_rows n), '[]');
  return null;
end $$;
revoke execute on function public.notify_rooms_inserted() from public, anon, authenticated;

create or replace function public.notify_rooms_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.send_room_notices((select coalesce(jsonb_agg(to_jsonb(n)), '[]') from new_rows n),
                                   (select coalesce(jsonb_agg(to_jsonb(o)), '[]') from old_rows o));
  return null;
end $$;
revoke execute on function public.notify_rooms_changed() from public, anon, authenticated;

create trigger housekeeping_tasks_zz_notify_insert
  after insert on public.housekeeping_tasks
  referencing new table as new_rows
  for each statement execute function public.notify_rooms_inserted();

create trigger housekeeping_tasks_zz_notify_update
  after update on public.housekeeping_tasks
  referencing old table as old_rows new table as new_rows
  for each statement execute function public.notify_rooms_changed();
