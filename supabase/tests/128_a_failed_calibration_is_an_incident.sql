-- ---------------------------------------------------------------------------
-- AST-005: calibration is due, recorded, and a failure raises an incident
-- (0194)
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-128', true);
\set demo '(select id from organizations where name = ''Demo Kitchen'')'

insert into assets (id, org_id, code, name, status) values
  ('b0000000-0000-4000-8000-000000128001', :demo, 'T-128a', 'T-Probe one', 'IN_SERVICE'),
  ('b0000000-0000-4000-8000-000000128002', :demo, 'T-128b', 'T-Probe two', 'IN_SERVICE'),
  ('b0000000-0000-4000-8000-000000128003', :demo, 'T-128c', 'T-No plan', 'IN_SERVICE');

-- The chef keeps maintenance and has no hygiene at all, so the incident a
-- failure raises is not theirs to have written.
delete from member_access where org_id = :demo and user_id = 'a0000000-0000-0000-0000-000000000002'
   and section_code in ('MAINTENANCE', 'HYGIENE');
insert into member_access (org_id, user_id, section_code, level) values
  (:demo, 'a0000000-0000-0000-0000-000000000002', 'MAINTENANCE', 'WRITE'),
  (:demo, 'a0000000-0000-0000-0000-000000000002', 'HYGIENE', 'NONE');

select '── a plan, and what is due ──────────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
insert into calibration_plans (asset_id) values ('b0000000-0000-4000-8000-000000128001');
insert into calibration_plans (asset_id, interval_days) values ('b0000000-0000-4000-8000-000000128002', 90);
select t.expect_value($$select string_agg(code || ' ' || status || ' ' || tolerance || unit, ', ' order by code)
                          from calibration_due where code like 'T-128%'$$,
  'never checked is due today, at the 1 °C default tolerance',
  'T-128a NEVER 1.00°C, T-128b NEVER 1.00°C');
select t.expect_refused($$insert into calibrations (asset_id, method, reference_value, reading)
                          values ('b0000000-0000-4000-8000-000000128003', 'ICE_POINT', 0, 0.2)$$,
  'no plan, no check: the tolerance has to come from somewhere', 'has no calibration plan');

select '── a pass, and the tolerance is the plan''s ─────────────────────';

insert into calibrations (asset_id, method, reference_value, reading, checked_on)
values ('b0000000-0000-4000-8000-000000128002', 'ICE_POINT', 0, 0.8, current_date - 85);
select t.expect_value($$select passed || ' ' || checked_by_email || ' ' || (incident_id is null)
                          from calibrations where asset_id = 'b0000000-0000-4000-8000-000000128002'$$,
  'within 1 °C passes, signed by whoever recorded it, and raises nothing', 'true chef@test.local true');
select t.expect_value($$select status || ' ' || (due_on - current_date) from calibration_due where code = 'T-128b'$$,
  'checked 85 days ago on a 90-day plan is due within the week', 'DUE_SOON 5');

insert into calibrations (asset_id, method, reference_value, reading, tolerance)
values ('b0000000-0000-4000-8000-000000128001', 'BOILING_POINT', 100, 102.5, 5);
select t.expect_value($$select passed || ' ' || tolerance from calibrations
                          where asset_id = 'b0000000-0000-4000-8000-000000128001'$$,
  'a tolerance of 5 sent with the reading is replaced by the plan''s 1, and 2.5 out fails', 'false 1.00');

select '── a failure is an incident ─────────────────────────────────────';

reset role;
select t.expect_value($$select i.kind || ' ' || i.severity || ' ' || i.status || ' ' || i.reported_by_email || ' | ' || i.summary
                          from calibrations c join incidents i on i.id = c.incident_id
                         where c.asset_id = 'b0000000-0000-4000-8000-000000128001'$$,
  'serious, open, reported by whoever found it, naming the asset',
  'OTHER SERIOUS OPEN chef@test.local | Calibration failed: T-Probe one (T-128a)');
select t.expect_value($$select count(*)::text from notifications where subject = 'Serious incident: Calibration failed: T-Probe one (T-128a)'$$,
  'which tells the administrators', '1');
select t.expect_value($$select status from calibration_due where code = 'T-128a'$$,
  'and the probe shows FAILED, though it was checked today', 'FAILED');
select t.expect_value($$select coalesce(current_setting('request.jwt.claims', true), '') like '%chef@test.local%'$$,
  'the caller is the caller again once the incident is raised', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
insert into calibrations (asset_id, method, reference_value, reading)
values ('b0000000-0000-4000-8000-000000128001', 'BOILING_POINT', 100, 100.4);
select t.expect_value($$select status from calibration_due where code = 'T-128a'$$,
  'a passing re-check clears it', 'OK');

select '── a ledger, in its own venue ───────────────────────────────────';

select t.expect_refused($$update calibrations set reading = 0 where asset_id = 'b0000000-0000-4000-8000-000000128001'$$,
  'a result is not edited', 'permission denied');
select t.expect_refused($$delete from calibrations where asset_id = 'b0000000-0000-4000-8000-000000128001'$$,
  'nor deleted', 'permission denied');
select t.expect_refused($$insert into calibrations (org_id, asset_id, method, reference_value, reading)
                          values (gen_random_uuid(), 'b0000000-0000-4000-8000-000000128002', 'ICE_POINT', 0, 0)$$,
  'filed under another venue than the asset''s', 'another venue');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_refused($$insert into calibrations (asset_id, method, reference_value, reading)
                          values ('b0000000-0000-4000-8000-000000128002', 'ICE_POINT', 0, 0)$$,
  'somebody without maintenance cannot record one', '');
select t.expect_value($$select count(*)::text from calibration_due where code like 'T-128%'$$,
  'nor see what is due', '0');

rollback;
