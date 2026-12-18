-- ---------------------------------------------------------------------------
-- PRO-002: ticking a prep line off at the station (0229)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit, version)
values ('b0000000-0000-4000-8000-000000157001', :'demo', 'T-Sauce-157', 'Sauce', 'NEW', 1, 'l', 1);
insert into production_plans (id, org_id, planned_for)
values ('b0000000-0000-4000-8000-000000157010', :'demo', current_date);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── ticking a line ─────────────────────────────────────────────────';
select t.expect_value($$select public.record_prep_tick('b0000000-0000-4000-8000-000000157010', 'b0000000-0000-4000-8000-000000157001', true, 0) ->> 'status'$$,
  'a first tick is saved', 'SAVED');
select t.expect_value($$select done || ' v' || version || ' ' || ticked_by_email from prep_ticks where plan_id = 'b0000000-0000-4000-8000-000000157010'$$,
  'as done, version 1, by the chef', 'true v1 chef@test.local');
select t.expect_value($$select public.record_prep_tick('b0000000-0000-4000-8000-000000157010', 'b0000000-0000-4000-8000-000000157001', true, 0) ->> 'status'$$,
  'a second tablet ticking it done too is not a conflict', 'SAVED');

select '── a tick against a version that moved on ───────────────────────';
select public.record_prep_tick('b0000000-0000-4000-8000-000000157010', 'b0000000-0000-4000-8000-000000157001', false, 1);
select t.expect_value($$select (r ->> 'status') || ' ' || (r ->> 'counted_qty') || ' v' || (r ->> 'version')
   from (select public.record_prep_tick('b0000000-0000-4000-8000-000000157010', 'b0000000-0000-4000-8000-000000157001', true, 1) r) x$$,
  'ticking done against version 1, after somebody un-ticked it, is a conflict saying so', 'CONFLICT 0 v2');
select t.expect_value($$select done::text from prep_ticks where plan_id = 'b0000000-0000-4000-8000-000000157010'$$,
  'and does not overwrite it', 'false');

select '── only through the function, and only for this venue ────────────';
select t.expect_refused($$insert into prep_ticks (org_id, plan_id, sub_recipe_id, done)
  values ((select org_id from production_plans where id = 'b0000000-0000-4000-8000-000000157010'),
          'b0000000-0000-4000-8000-000000157010', 'b0000000-0000-4000-8000-000000157001', true)$$,
  'a tick cannot be written straight into the table', 'permission denied');
select t.expect_refused($$update prep_ticks set done = true$$,
  'nor changed there', 'permission denied');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$select public.record_prep_tick('b0000000-0000-4000-8000-000000157010', 'b0000000-0000-4000-8000-000000157001', true, 2)$$,
  'somebody with no access to production is told there is no such list', 'no such prep list');
select t.expect_value($$select count(*)::text from prep_ticks$$,
  'and cannot read the ticks', '0');

rollback;
