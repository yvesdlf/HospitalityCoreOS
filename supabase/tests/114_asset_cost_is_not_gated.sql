-- ---------------------------------------------------------------------------
-- AST-001: what an asset's purchase cost is shown to (a gap, asserted as it is)
-- ---------------------------------------------------------------------------
-- The asset-management spec: "Purchase cost and book value need view_costs."
-- 0166 moved every money column off the catalogue tables so row security
-- could keep them from people without Costs. assets.purchase_cost (0055)
-- was not moved, and asset_health repeats it. So anybody who can read the
-- Maintenance section reads what each asset cost.
--
-- Asserted as it is, so these go red when it is fixed: the fix is a column
-- moved to its own table, which is a data-model change and waits on a
-- decision (docs/modules/asset-management/AUDIT.md).
--
--   staff@  CHEF, no Costs (fixtures), given Maintenance READ here
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'MAINTENANCE' and business_unit_id is null;
select t.expect_value($$select coalesce(max(level::text), 'NONE') from member_access
   where user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'COSTS'
     and business_unit_id is null$$,
  'precondition: staff@ has no Costs', 'NONE');

insert into assets (id, org_id, code, name, purchase_cost)
values ('b0000000-0000-4000-8000-000000114001', :'demo', 'T-114', 'T-Combi oven', 182000000);

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
set local role authenticated;

select t.expect_value($$select name from assets where id = 'b0000000-0000-4000-8000-000000114001'$$,
  'staff@ can read the asset, as Maintenance READ should allow', 'T-Combi oven');
select t.expect_value($$select purchase_cost::bigint::text from assets where id = 'b0000000-0000-4000-8000-000000114001'$$,
  'GAP: and what it cost, without Costs (should be hidden)', '182000000');
select t.expect_value($$select purchase_cost::bigint::text from asset_health where asset_id = 'b0000000-0000-4000-8000-000000114001'$$,
  'GAP: and again through asset_health (should be hidden)', '182000000');

rollback;
