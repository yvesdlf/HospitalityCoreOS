-- ---------------------------------------------------------------------------
-- NOT-004: My day (0248)
-- ---------------------------------------------------------------------------
--   staff@  employee T-5, no section access at all
--   chef@   every section, no employee record
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as me from employees where employee_number = 'T-5' and org_id = :'demo' \gset
select id as other from employees where employee_number = 'T-1' and org_id = :'demo' \gset
select id as unit from business_units where org_id = :'demo' order by code limit 1 \gset
select id as unit2 from business_units where org_id = :'demo' order by code offset 1 limit 1 \gset
update employees set business_unit_id = :'unit' where id = :'me';

insert into employee_tasks (org_id, employee_id, kind, category, title, due_on, completed_at) values
  (:'demo', :'me', 'ONBOARDING', 'TRAINING', 'T-172 Read the allergen policy', current_date - 1, null),
  (:'demo', :'me', 'ONBOARDING', 'PAPERWORK', 'T-172 Bank details', current_date, now()),
  (:'demo', :'me', 'ONBOARDING', 'EQUIPMENT', 'T-172 Collect knives next week', current_date + 7, null),
  (:'demo', :'other', 'ONBOARDING', 'ACCESS', 'T-172 Somebody else''s task', current_date, null);
insert into locations (id, org_id, code, name, kind) values
  ('b0000000-0000-4000-8000-000000172001', :'demo', 'T-172-LOB', 'T-172 Lobby', 'PUBLIC_AREA');
-- Assigning cleaning needs the person rostered that day (0039's capacity check).
insert into shifts (org_id, employee_id, job_role_id, starts_at, ends_at, status)
select :'demo', e, (select id from job_roles where org_id = :'demo' and coalesce(cardinality(required_certifications), 0) = 0 order by title limit 1),
       (current_date + time '06:00') at time zone 'UTC', (current_date + time '14:00') at time zone 'UTC', 'PUBLISHED'
  from unnest(array[:'me', :'other']::uuid[]) e;
insert into housekeeping_tasks (org_id, location_id, kind, standard_minutes, assigned_to, task_date, status) values
  (:'demo', 'b0000000-0000-4000-8000-000000172001', 'PUBLIC_AREA', 30, :'me', current_date, 'PENDING'),
  (:'demo', 'b0000000-0000-4000-8000-000000172001', 'LINEN', 20, :'me', current_date, 'DONE'),
  (:'demo', 'b0000000-0000-4000-8000-000000172001', 'DEEP_CLEAN', 60, :'other', current_date, 'PENDING');
insert into work_orders (org_id, title, priority, raised_by_email, assigned_to, status, assigned_at) values
  (:'demo', 'T-172 Hinge on the pass door', 'LOW', 'chef@test.local', :'me', 'ASSIGNED', now());
insert into haccp_forms (id, org_id, code, section, title, frequency, breach_severity, business_unit_id) values
  ('b0000000-0000-4000-8000-000000172010', :'demo', 'T172-A', 'T172', 'T-172 My outlet fridge', 'DAILY', 'LOW', :'unit'),
  ('b0000000-0000-4000-8000-000000172011', :'demo', 'T172-B', 'T172', 'T-172 Another outlet fridge', 'DAILY', 'LOW', :'unit2');
insert into haccp_tasks (org_id, form_id, covers_date, period_end, due_at) values
  (:'demo', 'b0000000-0000-4000-8000-000000172010', current_date, current_date + 1, now() + interval '2 hours'),
  (:'demo', 'b0000000-0000-4000-8000-000000172011', current_date, current_date + 1, now() + interval '2 hours');
insert into production_plans (org_id, planned_for, service, created_by_email) values
  (:'demo', current_date, 'T-172 Dinner', 'chef@test.local');

select reference as wo from work_orders where title = 'T-172 Hinge on the pass door' \gset
set local role authenticated;

select '── my own, with no section access ───────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(kind || ' ' || state || ' ' || title, ' | ' order by kind, title)
    from my_day((select id from organizations where name = 'Demo Kitchen')) where title like '%T-172%' or kind in ('CLEANING', 'HACCP', 'PREP')$$,
  'my overdue task, my unfinished cleaning and my repair; not finished, future or other people''s, and no HACCP or prep without the sections',
  'CLEANING PENDING T-172 Lobby | REPAIR ASSIGNED ' || :'wo' || ' T-172 Hinge on the pass door | TASK OVERDUE T-172 Read the allergen policy');

select t.expect_value($$select count(*)::text from my_day(gen_random_uuid())$$,
  'another organisation''s day is empty', '0');

select '── with Hygiene and Production ───────────────────────────────────';
reset role;
select t.act_as_nobody();
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code in ('HYGIENE', 'PRODUCTION') and business_unit_id is null;
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(kind || ' ' || title || coalesce(' ' || detail, ''), ' | ' order by kind)
    from my_day((select id from organizations where name = 'Demo Kitchen')) where kind in ('HACCP', 'PREP') and title like 'T-172%'$$,
  'the checks for my own outlet only, and today''s prep', 'HACCP T-172 My outlet fridge | PREP T-172 Dinner 0 ticked off so far');

select '── a manager with no employee record ─────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select string_agg(distinct kind, ' ' order by kind) from my_day((select id from organizations where name = 'Demo Kitchen')) where title like 'T-172%'$$,
  'sees every outlet''s checks and the prep, and nobody''s personal list', 'HACCP PREP');

rollback;
