-- ---------------------------------------------------------------------------
-- A recipe's header and lines save in one transaction (0198)
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-132', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit)
values ('b0000000-0000-4000-8000-000000132001', :'demo', 'T-Rice-132', 'Store', 'g', 'ACTIVE', 'g', 'g');
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, menu_price)
values ('b0000000-0000-4000-8000-000000132010', :'demo', 'T-Risotto-132', 'Mains', 'NEW', 4, 'portion', 100);
insert into recipe_lines (recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000132010', 1, 'b0000000-0000-4000-8000-000000132001', 320, 'g', 320, 'g'),
       ('b0000000-0000-4000-8000-000000132010', 2, 'b0000000-0000-4000-8000-000000132001', 10, 'g', 10, 'g');
set constraints all immediate; set constraints all deferred;

select '── one Save, one version ───────────────────────────────────────';

select public.save_recipe('b0000000-0000-4000-8000-000000132010',
  '{"name": "T-Saffron risotto-132", "menu_price": 140}'::jsonb,
  (select version from recipes where id = 'b0000000-0000-4000-8000-000000132010'),
  '[{"line_number": 1, "product_id": "b0000000-0000-4000-8000-000000132001", "nett_qty": 300, "nett_unit": "g", "gross_qty": 300, "gross_unit": "g", "ref_percent": 0}]'::jsonb);
set constraints all immediate; set constraints all deferred;

select t.expect_value($$select string_agg(version_no || ':' || (snapshot ->> 'name') || ':' || jsonb_array_length(snapshot -> 'lines'), ',' order by version_no)
                         from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000132010'$$,
  'header and lines together are one new version, never a dish with no lines',
  '1:T-Risotto-132:2,2:T-Saffron risotto-132:1');

select '── refused as a whole ──────────────────────────────────────────';

select t.expect_refused($$select public.save_recipe('b0000000-0000-4000-8000-000000132010',
  '{"name": "T-lost-132"}'::jsonb, null,
  '[{"line_number": 1, "product_id": "b0000000-0000-4000-8000-0000001329ff", "nett_qty": 1, "nett_unit": "g", "gross_qty": 1, "gross_unit": "g", "ref_percent": 0}]'::jsonb)$$,
  'a line naming a product that does not exist is refused', 'foreign key');
select t.expect_value($$select name || ':' || (select count(*) from recipe_lines where recipe_id = r.id) from recipes r
                         where id = 'b0000000-0000-4000-8000-000000132010'$$,
  'and takes the header with it: the dish keeps its name and its line', 'T-Saffron risotto-132:1');

select t.expect_refused($$select public.save_recipe('b0000000-0000-4000-8000-000000132010', '{"name": "T-stale-132"}'::jsonb, 1, null)$$,
  'a save from a stale screen is refused as a conflict', 'changed by somebody else');

select version as v132 from recipes where id = 'b0000000-0000-4000-8000-000000132010' \gset
select public.save_recipe('b0000000-0000-4000-8000-000000132010',
  jsonb_build_object('org_id', gen_random_uuid(), 'version', 1, 'name', 'T-moved-132'), null, null);
select t.expect_value($$select (org_id::text = (select id::text from organizations where name = 'Demo Kitchen')) || ':' || name || ':' || version
                         from recipes where id = 'b0000000-0000-4000-8000-000000132010'$$,
  'a venue or a version in the row is ignored: the dish stays here and its version moves on by one',
  'true:T-moved-132:' || (:v132 + 1));

select public.save_recipe('b0000000-0000-4000-8000-000000132010',
  '{"menu_price": 5, "total_cog": 120, "food_cost_percent": 2400, "gross_profit_percent": -2300}'::jsonb, null, null);
select t.expect_value($$select food_cost_percent::numeric::text || ':' || gross_profit_percent::numeric::text from recipe_costs
                         where recipe_id = 'b0000000-0000-4000-8000-000000132010'$$,
  'a dish costing 24 times its price saves, figures and all', '2400.000:-2300.000');

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_refused($$select public.save_recipe('b0000000-0000-4000-8000-000000132010', '{"name": "T-nobody-132"}'::jsonb, null, null)$$,
  'somebody without Recipes cannot save through it', 'edit access');

rollback;
