-- ---------------------------------------------------------------------------
-- AST-001: what an asset cost is behind Costs, and plant with a history is
-- disposed of, not deleted (0181)
-- ---------------------------------------------------------------------------
-- Until 0181 this file asserted the gap: staff@ with Maintenance read and no
-- Costs read what each asset cost, directly and through asset_health.
--
--   staff@  CHEF, no Costs (fixtures), given Maintenance READ here
--   chef@   CHEF, every section WRITE, Costs included
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-114', true);

update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'MAINTENANCE' and business_unit_id is null;
select t.expect_value($$select coalesce(max(level::text), 'NONE') from member_access
   where user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'COSTS'
     and business_unit_id is null$$,
  'precondition: staff@ has no Costs', 'NONE');

insert into assets (id, org_id, code, name) values
  ('b0000000-0000-4000-8000-000000114001', :'demo', 'T-114',   'T-Combi oven'),
  ('b0000000-0000-4000-8000-000000114002', :'demo', 'T-114-B', 'T-Typo asset');
insert into asset_costs (asset_id, purchase_cost)
values ('b0000000-0000-4000-8000-000000114001', 182000000);
insert into work_orders (org_id, asset_id, title, priority, source)
values (:'demo', 'b0000000-0000-4000-8000-000000114001', 'T-114 door seal', 'NORMAL', 'REACTIVE');

select '── no column of an asset is money any more ───────────────────────';

select t.expect_value($$
  select coalesce(string_agg(column_name, ', ' order by 1), '')
    from information_schema.columns
   where table_schema = 'public' and table_name = 'assets'
     and column_name ~ '(cost|price|value|amount)'$$,
  'assets carries no cost column, so row security on asset_costs is the whole control', '');

select '── staff without Costs read the asset, not what it cost ──────────';

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
set local role authenticated;
select t.expect_value($$select name from assets where id = 'b0000000-0000-4000-8000-000000114001'$$,
  'staff@ reads the asset, as Maintenance READ allows', 'T-Combi oven');
select t.expect_value($$select count(*)::text from asset_costs where asset_id = 'b0000000-0000-4000-8000-000000114001'$$,
  'but not its cost row', '0');
select t.expect_value($$select coalesce(purchase_cost::text, 'hidden') || ' ' || jobs_open::text
                          from asset_health where asset_id = 'b0000000-0000-4000-8000-000000114001'$$,
  'and asset_health shows the rest of the row with the cost left out', 'hidden 1');
select t.expect_refused($$insert into asset_costs (asset_id, purchase_cost) values ('b0000000-0000-4000-8000-000000114002', 1)$$,
  'nor can staff@ write one', 'row-level security');

select '── somebody with Costs reads it ───────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select purchase_cost::bigint::text from asset_health where asset_id = 'b0000000-0000-4000-8000-000000114001'$$,
  'chef@, with Costs, reads what it cost', '182000000');

select '── plant with a history is disposed of, not deleted ──────────────';

select t.expect_refused($$delete from assets where id = 'b0000000-0000-4000-8000-000000114001'$$,
  'deleting an asset with work orders is refused', 'Set it to Disposed instead');
select t.expect_value($$select count(*)::text from work_orders where asset_id = 'b0000000-0000-4000-8000-000000114001'$$,
  'and its work orders still name it', '1');
-- Since 0240 a disposal is requested and approved by somebody else (test
-- 165). Here it is made as the approval makes it, as the database owner, so
-- the rest of this file still tests what disposal does to the reports.
select t.expect_refused($$update assets set status = 'DISPOSED' where id = 'b0000000-0000-4000-8000-000000114001'$$,
  'disposing of it is the way, but not by a plain update', 'request and approval');
reset role;
select t.expect_rows($$update assets set status = 'DISPOSED' where id = 'b0000000-0000-4000-8000-000000114001'$$,
  'disposing of it, as the approval does', 1);
set local role authenticated;
select t.expect_value($$select count(*)::text from asset_health where asset_id = 'b0000000-0000-4000-8000-000000114001'$$,
  'a disposed asset leaves the health report', '0');
select t.expect_rows($$delete from assets where id = 'b0000000-0000-4000-8000-000000114002'$$,
  'an asset entered by mistake, with no history, is deleted', 1);

reset role;
select t.act_as_nobody();
select t.expect_value($$select changed_by_email || ' ' || old_value || '>' || new_value from field_changes
   where table_name = 'assets' and record_id = 'b0000000-0000-4000-8000-000000114001' and field_name = 'status'$$,
  'and who disposed of it is recorded', 'chef@test.local IN_SERVICE>DISPOSED');

rollback;
