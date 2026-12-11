-- ---------------------------------------------------------------------------
-- NUT-001: a cascade writes nutrition with the cost, in one transaction,
-- under the caller's own rights (0161)
-- ---------------------------------------------------------------------------
-- chef@ edits recipes in Demo Kitchen; nobody@ has no grants.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into sub_recipes (id, org_id, name) values
  ('c0000000-0000-4000-8000-0000000000e1', :'demo', 'T-nutrition stock');

set local role authenticated;

select '── the cascade carries nutrition ────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$select apply_cascade_with_nutrition(
  '[{"id": "c0000000-0000-4000-8000-0000000000e1", "total_cost": 10, "cost_per_unit": 0.01,
     "allergens": [], "lines": [],
     "nutrition": {"fat_g": 4.6, "carbs_g": 11.2, "protein_g": 8.4, "vit_a_mg": 0, "vit_c_mg": 0,
                   "calcium_mg": 0, "iron_mg": 0, "sodium_mg": 60, "kcal": 146}}]'::jsonb)$$,
  'a chef''s cascade reaches a preparation');
select t.expect_value($$
  select concat_ws(' ', c.total_cost::numeric(10,2), s.kcal::numeric(10,1), s.fat_g::numeric(10,1), s.sodium_mg::numeric(10,1))
    from sub_recipes s join sub_recipe_costs c on c.sub_recipe_id = s.id
   where s.id = 'c0000000-0000-4000-8000-0000000000e1'$$,
  'and writes the cost and the nutrition together', '10.00 146.0 4.6 60.0');

select '── under the caller''s own rights ───────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_fail($$select apply_cascade_with_nutrition(
  '[{"id": "c0000000-0000-4000-8000-0000000000e1", "total_cost": 0, "cost_per_unit": 0,
     "allergens": [], "lines": [], "nutrition": {"kcal": 9999}}]'::jsonb)$$,
  'somebody who may not edit recipes cannot write nutrition through it');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select kcal::numeric(10,1)::text from sub_recipes where id = 'c0000000-0000-4000-8000-0000000000e1'$$,
  'and the figure is unchanged', '146.0');
select t.expect_value($$
  select (not p.prosecdef)::text from pg_proc p where p.proname = 'apply_cascade_with_nutrition'$$,
  'it runs as the caller, not as its owner', 'true');

rollback;
