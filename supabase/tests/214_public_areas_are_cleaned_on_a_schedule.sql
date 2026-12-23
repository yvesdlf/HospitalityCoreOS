-- ---------------------------------------------------------------------------
-- HSK-008 (0301): public areas are cleaned on a schedule, not from memory
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into locations (id, org_id, code, name, kind) values
  ('b0000000-0000-4000-8000-000000214001', :'demo', 'T214-LOBBY', 'T-214 Lobby', 'PUBLIC_AREA'),
  ('b0000000-0000-4000-8000-000000214002', :'demo', 'T214-POOL',  'T-214 Pool',  'PUBLIC_AREA'),
  ('b0000000-0000-4000-8000-000000214003', :'demo', 'T214-WALK',  'T-214 Walk-in', 'CHILLER');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── a schedule is for a public area ──────────────────────────────';
select t.expect_refused($$insert into public_area_schedules (location_id) values ('b0000000-0000-4000-8000-000000214003')$$,
  'a walk-in is cleaned from HACCP, not here', 'for public areas');
select t.expect_rows($$insert into public_area_schedules (location_id, times_per_day, standard_minutes) values
   ('b0000000-0000-4000-8000-000000214001', 2, 15)$$, 'the lobby twice a day', 1);
select t.expect_rows($$insert into public_area_schedules (location_id, every_days, starts_on) values
   ('b0000000-0000-4000-8000-000000214002', 2, venue_today((select id from organizations where name = 'Demo Kitchen')) - 1)$$,
  'the pool every other day, started yesterday', 1);
select t.expect_value($$select starts_on = venue_today(org_id) and created_by_email = 'owner@test.local'
   from public_area_schedules where location_id = 'b0000000-0000-4000-8000-000000214001'$$,
  'a schedule starts today unless told otherwise, and says who made it', 'true');

select '── today''s tasks are raised ─────────────────────────────────────';
select t.expect_value($$select raise_my_public_area_tasks((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'two lobby cleans are raised, and no pool clean on its day off', '2');
select t.expect_value($$select string_agg(note || ' ' || standard_minutes || ' min', ', ' order by note) from housekeeping_tasks
   where location_id = 'b0000000-0000-4000-8000-000000214001' and task_date = venue_today(org_id) and kind = 'PUBLIC_AREA'
     and assigned_to is null$$,
  'unassigned, for the supervisor to hand out, at the schedule''s minutes', 'Clean 1 of 2 today 15 min, Clean 2 of 2 today 15 min');
select t.expect_value($$select raise_my_public_area_tasks((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'running it again raises nothing more', '0');
reset role;
update housekeeping_tasks set status = 'CANCELLED'
 where location_id = 'b0000000-0000-4000-8000-000000214001' and note = 'Clean 2 of 2 today';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select raise_my_public_area_tasks((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'a cancelled clean is raised again', '1');

select '── who may raise them, and when not ─────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$select raise_my_public_area_tasks((select id from organizations where name = 'Demo Kitchen'))$$,
  'somebody without Housekeeping cannot raise them', 'Housekeeping write');
select t.expect_rows($$update public_area_schedules set times_per_day = 9$$,
  'nor see or change a schedule', 0);

select t.act_as_nobody();
reset role;
update housekeeping_tasks set status = 'CANCELLED' where location_id = 'b0000000-0000-4000-8000-000000214001';
insert into venue_modules (org_id, module, enabled) values (:'demo', 'HOUSEKEEPING', false)
  on conflict (org_id, module) do update set enabled = false;
select t.expect_value($$select raise_public_area_tasks((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'a venue with housekeeping switched off gets no tasks', '0');
select t.expect_value($$select count(*)::text from cron.job where jobname = 'raise-public-area-tasks'$$,
  'and the hourly job is scheduled', '1');

rollback;
