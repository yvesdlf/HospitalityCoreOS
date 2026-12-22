-- ---------------------------------------------------------------------------
-- 0295 (HSK-003): an attendant is told which rooms are theirs
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
reset role;
select public.venue_today(:'demo') as vt \gset
select public.org_timezone(:'demo') as tz \gset
select id as t1 from employees where employee_number = 'T-1' \gset
select id as t4 from employees where employee_number = 'T-4' \gset

-- Both attendants are on today's rota, long enough for every room below.
delete from shifts where employee_id in (:'t1', :'t4');
insert into shifts (org_id, employee_id, starts_at, ends_at, break_minutes, status)
select :'demo', e, (:'vt'::date + time '07:00') at time zone :'tz', (:'vt'::date + time '15:00') at time zone :'tz', 0, 'PUBLISHED'
  from unnest(array[:'t1', :'t4']::uuid[]) e;

set local session_replication_role = replica;
insert into locations (id, org_id, code, name, kind)
select ('b0000000-0000-4000-8000-0000021000' || lpad(i::text, 2, '0'))::uuid, :'demo', 'T210-' || i, 'T210 room ' || i, 'GUEST_ROOM'
  from generate_series(1, 4) i;
insert into rooms (id, org_id, location_id, room_number, state)
select ('b0000000-0000-4000-8000-0000021001' || lpad(i::text, 2, '0'))::uuid, :'demo',
       ('b0000000-0000-4000-8000-0000021000' || lpad(i::text, 2, '0'))::uuid, '21' || i, 'DIRTY'
  from generate_series(1, 4) i;
set local session_replication_role = origin;
delete from notifications where employee_id in (:'t1', :'t4');

-- A supervisor hands out three rooms to T-4 in one go, and one yesterday.
insert into housekeeping_tasks (id, org_id, room_id, kind, task_date, standard_minutes, assigned_to)
select ('b0000000-0000-4000-8000-0000021002' || lpad(i::text, 2, '0'))::uuid, :'demo',
       ('b0000000-0000-4000-8000-0000021001' || lpad(i::text, 2, '0'))::uuid, 'DEPARTURE', :'vt', 30, :'t4'
  from generate_series(1, 3) i;

select t.expect_value($$select count(*) || ' / ' || min(subject) || ' / ' || min(body) from notifications
   where employee_id = (select id from employees where employee_number = 'T-4') and kind = 'ROOMS_ASSIGNED'$$,
  'three rooms given at once are one notice, listing them',
  '1 / 3 rooms for you / Room 211, Room 212, Room 213 on ' || to_char(:'vt'::date, 'Dy DD Mon') || '.');

-- Room 212 moves to T-1.
update housekeeping_tasks set assigned_to = :'t1' where id = 'b0000000-0000-4000-8000-000002100202';
select t.expect_value($$select string_agg(kind::text || ': ' || body, ' | ' order by kind) from notifications
   where employee_id = (select id from employees where employee_number = 'T-1')$$,
  'the new attendant is told', 'ROOMS_ASSIGNED: Room 212 on ' || to_char(:'vt'::date, 'Dy DD Mon') || '.');
select t.expect_value($$select subject || ' / ' || body from notifications
   where employee_id = (select id from employees where employee_number = 'T-4') and kind = 'ROOMS_WITHDRAWN'$$,
  'and the one who had it is told it is not theirs any more',
  'A room is no longer yours / Room 212 on ' || to_char(:'vt'::date, 'Dy DD Mon') || '.');

-- Starting and finishing a room tells nobody anything.
update housekeeping_tasks set status = 'IN_PROGRESS' where id = 'b0000000-0000-4000-8000-000002100201';
update housekeeping_tasks set status = 'DONE' where id = 'b0000000-0000-4000-8000-000002100201';
select t.expect_value($$select count(*)::text from notifications
   where employee_id in (select id from employees where employee_number in ('T-1', 'T-4'))$$,
  'starting and finishing a room sends nothing', '3');

-- Cancelling a room tells its attendant; a finished one cancelled does not.
update housekeeping_tasks set status = 'CANCELLED'
 where id in ('b0000000-0000-4000-8000-000002100203', 'b0000000-0000-4000-8000-000002100201');
select t.expect_value($$select count(*) || ' / ' || max(body) from notifications
   where employee_id = (select id from employees where employee_number = 'T-4') and kind = 'ROOMS_WITHDRAWN'
     and body like 'Room 213%'$$,
  'a cancelled room is withdrawn, and only the one not yet done',
  '1 / Room 213 on ' || to_char(:'vt'::date, 'Dy DD Mon') || '.');

-- A correction to an old sheet is not news.
set local session_replication_role = replica;
insert into housekeeping_tasks (id, org_id, room_id, kind, task_date, standard_minutes, status, assigned_to)
values ('b0000000-0000-4000-8000-000002100209', :'demo', 'b0000000-0000-4000-8000-000002100104', 'DEPARTURE', :'vt'::date - 7, 30, 'PENDING', :'t1');
set local session_replication_role = origin;
select t.expect_rows($$update housekeeping_tasks set status = 'CANCELLED' where id = 'b0000000-0000-4000-8000-000002100209'$$,
  'last week''s room is cancelled', 1);
select t.expect_value($$select count(*)::text from notifications
   where employee_id = (select id from employees where employee_number = 'T-1')$$,
  'a room on last week''s sheet tells nobody', '1');

-- A room T-4 finished fails inspection while T-4 is on shift: the re-clean
-- comes back to them, and the notice says why.
insert into housekeeping_tasks (id, org_id, room_id, kind, task_date, standard_minutes, assigned_to)
values ('b0000000-0000-4000-8000-000002100204', :'demo', 'b0000000-0000-4000-8000-000002100104', 'DEPARTURE', :'vt', 30, :'t4');
update housekeeping_tasks set status = 'DONE' where id = 'b0000000-0000-4000-8000-000002100204';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$insert into housekeeping_inspections (org_id, task_id, passed, findings)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000002100204', false, 'dust under the bed')$$,
  'room 214 fails inspection');
reset role;
-- Both notices carry the same created_at (one transaction), so the second
-- is picked by what makes it the second, not by time.
select t.expect_value($$select count(*) filter (where body like 'Room 214 (again, after inspection) on %') || ' of ' || count(*)
   from notifications
   where employee_id = (select id from employees where employee_number = 'T-4') and kind = 'ROOMS_ASSIGNED' and body like 'Room 214%'$$,
  'a room sent back after inspection is named as such', '1 of 2');

-- The same with T-1 off the rota: the re-clean waits unassigned, and
-- nobody is told a room is theirs.
select set_config('t.t1_before', (select count(*)::text from notifications where employee_id = :'t1'), false);
update housekeeping_tasks set status = 'DONE' where id = 'b0000000-0000-4000-8000-000002100202';
delete from shifts where employee_id = :'t1';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$insert into housekeeping_inspections (org_id, task_id, passed, findings)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000002100202', false, 'towels missing')$$,
  'room 212 fails inspection with its attendant gone home');
reset role;
select t.expect_value($$select coalesce(h.assigned_to::text, 'unassigned') from housekeeping_inspections i
   join housekeeping_tasks h on h.id = i.follow_up_task_id where i.task_id = 'b0000000-0000-4000-8000-000002100202'$$,
  'the re-clean waits for whoever is on', 'unassigned');
select t.expect_value($$select (count(*) - current_setting('t.t1_before')::int)::text from notifications
   where employee_id = (select id from employees where employee_number = 'T-1')$$,
  'and nobody is told it is theirs', '0');

-- The notice reaches the attendant's own portal and nobody else's.
select t.expect_value($$select (employee_id is not null and audience_user_id is null and audience_role is null)::text
   from notifications where kind = 'ROOMS_ASSIGNED' and employee_id = (select id from employees where employee_number = 'T-1')$$,
  'it is addressed to the employee, not to a role on the managers'' bell', 'true');
select t.expect_value($$select notification_section('ROOMS_ASSIGNED')$$, 'and filed under Housekeeping', 'HOUSEKEEPING');

-- Nothing new can be called by a signed-in person directly.
select t.expect_value($$select (has_function_privilege('authenticated', 'public.send_room_notices(jsonb, jsonb)', 'execute')
   or has_function_privilege('anon', 'public.send_room_notices(jsonb, jsonb)', 'execute'))::text$$,
  'nobody can send room notices by hand', 'false');

rollback;
