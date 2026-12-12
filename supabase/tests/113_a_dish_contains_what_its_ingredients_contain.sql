-- ---------------------------------------------------------------------------
-- ALG-002: a dish contains what its ingredients contain (0175)
-- ---------------------------------------------------------------------------
-- Fixtures, all in Demo Kitchen, written by the chef:
--   T-113-nuts    a product, no allergens yet
--   T-113-base    a preparation using T-113-nuts
--   T-113-direct  a dish using T-113-nuts directly
--   T-113-nested  a dish using T-113-base (two levels from the product)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

insert into products (id, org_id, name, category, pack_unit, status) values
  ('b0000000-0000-4000-8000-000000113001', :'demo', 'T-113-nuts', 'Dry', 'kg', 'ACTIVE');
insert into sub_recipes (id, org_id, name, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000000113020', :'demo', 'T-113-base', 10, 'kg');
insert into sub_recipe_lines (sub_recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000113020', 1, 'b0000000-0000-4000-8000-000000113001', 1, 'g', 1, 'g');
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit) values
  ('b0000000-0000-4000-8000-000000113010', :'demo', 'T-113-direct', 'Main', 'NEW', 1, 'portion'),
  ('b0000000-0000-4000-8000-000000113011', :'demo', 'T-113-nested', 'Main', 'NEW', 1, 'portion');
insert into recipe_lines (recipe_id, line_number, product_id, sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit) values
  ('b0000000-0000-4000-8000-000000113010', 1, 'b0000000-0000-4000-8000-000000113001', null, 1, 'kg', 1, 'kg'),
  ('b0000000-0000-4000-8000-000000113011', 1, null, 'b0000000-0000-4000-8000-000000113020', 5, 'g', 5, 'g');
set constraints all immediate; set constraints all deferred;

select '── a product''s allergen reaches every dish, however it was changed ──';

-- A plain UPDATE, as an import or the API would make it: no screen re-costs
-- anything. Before 0175 both dishes still said they had no peanuts.
update products set allergens = '{PEANUTS}' where id = 'b0000000-0000-4000-8000-000000113001';
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'the dish using it directly now contains peanuts', 'PEANUTS');
select t.expect_value($$select array_to_string(allergens, ',') from sub_recipes where id = 'b0000000-0000-4000-8000-000000113020'$$,
  'so does the preparation using it', 'PEANUTS');
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113011'$$,
  'and the dish two levels up, from 5 g of a 10 kg batch: a trace is a presence', 'PEANUTS');

select '── an inherited allergen cannot be taken off ──────────────────────';

select t.expect_refused($$update recipes set allergens = '{}' where id = 'b0000000-0000-4000-8000-000000113010';
                          set constraints all immediate$$,
  'clearing the dish''s allergens is refused at commit', 'contains peanuts through T-113-nuts');
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'and the dish still contains peanuts', 'PEANUTS');
select t.expect_refused($$update sub_recipes set allergens = '{}' where id = 'b0000000-0000-4000-8000-000000113020';
                          set constraints all immediate$$,
  'the same for a preparation', 'contains peanuts through T-113-nuts');

select '── a chef''s own allergen is kept, and stays theirs to remove (0178) ──';

select t.expect_rows($$update recipes set declared_allergens = '{fish}' where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'a chef adds fish (a shared fryer) to the dish', 1);
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'and the card lists it beside what the ingredients bring', 'FISH,PEANUTS');
select t.expect_value($$select array_to_string(declared_allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'stored as declared, in the canonical code', 'FISH');

-- The screen re-costs a dish by sending the allergens its lines bring and
-- nothing else. Before 0178 this dropped the fish (asserted then as a gap).
select public.apply_cascade('[]'::jsonb, jsonb_build_array(
  (select to_jsonb(r) - 'declared_allergens' || jsonb_build_object('allergens', '["PEANUTS"]'::jsonb,
     'lines', (select jsonb_agg(to_jsonb(l)) from recipe_lines l where l.recipe_id = r.id))
     from recipes r where id = 'b0000000-0000-4000-8000-000000113010')));
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'a re-cost from the screen keeps the chef''s fish', 'FISH,PEANUTS');
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113011'$$,
  'and a declaration on one dish reaches no other', 'PEANUTS');

select t.expect_rows($$update sub_recipes set declared_allergens = '{SESAME}' where id = 'b0000000-0000-4000-8000-000000113020'$$,
  'a chef declares sesame on the preparation, touching nothing else', 1);
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113011'$$,
  'and the dish built on it gains sesame', 'PEANUTS,SESAME');
-- Undeclared again, and the dish's own list put back, so the checks below
-- start from where they did before 0178.
update sub_recipes set declared_allergens = '{}' where id = 'b0000000-0000-4000-8000-000000113020';
update recipes set allergens = '{PEANUTS}' where id = 'b0000000-0000-4000-8000-000000113011';
set constraints all immediate; set constraints all deferred;

select t.expect_rows($$update recipes set declared_allergens = '{}' where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'the chef takes their fish off again', 1);
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'and only the fish went', 'PEANUTS');

select t.expect_refused($$update recipes set declared_allergens = '{PEANUTS}', allergens = '{PEANUTS}' where id = 'b0000000-0000-4000-8000-000000113010';
                          update recipes set declared_allergens = '{}', allergens = '{}' where id = 'b0000000-0000-4000-8000-000000113010';
                          set constraints all immediate$$,
  'declaring what an ingredient brings, then undeclaring it, cannot take it off', 'contains peanuts through T-113-nuts');
set constraints all deferred;

select '── taking the ingredient out is the way to take its allergen out ──';

-- A save in the order apply_cascade makes it: the header first, the lines
-- after. Judged at commit, against the lines as they end up.
update recipes set allergens = '{}' where id = 'b0000000-0000-4000-8000-000000113010';
delete from recipe_lines where recipe_id = 'b0000000-0000-4000-8000-000000113010';
select t.expect_ok($$set constraints all immediate$$, 'a dish saved without the nut ingredient commits');
set constraints all deferred;
select t.expect_value($$select coalesce(array_to_string(allergens, ','), '') from recipes where id = 'b0000000-0000-4000-8000-000000113010'$$,
  'and no longer contains peanuts', '');

select '── a product that loses an allergen does not strip it from dishes ──';

update products set allergens = '{}' where id = 'b0000000-0000-4000-8000-000000113001';
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(allergens, ',') from recipes where id = 'b0000000-0000-4000-8000-000000113011'$$,
  'the nested dish keeps peanuts until a person re-saves it: over-declaring is the safe error', 'PEANUTS');

rollback;
