-- ---------------------------------------------------------------------------
-- 0293: the boards read the venue's today in a UTC session (the scheduler)
-- ---------------------------------------------------------------------------
-- The zone is chosen so its date differs from UTC's when the suite runs:
-- UTC+14 from 10:00 UTC, UTC-11 before 11:00 UTC. The session stays UTC, as
-- a scheduled report's does.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
set local timezone = 'UTC';
select case when extract(hour from now() at time zone 'UTC') >= 10 then 'Pacific/Kiritimati' else 'Pacific/Pago_Pago' end as tz \gset
update organizations set timezone = :'tz' where id = :'demo';
select set_config('t.tz', :'tz', false);
select (now() at time zone :'tz')::date as vt \gset
select set_config('t.vt', :'vt', false);

insert into locations (id, org_id, code, name, kind) values
  ('b0000000-0000-4000-8000-000002090001', :'demo', 'T209-R1', 'T209 room', 'GUEST_ROOM');
insert into rooms (id, org_id, location_id, room_type_id, room_number, state, occupancy)
select 'b0000000-0000-4000-8000-000002090010', :'demo', 'b0000000-0000-4000-8000-000002090001',
       (select id from room_types where org_id = :'demo' order by code limit 1), '2091', 'CLEAN', 'VACANT';
insert into housekeeping_tasks (id, org_id, room_id, kind, standard_minutes, status, task_date) values
  ('b0000000-0000-4000-8000-000002090020', :'demo', 'b0000000-0000-4000-8000-000002090010', 'DEPARTURE', 30, 'DONE', :'vt');
insert into employee_tasks (org_id, employee_id, kind, category, title, due_on)
select :'demo', (select id from employees where employee_number = 'T-4'), 'ONBOARDING', 'PAPERWORK', 'T209 due today', :'vt';

-- Read as the owner, as a scheduled report is rendered (0155), still in UTC.
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select (current_date <> current_setting('t.vt')::date)::text$$,
  'the session''s date differs from the venue''s right now', 'true');
select t.expect_value($$select task_id::text from housekeeping_board where room_number = '2091'$$,
  'the board shows the task dated the venue''s today', 'b0000000-0000-4000-8000-000002090020');
select t.expect_value($$select days_until_due::text from employee_task_board where title = 'T209 due today'$$,
  'a task due the venue''s today is due in 0 days', '0');
select t.expect_value($$select (on_date = current_setting('t.vt')::date)::text from venue_overview
   where org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'the overview''s today is the venue''s today', 'true');
select t.expect_value($$select (count(*) > 0)::text || ':' || count(*) filter (where task_date <> current_setting('t.vt')::date)
   from housekeeping_workload where org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'the workload is the venue''s day for every attendant', 'true:0');

rollback;
