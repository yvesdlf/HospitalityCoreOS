-- ---------------------------------------------------------------------------
-- ALG-001: contains, may contain, free from; and allergens a venue adds (0171)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit, allergens)
values ('b0000000-0000-4000-8000-000000109001', :'demo', 'T-Granola-109', 'Dry', 'g', 'ACTIVE', 'g', 'g', '{GLUTEN_CEREALS}');

select '── allergen states: the three, and what each may not be ────────';

select t.expect_ok($$
  update products set may_contain = '{peanuts, milk}', free_from = '{sesame}'
   where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'a product can contain one thing, may contain two, and be free from a fourth');
select t.expect_value($$
  select array_to_string(allergens, ',') || ' | ' || array_to_string(may_contain, ',') || ' | ' || array_to_string(free_from, ',')
    from products where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'each normalised to the registry''s codes',
  'GLUTEN_CEREALS | MILK,PEANUTS | SESAME');

update products set may_contain = '{GLUTEN_CEREALS, MILK}' where id = 'b0000000-0000-4000-8000-000000109001';
select t.expect_value($$
  select array_to_string(may_contain, ',') from products where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'what it contains it does not also "may contain": the weaker statement goes', 'MILK');

select t.expect_refused($$
  update products set free_from = '{gluten}' where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'contains gluten and free from gluten is refused', 'both present and free from');
select t.expect_refused($$
  update products set free_from = '{MILK}' where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'and so is may contain milk and free from milk', 'both present and free from');

update products set allergens_need_review = true, allergen_review_note = 'T-new supplier', free_from = '{}'
 where id = 'b0000000-0000-4000-8000-000000109001';
select t.expect_refused($$
  update products set free_from = '{SESAME, MUSTARD}' where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'a free-from claim is refused while nobody has read the label', 'checked against the label');
update products set allergens_need_review = false, allergen_review_note = null, free_from = '{SESAME}'
 where id = 'b0000000-0000-4000-8000-000000109001';
select t.expect_refused($$
  update products set allergens_need_review = true where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'and an existing claim cannot stand on a list that is back under review', 'checked against the label');

select '── allergen states: a venue''s own allergens ─────────────────────';

set local role authenticated;
select t.expect_ok($$
  insert into custom_allergens (code, name, note) values ('kiwi', 'Kiwi fruit', 'T-guest list')$$,
  'a chef adds an allergen the law does not list');
select t.expect_value($$ select code || ' ' || created_by_email from custom_allergens where name = 'Kiwi fruit' $$,
  'with its code tidied and who added it', 'KIWI chef@test.local');
select t.expect_refused($$
  insert into custom_allergens (code, name) values ('DAIRY', 'Milk')$$,
  'but not a second definition of milk under another code', 'already a regulatory allergen');
select t.expect_fail($$ delete from custom_allergens where code = 'KIWI' $$,
  'nor delete one a product might carry');

reset role;
update products set may_contain = '{KIWI}' where id = 'b0000000-0000-4000-8000-000000109001';
select t.expect_value($$
  select array_to_string(may_contain, ',') from products where id = 'b0000000-0000-4000-8000-000000109001'$$,
  'and a product can carry it like any other', 'KIWI');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_fail($$ insert into custom_allergens (org_id, code, name)
  values ((select id from organizations where name = 'Demo Kitchen'), 'GARLIC', 'Garlic') $$,
  'somebody who cannot write recipes cannot add one');

reset role;
select '── allergen states: "may contain" travels up to the dish ────────';

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
update products set may_contain = '{PEANUTS}', allergens = '{GLUTEN_CEREALS}'
 where id = 'b0000000-0000-4000-8000-000000109001';
insert into sub_recipes (id, org_id, name, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000000109020', :'demo', 'T-Crumble-109', 1, 'kg');
insert into sub_recipe_lines (sub_recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000109020', 1, 'b0000000-0000-4000-8000-000000109001', 500, 'g', 500, 'g');
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, allergens, may_contain)
values ('b0000000-0000-4000-8000-000000109010', :'demo', 'T-Parfait-109', 'Dessert', 'NEW', 1, 'portion',
        '{PEANUTS}', '{SESAME}');
insert into recipe_lines (recipe_id, line_number, sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000109010', 1, 'b0000000-0000-4000-8000-000000109020', 80, 'g', 80, 'g');
set constraints all immediate; set constraints all deferred;

select t.expect_value($$ select array_to_string(may_contain, ',') from sub_recipes where id = 'b0000000-0000-4000-8000-000000109020' $$,
  'a sub-recipe may contain what its product may contain', 'PEANUTS');
select t.expect_value($$ select coalesce(array_to_string(may_contain, ','), '') from recipes where id = 'b0000000-0000-4000-8000-000000109010' $$,
  'the dish does not say "may contain peanuts" when it contains them, nor keep a sesame warning nobody''s line gives', '');

-- Only the hand-written peanuts come off: the gluten the crumble brings in
-- cannot be taken off the dish (0175), and an earlier version of this line
-- cleared both without complaint.
update recipes set allergens = '{GLUTEN_CEREALS}' where id = 'b0000000-0000-4000-8000-000000109010';
set constraints all immediate; set constraints all deferred;
select t.expect_value($$ select array_to_string(may_contain, ',') from recipes where id = 'b0000000-0000-4000-8000-000000109010' $$,
  'once it no longer contains them, the trace warning comes through from two levels down', 'PEANUTS');

update products set may_contain = '{}' where id = 'b0000000-0000-4000-8000-000000109001';
set constraints all immediate; set constraints all deferred;
select t.expect_value($$
  select coalesce(array_to_string(s.may_contain, ','), '') || '|' || coalesce(array_to_string(r.may_contain, ','), '')
    from sub_recipes s, recipes r
   where s.id = 'b0000000-0000-4000-8000-000000109020' and r.id = 'b0000000-0000-4000-8000-000000109010'$$,
  'and when the supplier clears it, it clears all the way up', '|');

rollback;
