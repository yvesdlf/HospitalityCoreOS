-- ---------------------------------------------------------------------------
-- IAM-003: a cook reads the recipe and not what it costs, and the person who
-- decides otherwise is the one they report to (0165, 0166)
-- ---------------------------------------------------------------------------
-- People in Demo Kitchen for this file:
--   owner@   OWNER
--   chef@    CHEF, every section WRITE (fixtures), employee T-CHEF
--   staff@   CHEF, reports to chef@ (employee T-5), recipes WRITE, no costs,
--            and no Suppliers either: the fixtures grant staff@ nothing else
--   nobody@  CHEF, no grants, nobody's superior
--   admin@   ADMIN, Administration WRITE, nobody's superior
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-costs scenario', true);

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'ADMIN')
on conflict do nothing;

-- The hierarchy: chef@ has an employee record, and staff@'s reports to it.
insert into employees (id, org_id, user_id, employee_number, first_name, last_name,
                       work_email, employment_status)
values ('b0000000-0000-4000-8000-0000001040c1', :'demo',
        'a0000000-0000-0000-0000-000000000002', 'T-CHEF', 'Head', 'Chef',
        'chef@test.local', 'ACTIVE');
update employees set manager_id = 'b0000000-0000-4000-8000-0000001040c1'
 where org_id = :'demo' and employee_number = 'T-5';

update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'RECIPES' and business_unit_id is null;
-- Inventory, so the stocktake below is a row they can see at all; otherwise
-- the check of its value would pass on an empty result.
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'INVENTORY' and business_unit_id is null;

-- One dish with a cost, a line, a product with a price, and a stocktake.
insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit)
values ('b0000000-0000-4000-8000-000000104001', :'demo', 'T-Saffron-104', 'Store', 'g', 'ACTIVE', 'g', 'g');
insert into product_costs (product_id, gross_price_per_unit)
values ('b0000000-0000-4000-8000-000000104001', 50);
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, menu_price)
values ('b0000000-0000-4000-8000-000000104010', :'demo', 'T-Paella-104', 'Mains', 'NEW', 1, 'portion', 120000);
insert into recipe_lines (recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000104010', 1, 'b0000000-0000-4000-8000-000000104001', 2, 'g', 2, 'g');
insert into recipe_costs (recipe_id, total_cost, food_cost_percent)
values ('b0000000-0000-4000-8000-000000104010', 30000, 25);
insert into recipe_line_costs (recipe_id, line_number, cost_per_unit, line_cost)
values ('b0000000-0000-4000-8000-000000104010', 1, 50, 100);
insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit, version)
values ('b0000000-0000-4000-8000-000000104030', :'demo', 'T-Stock-104', 'Base', 'NEW', 1, 'l', 1);
insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values (:'demo', 'b0000000-0000-4000-8000-000000104030', 1,
        'b0000000-0000-4000-8000-000000104001', 1, 'g', 1, 'g');
insert into stocktakes (id, org_id, reference, status)
values ('b0000000-0000-4000-8000-000000104020', :'demo', 'T-ST-104', 'OPEN');
insert into stocktake_lines (stocktake_id, org_id, product_id, expected_qty, counted_qty, count_unit)
values ('b0000000-0000-4000-8000-000000104020', :'demo',
        'b0000000-0000-4000-8000-000000104001', 10, 8, 'g');

select '── costs: no column of a catalogue row is money any more ────────';

/*
 * The whole of 0166 in one check. If somebody adds a price back onto a
 * catalogue table, RLS cannot hide it and every member reads it again.
 */
select t.expect_value($$
  select coalesce(string_agg(table_name || '.' || column_name, ', ' order by 1), '')
    from information_schema.columns
   where table_schema = 'public'
     and table_name in ('products', 'product_suppliers', 'recipes', 'sub_recipes',
                        'recipe_lines', 'sub_recipe_lines')
     and column_name ~ '(cost|price_per|pack_price|margin|gross_profit|total_cog|_amount)'
     -- A selling price is printed on the menu; a margin percentage is a
     -- parameter the chef sets, not money.
     and column_name not in ('menu_price', 'security_margin_percent')$$,
  'the shared catalogue carries no cost or price column', '');

select '── costs: what a cook sees ──────────────────────────────────────';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');

select t.expect_value($$
  select count(*)::text from recipes where id = 'b0000000-0000-4000-8000-000000104010'$$,
  'the cook reads the dish', '1');
select t.expect_value($$
  select count(*)::text from recipe_lines where recipe_id = 'b0000000-0000-4000-8000-000000104010'$$,
  'and its lines', '1');
select t.expect_value($$
  select ((select count(*) from product_costs) + (select count(*) from product_supplier_costs)
       + (select count(*) from recipe_costs)
       + (select count(*) from recipe_line_costs) + (select count(*) from sub_recipe_costs)
       + (select count(*) from sub_recipe_line_costs))::text$$,
  'and not one cost row of any kind', '0');
select t.expect_value($$
  select coalesce(gross_price_per_unit::text, 'hidden') || ' ' || coalesce(difference_value::text, 'hidden')
    from stocktake_variance where reference = 'T-ST-104'$$,
  'a stocktake shows the shortfall in grams, not what it is worth', 'hidden hidden');

select '── costs: what a cook cannot write ──────────────────────────────';

select t.expect_fail($$
  insert into product_costs (product_id, gross_price_per_unit)
  values ('b0000000-0000-4000-8000-000000104001', 1)$$,
  'the cook cannot write a price directly');
select t.expect_value($$
  select write_costs('recipes', 'b0000000-0000-4000-8000-000000104010',
                     '{"total_cost": 0, "food_cost_percent": 0}'::jsonb)::text$$,
  'a save that carries figures from the cook does not write them', 'false');

-- Read back as somebody who can see it.
reset role;
select t.expect_value($$
  select total_cost::text || ' ' || needs_recost::text from recipe_costs
   where recipe_id = 'b0000000-0000-4000-8000-000000104010'$$,
  'the real cost stands, and the dish says it needs re-costing', '30000.00000 true');

update recipe_costs set needs_recost = false
 where recipe_id = 'b0000000-0000-4000-8000-000000104010';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$
  update recipe_lines set nett_qty = 3
   where recipe_id = 'b0000000-0000-4000-8000-000000104010' and line_number = 1$$,
  'the cook corrects a quantity, which is theirs to change', 1);
reset role;
select t.expect_value($$
  select needs_recost::text from recipe_costs
   where recipe_id = 'b0000000-0000-4000-8000-000000104010'$$,
  'and the dish is marked stale by it', 'true');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$
  select write_costs('recipes', 'b0000000-0000-4000-8000-000000104010',
                     '{"total_cost": 31000}'::jsonb)::text$$,
  'the chef re-costs it', 'true');
select t.expect_value($$
  select total_cost::text || ' ' || food_cost_percent::text || ' ' || needs_recost::text
    from recipe_costs where recipe_id = 'b0000000-0000-4000-8000-000000104010'$$,
  'which writes the figure sent, keeps the ones not sent, and clears the mark',
  '31000.00000 25.000 false');

select t.expect_refused($$
  select write_costs('employees', 'b0000000-0000-4000-8000-0000001040c1', '{}'::jsonb)$$,
  'write_costs cannot be pointed at another table', 'does not write the costs of');

select '── costs: a stale mark is only left by somebody who could edit the dish ──';

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$
  select write_costs('recipes', 'b0000000-0000-4000-8000-000000104010', '{}'::jsonb)$$,
  'somebody without Recipes cannot flag a dish stale either', 'edit access to Recipes');

select '── costs: who may grant them ────────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$
  insert into member_access (org_id, user_id, section_code, level)
  values ((select id from organizations where name = 'Demo Kitchen'),
          'a0000000-0000-0000-0000-000000000004', 'COSTS', 'READ')$$,
  'somebody who is not their superior cannot grant a cook costs',
  'only the person they report to');

select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_refused($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'COSTS', 'READ',
                            null::uuid, 'T-admin tries')$$,
  'nor can an administrator who is not their superior',
  'only the person they report to');
select t.expect_ok($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'HYGIENE', 'READ',
                            null::uuid, 'T-admin grants hygiene')$$,
  'while the same administrator still runs the rest of the grid');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'COSTS', 'READ',
                            null::uuid, 'T-I would like to see costs')$$,
  'nobody grants costs to themselves', 'their own access');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'COSTS', 'READ',
                            null::uuid, 'T-chef lets the sous see costs')$$,
  'the cook''s own superior grants them costs');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$
  select total_cost::text from recipe_costs
   where recipe_id = 'b0000000-0000-4000-8000-000000104010'$$,
  'and the cook now reads what the dish costs', '31000.00000');
select t.expect_value($$
  select write_costs('recipes', 'b0000000-0000-4000-8000-000000104010',
                     '{"total_cost": 1}'::jsonb)::text$$,
  'but reading is not writing', 'false');

-- The chef holds only READ now: they cannot hand out more than that.
reset role;
select t.act_as_nobody();
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000002'
   and section_code = 'COSTS' and business_unit_id is null;
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'COSTS', 'WRITE',
                            null::uuid, 'T-more than I have')$$,
  'a superior cannot grant more than they hold', 'when you hold read');
select t.expect_ok($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'COSTS', 'NONE',
                            null::uuid, 'T-taken back')$$,
  'and can take it away again');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$
  select set_section_access('a0000000-0000-0000-0000-000000000003', 'COSTS', 'WRITE',
                            null::uuid, 'T-owner grants anyone')$$,
  'an owner grants costs to somebody with no superior on record');
select t.expect_value($$
  select level::text from member_access
   where user_id = 'a0000000-0000-0000-0000-000000000003' and section_code = 'COSTS'$$,
  'and the grant is there', 'WRITE');

select '── costs: a save of figures alone moves the version on ─────────';

/*
 * The sub-recipe's own columns are untouched by a cost-only save, so before
 * 0166 §10 the second save below, from the same stale screen, was accepted.
 */
reset role;
select t.act_as_nobody();
select t.expect_value($$
  select apply_partial_update('sub_recipes', 'b0000000-0000-4000-8000-000000104030',
                              '{"total_cost": 5}'::jsonb, 1)::text$$,
  'a cost-only save at the current version is a save', '1');
select t.expect_value($$
  select apply_partial_update('sub_recipes', 'b0000000-0000-4000-8000-000000104030',
                              '{"total_cost": 6}'::jsonb, 1)::text$$,
  'and a second one at the same version is refused', '0');

select '── costs: a cook deletes what is theirs to delete ───────────────';

/*
 * Deleting a dish deletes its lines by cascade, and each line's delete asks
 * for the dish to be marked stale. The mark must not be written for a dish
 * that no longer exists, or the delete fails with it.
 */
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$
  delete from sub_recipes where id = 'b0000000-0000-4000-8000-000000104030'$$,
  'the cook deletes a preparation with lines', 1);
select t.expect_rows($$
  delete from recipes where id = 'b0000000-0000-4000-8000-000000104010'$$,
  'and a dish with lines', 1);

select '── costs: taking access away is not a grant ────────────────────';

/*
 * Making somebody a viewer lowers their WRITE to READ (0163), and removing
 * them deletes every grant they hold. Both run through 0165's guard. An
 * administrator who is not the person's superior did both before 0165 and
 * must still: otherwise a member keeps costing until their superior is in.
 */
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'COSTS', 'WRITE',
                            null::uuid, 'T-owner grants staff costs')$$,
  'the owner gives the cook costing');

select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_ok($$
  select change_member_role('a0000000-0000-0000-0000-000000000004', 'VIEWER', 'T-demoted')$$,
  'an administrator who is not their superior makes them a viewer');
reset role;
select t.expect_value($$
  select level::text from member_access
   where user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'COSTS'
     and business_unit_id is null$$,
  'which lowers their costing to reading', 'READ');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_ok($$
  select remove_member('a0000000-0000-0000-0000-000000000004', 'T-removed')$$,
  'and can remove them from the venue');
reset role;
select t.expect_value($$
  select count(*)::text from member_access
   where user_id = 'a0000000-0000-0000-0000-000000000004'
     and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'taking their costing with everything else, so coming back does not restore it', '0');

rollback;
