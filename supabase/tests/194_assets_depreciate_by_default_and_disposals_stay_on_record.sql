-- ---------------------------------------------------------------------------
-- Default depreciation per category, and the disposal history (0273)
-- ---------------------------------------------------------------------------
--   chef@   every section WRITE: asks, and changes the defaults
--   admin@  ADMIN with Costs and Maintenance write: decides
--   staff@  Maintenance READ only, no Costs
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-194', true);

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now())
on conflict do nothing;
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'ADMIN')
on conflict do nothing;
delete from member_access where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-0000000001a1'
   and section_code in ('COSTS', 'MAINTENANCE') and business_unit_id is null;
insert into member_access (org_id, user_id, section_code, level, granted_by_email) values
  (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'COSTS', 'WRITE', 'T-194'),
  (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'MAINTENANCE', 'WRITE', 'T-194');
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'MAINTENANCE' and business_unit_id is null;

-- A fryer with only a price, a combi with its own 3 y 6 m life, and a
-- category nobody has a default for.
insert into assets (id, org_id, code, name, category, commissioned_on) values
  ('b0000000-0000-4000-8000-000000194001', :'demo', 'T-194-A', 'T-194 Fryer', 'COOKING', current_date - 400),
  ('b0000000-0000-4000-8000-000000194002', :'demo', 'T-194-B', 'T-194 Combi', 'COOKING', current_date - 400),
  ('b0000000-0000-4000-8000-000000194003', :'demo', 'T-194-C', 'T-194 Till', 'OTHER_KIT', current_date - 400);
insert into asset_costs (asset_id, purchase_cost, useful_life_months) values
  ('b0000000-0000-4000-8000-000000194001', 4000, null),
  ('b0000000-0000-4000-8000-000000194002', 12000, 42),
  ('b0000000-0000-4000-8000-000000194003', 900, null);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── every venue starts with defaults ─────────────────────────────';
select t.expect_value($$select string_agg(category || '=' || useful_life_months, ' ' order by category)
    from asset_depreciation_defaults where org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a life for each category, in months, and one for the rest',
  '*=60 COOKING=96 ELECTRICAL=120 FIRE_SAFETY=120 HVAC=180 PLUMBING=180 REFRIGERATION=120 VENTILATION=180');

select '── an asset without its own life takes its category''s ─────────';
select t.expect_value($$select string_agg(code || ':' || useful_life_months || ':' || life_is_default || ':' || depreciation_method
                                        || ':' || residual_value::numeric(18,2), ' ' order by code)
    from asset_whole_life_cost where code like 'T-194-%'$$,
  'the fryer has cooking''s 8 years, the combi keeps its 42 months, the till falls back to 5 years; residual 0',
  'T-194-A:96:true:STRAIGHT_LINE:0.00 T-194-B:42:false:STRAIGHT_LINE:0.00 T-194-C:60:true:STRAIGHT_LINE:0.00');

select '── a venue changes a default, and that is kept ──────────────────';
select t.expect_rows($$update asset_depreciation_defaults set useful_life_months = 84, residual_percent = 10
    where category = 'COOKING' and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'somebody with Costs write can', 1);
select t.expect_value($$select useful_life_months || ' ' || residual_value::numeric(18,2) from asset_whole_life_cost where code = 'T-194-A'$$,
  'and the fryer follows it: 7 years, 10 % of 4000', '84 400.00');
select t.expect_value($$select updated_by_email || ' ' || (select count(*) from field_changes f
      where f.table_name = 'asset_depreciation_defaults' and f.record_id = d.id and f.action = 'UPDATE')
    from asset_depreciation_defaults d where category = 'COOKING' and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'who changed it is stamped, and each field change is in the history', 'chef@test.local 2');
select t.expect_refused($$delete from asset_depreciation_defaults where category = '*'$$,
  'a default is changed, never deleted', 'permission denied');
select t.expect_refused($$update asset_depreciation_defaults set useful_life_months = 0 where category = '*'$$,
  'a default life is at least a month', 'useful_life_months_check');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$update asset_depreciation_defaults set useful_life_months = 600 where category = '*'$$,
  'somebody without Costs cannot stretch every asset''s life at once', 0);
select t.expect_value($$select coalesce(useful_life_months::text, 'blank') || ' ' || coalesce(residual_value::text, 'hidden')
    from asset_whole_life_cost where code = 'T-194-A'$$,
  'and does not see a default life or a residual they cannot check', 'blank hidden');

select '── a disposal is frozen on approval ─────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.fixture($$select request_asset_disposal('b0000000-0000-4000-8000-000000194001', 'SOLD', 'T-194 replaced')$$);
select id as disposal from asset_disposals where asset_id = 'b0000000-0000-4000-8000-000000194001' \gset
select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_ok(format($$select decide_asset_disposal(%L, true, 600, 'Sold to a dealer')$$, :'disposal'),
  'another person with Costs approves it');
-- The asset is renamed and the default moved afterwards. The record keeps
-- what the write-off was decided on.
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
update assets set name = 'T-194 renamed' where id = 'b0000000-0000-4000-8000-000000194001';
update asset_depreciation_defaults set useful_life_months = 24 where category = 'COOKING';
update asset_costs set purchase_cost = 1 where asset_id = 'b0000000-0000-4000-8000-000000194001';
select t.expect_value($$select concat_ws(' ', asset_code, asset_name, status, decided_by_email, purchase_cost::numeric(18,2),
                                         residual_value::numeric(18,2), useful_life_months, depreciation_method, proceeds::numeric(18,2),
                                         disposed_on = current_date)
    from asset_disposal_history where asset_id = 'b0000000-0000-4000-8000-000000194001'$$,
  'the history keeps the name, cost, residual and default life as they were when it was approved',
  'T-194-A T-194 Fryer APPROVED admin@test.local 4000.00 400.00 84 STRAIGHT_LINE 600.00 t');

select '── nobody edits or removes the record ───────────────────────────';
select t.expect_refused(format($$update asset_disposal_values set proceeds = 0 where disposal_id = %L$$, :'disposal'),
  'the frozen figures cannot be changed', 'permission denied');
select t.expect_refused(format($$delete from asset_disposals where id = %L$$, :'disposal'),
  'a disposal cannot be deleted', 'permission denied');
select t.expect_refused($$insert into asset_disposal_values (disposal_id, org_id, proceeds, disposed_on)
    select id, org_id, 0, current_date from asset_disposals limit 1$$,
  'nor figures written by hand', 'permission denied');
reset role;
select t.expect_refused($$delete from assets where id = 'b0000000-0000-4000-8000-000000194001'$$,
  'and deleting the asset does not take its history with it', 'asset_disposals_asset_id_fkey');
set local role authenticated;

select '── the executive chef corrects it, and the old figures stay ─────';
reset role;
update department_approvers a set approver_email = 'owner@test.local', deputy_email = 'deputy@nowhere.test'
  from departments d where d.id = a.department_id and d.code = 'KITCHEN' and a.org_id = :'demo';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused(format($$select correct_asset_disposal(%L, 4000, 400, 84, 'STRAIGHT_LINE', null, current_date - 400, 650, current_date, 'dealer paid more')$$, :'disposal'),
  'Costs write alone is not enough: it takes the executive chef', 'only the executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused(format($$select correct_asset_disposal(%L, 4000, 400, 84, 'STRAIGHT_LINE', null, current_date - 400, 650, current_date, '  ')$$, :'disposal'),
  'a correction says why', 'say why');
select t.expect_ok(format($$select correct_asset_disposal(%L, 4000, 400, 84, 'STRAIGHT_LINE', null, current_date - 400, 650, current_date, 'dealer paid more')$$, :'disposal'),
  'the executive chef corrects what it fetched');
select t.expect_value($$select proceeds::numeric(18,2) || ' ' || corrections || ' ' || (select disposal_proceeds::numeric(18,2) from asset_costs
      where asset_id = 'b0000000-0000-4000-8000-000000194001')
    from asset_disposal_history where asset_id = 'b0000000-0000-4000-8000-000000194001'$$,
  'the history shows the new figure and that it was corrected, and the asset agrees', '650.00 1 650.00');
select t.expect_value($$select (old_values ->> 'proceeds')::numeric(18,2) || ' ' || (new_values ->> 'proceeds')::numeric(18,2) || ' ' || changed_by_email || ' ' || reason
    from asset_disposal_value_changes$$,
  'and the old figure is kept with who, when and why', '600.00 650.00 owner@test.local dealer paid more');
select t.expect_refused($$update asset_disposal_value_changes set reason = 'x'$$, 'the correction history cannot be rewritten', 'permission denied');
select t.expect_refused($$delete from asset_disposal_value_changes$$, 'or removed', 'permission denied');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused(format($$select correct_asset_disposal(%L, 1, 0, 1, null, null, null, 0, current_date, 'x')$$, :'disposal'),
  'somebody without Costs cannot correct one', 'no approved disposal');

select '── every request is in the history, money behind Costs ──────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.fixture($$select request_asset_disposal('b0000000-0000-4000-8000-000000194003', 'SCRAPPED', 'T-194 broken')$$);
select t.expect_value($$select string_agg(asset_code || ':' || status || ':' || values_shown, ' ' order by asset_code)
    from asset_disposal_history where asset_code like 'T-194-%'$$,
  'approved and still waiting are both listed', 'T-194-A:APPROVED:true T-194-C:REQUESTED:false');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select concat_ws('|', asset_name, status, values_shown, coalesce(proceeds::text, 'hidden'), coalesce(purchase_cost::text, 'hidden'))
    from asset_disposal_history where asset_code = 'T-194-A'$$,
  'Maintenance sees that it went and why; the money is hidden, not zero', 'T-194 Fryer|APPROVED|f|hidden|hidden');

rollback;
