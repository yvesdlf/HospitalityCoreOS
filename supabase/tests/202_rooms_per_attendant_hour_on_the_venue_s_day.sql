-- ---------------------------------------------------------------------------
-- 0286: rostered time is read on the venue's day, and rooms per attendant hour
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
reset role;
-- The venue is in Bali. The session stays UTC, as the scheduler's does;
-- 0293 names the venue's zone itself (an API request also gets it from 0082).
update organizations set timezone = 'Asia/Makassar' where id = :'demo';
select (now() at time zone 'Asia/Makassar')::date as vt \gset
select set_config('t.vt', :'vt', false);

-- The attendant (T-4) works 06:00 to 14:30 today with a 30-minute break:
-- 480 minutes, starting at 22:00 UTC yesterday.
-- T-1 too: the demo seed rosters people around the UTC date, so on some
-- hours of the day T-1 had a seeded shift on the venue's yesterday and
-- "nothing on the rota" was false (red at 16:30 UTC).
delete from shifts where employee_id in (select id from employees where employee_number in ('T-1', 'T-4'));
insert into shifts (org_id, employee_id, starts_at, ends_at, break_minutes, status)
values (:'demo', (select id from employees where employee_number = 'T-4'),
        (:'vt'::date + time '06:00') at time zone 'Asia/Makassar', (:'vt'::date + time '14:30') at time zone 'Asia/Makassar', 30, 'PUBLISHED');

-- Three rooms finished and one sent back today; and T-1 cleaned a room
-- yesterday with nothing on the rota.
set local session_replication_role = replica;
insert into locations (id, org_id, code, name, kind) values
  ('b0000000-0000-4000-8000-000000202001', :'demo', 'T202-1', 'T202 room 1', 'GUEST_ROOM'),
  ('b0000000-0000-4000-8000-000000202002', :'demo', 'T202-2', 'T202 room 2', 'GUEST_ROOM'),
  ('b0000000-0000-4000-8000-000000202003', :'demo', 'T202-3', 'T202 room 3', 'GUEST_ROOM'),
  ('b0000000-0000-4000-8000-000000202004', :'demo', 'T202-4', 'T202 room 4', 'GUEST_ROOM');
insert into rooms (id, org_id, location_id, room_number, state) values
  ('b0000000-0000-4000-8000-000000202101', :'demo', 'b0000000-0000-4000-8000-000000202001', 'T202-1', 'CLEAN'),
  ('b0000000-0000-4000-8000-000000202102', :'demo', 'b0000000-0000-4000-8000-000000202002', 'T202-2', 'CLEAN'),
  ('b0000000-0000-4000-8000-000000202103', :'demo', 'b0000000-0000-4000-8000-000000202003', 'T202-3', 'INSPECTED'),
  ('b0000000-0000-4000-8000-000000202104', :'demo', 'b0000000-0000-4000-8000-000000202004', 'T202-4', 'DIRTY');
insert into housekeeping_tasks (org_id, room_id, kind, task_date, standard_minutes, assigned_to, status, actual_minutes)
select :'demo', r, 'DEPARTURE', d, 40, (select id from employees where employee_number = n), s::housekeeping_task_status, 40
  from (values ('b0000000-0000-4000-8000-000000202101'::uuid, :'vt'::date, 'T-4', 'DONE'),
               ('b0000000-0000-4000-8000-000000202102'::uuid, :'vt'::date, 'T-4', 'DONE'),
               ('b0000000-0000-4000-8000-000000202103'::uuid, :'vt'::date, 'T-4', 'INSPECTED'),
               ('b0000000-0000-4000-8000-000000202104'::uuid, :'vt'::date, 'T-4', 'REJECTED'),
               ('b0000000-0000-4000-8000-000000202104'::uuid, :'vt'::date - 1, 'T-1', 'DONE')) as x(r, d, n, s);
set local session_replication_role = origin;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select t.expect_value($$select minutes_rostered::text from housekeeping_workload
   where employee_id = (select id from employees where employee_number = 'T-4')$$,
  'a 06:00 shift in Bali counts for the venue''s today, not yesterday in UTC', '480');

select t.expect_value($$select rooms_finished || ' / ' || rooms_rejected || ' / ' || minutes_rostered || ' / ' || minutes_worked || ' / ' || rooms_per_hour
   from housekeeping_productivity(current_setting('t.vt')::date, current_setting('t.vt')::date)
   where employee_id = (select id from employees where employee_number = 'T-4')$$,
  'three rooms in eight rostered hours is 0.38 an hour; the sent-back one is not counted as finished',
  '3 / 1 / 480 / 160 / 0.38');

select t.expect_value($$select rooms_finished || ' / ' || minutes_rostered || ' / ' || coalesce(rooms_per_hour::text, 'no rate')
   from housekeeping_productivity(current_setting('t.vt')::date - 1, current_setting('t.vt')::date)
   where employee_id = (select id from employees where employee_number = 'T-1')$$,
  'rooms with nothing on the rota give no rate, not infinity and not zero', '1 / 0 / no rate');

select t.expect_value($$select count(*)::text from housekeeping_productivity(current_setting('t.vt')::date - 1, current_setting('t.vt')::date)
   where employee_id = (select id from employees where employee_number = 'T-2')$$,
  'somebody with no housekeeping work is not listed', '0');

-- An outsider sees none of it.
select t.act_as('a0000000-0000-0000-0000-000000000099', 'outsider@test.local');
select t.expect_value($$select count(*)::text from housekeeping_productivity(current_setting('t.vt')::date - 1, current_setting('t.vt')::date)$$,
  'and a stranger reads nothing', '0');

rollback;
