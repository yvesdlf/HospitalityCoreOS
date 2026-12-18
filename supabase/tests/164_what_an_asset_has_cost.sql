-- ---------------------------------------------------------------------------
-- AST-007 + AST-008: whole-life cost and depreciation inputs (0239)
-- ---------------------------------------------------------------------------
--   chef@   every section, Costs and Purchasing included
--   staff@  given Maintenance READ here; no Costs
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-164', true);

update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'MAINTENANCE' and business_unit_id is null;

insert into assets (id, org_id, code, name, commissioned_on) values
  ('b0000000-0000-4000-8000-000000164001', :'demo', 'T-164', 'T-164 Fryer', current_date - 800);
insert into asset_costs (asset_id, purchase_cost, useful_life_months, residual_value)
values ('b0000000-0000-4000-8000-000000164001', 4000, 60, 200);

-- A repair a year and a half ago, one this month, and one cancelled.
insert into requisitions (id, org_id, reference_stem, reference, cost_centre_id, needed_by, justification, status,
                          requested_by, requested_by_email, total_amount)
select x.id, :'demo', public.next_reference_stem('KIT', :'demo'), 'PLACEHOLDER',
       (select id from cost_centres where org_id = :'demo' and code = 'KITCHEN'),
       current_date, 'T-164', 'SUBMITTED', 'a0000000-0000-0000-0000-000000000001', 'owner@test.local', 0
  from (values ('b0000000-0000-4000-8000-000000164011'::uuid), ('b0000000-0000-4000-8000-000000164012'), ('b0000000-0000-4000-8000-000000164013')) x(id);
insert into requisition_lines (org_id, requisition_id, description, quantity, unit, estimated_unit_price, line_total) values
  (:'demo', 'b0000000-0000-4000-8000-000000164011', 'T-164 element', 1, 'ea', 300, 300),
  (:'demo', 'b0000000-0000-4000-8000-000000164012', 'T-164 thermostat', 2, 'ea', 60.25, 120.50),
  (:'demo', 'b0000000-0000-4000-8000-000000164013', 'T-164 duplicate', 1, 'ea', 999, 999);
insert into work_orders (org_id, asset_id, title, priority, source, requisition_id, raised_at, labour_minutes, status, cancelled_reason) values
  (:'demo', 'b0000000-0000-4000-8000-000000164001', 'T-164 old', 'NORMAL', 'REACTIVE', 'b0000000-0000-4000-8000-000000164011', now() - interval '540 days', 90, 'OPEN', null),
  (:'demo', 'b0000000-0000-4000-8000-000000164001', 'T-164 new', 'NORMAL', 'REACTIVE', 'b0000000-0000-4000-8000-000000164012', now() - interval '5 days', 30, 'OPEN', null),
  (:'demo', 'b0000000-0000-4000-8000-000000164001', 'T-164 off', 'NORMAL', 'REACTIVE', 'b0000000-0000-4000-8000-000000164013', now() - interval '5 days', 600, 'CANCELLED', 'raised twice');

insert into meters (id, org_id, code, name, unit, asset_id, cost_per_unit) values
  ('b0000000-0000-4000-8000-000000164021', :'demo', 'T-164-M', 'T-164 fryer meter', 'KWH', 'b0000000-0000-4000-8000-000000164001', 0.25);
insert into meter_readings (org_id, meter_id, read_on, reading, read_by_email) values
  (:'demo', 'b0000000-0000-4000-8000-000000164021', current_date - 10, 1000, 'eng@test.local'),
  (:'demo', 'b0000000-0000-4000-8000-000000164021', current_date - 1, 1400, 'eng@test.local');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── the whole-life cost, for somebody who may see costs ──────────';
select t.expect_value($$select concat_ws(' ', purchase_cost::numeric(18,2), repairs_cost, repairs_cost_year, energy_cost, labour_hours, jobs, age_years)
    from asset_whole_life_cost where asset_id = 'b0000000-0000-4000-8000-000000164001'$$,
  'purchase, repairs (all and this year), energy, labour hours, jobs and age; the cancelled job counts for nothing',
  '4000.00 420.50 120.50 100.00 2.00 2 2.2');

select '── for somebody who may not ─────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select concat_ws('|', coalesce(purchase_cost::text, 'hidden'), coalesce(repairs_cost::text, 'hidden'),
                                         coalesce(energy_cost::text, 'hidden'), costs_shown, labour_hours)
    from asset_whole_life_cost where asset_id = 'b0000000-0000-4000-8000-000000164001'$$,
  'money is hidden, not zero, and the hours are still there', 'hidden|hidden|hidden|f|2.00');

select '── the depreciation inputs are sane ─────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$update asset_costs set residual_value = 4000 where asset_id = 'b0000000-0000-4000-8000-000000164001'$$,
  'a residual value is less than the cost', 'asset_costs_residual_below_cost');
select t.expect_refused($$update asset_costs set useful_life_months = 0 where asset_id = 'b0000000-0000-4000-8000-000000164001'$$,
  'a useful life is at least a month', 'asset_costs_useful_life_months_check');
select t.expect_refused($$update asset_costs set depreciation_rate = 1.5 where asset_id = 'b0000000-0000-4000-8000-000000164001'$$,
  'a declining rate is a fraction', 'asset_costs_depreciation_rate_check');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$update asset_costs set useful_life_months = 600 where asset_id = 'b0000000-0000-4000-8000-000000164001'$$,
  'somebody without Costs cannot stretch an asset''s life', 0);
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$update asset_costs set useful_life_months = 84, depreciation_method = 'DECLINING_BALANCE' where asset_id = 'b0000000-0000-4000-8000-000000164001'$$,
  'somebody with Costs can', 1);
select t.expect_value($$select count(*)::text from field_changes where table_name = 'asset_costs'
    and record_id = 'b0000000-0000-4000-8000-000000164001' and field_name in ('useful_life_months', 'depreciation_method') and action = 'UPDATE'$$,
  'and the change is recorded with who and when', '2');

rollback;
