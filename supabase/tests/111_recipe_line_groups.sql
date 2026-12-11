-- ---------------------------------------------------------------------------
-- RCP-002: a recipe or preparation line can carry a tidy group label, and
-- the label is part of the saved version (0173)
-- ---------------------------------------------------------------------------
-- Fixtures, all in Demo Kitchen: T-grouped (a NEW dish) and T-grouped-prep
-- (a NEW preparation), one line each on one ACTIVE product. The owner acts.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

select t.fixture(format($$
  insert into products (id, org_id, category, name, pack_unit, units_per_pack, status) values
    ('d1110000-0000-4000-8000-000000000001', %1$L, 'Produce', 'T-group-item', 'kg', 1, 'ACTIVE');
  insert into recipes (id, org_id, name, status) values
    ('d1110000-0000-4000-8000-000000000011', %1$L, 'T-grouped', 'NEW');
  update recipes set menu_price = 10 where id = 'd1110000-0000-4000-8000-000000000011';
  insert into recipe_lines (id, org_id, recipe_id, line_number, product_id, nett_qty, nett_unit) values
    ('d1110000-0000-4000-8000-000000000012', %1$L, 'd1110000-0000-4000-8000-000000000011', 1,
     'd1110000-0000-4000-8000-000000000001', 1, 'kg');
  insert into sub_recipes (id, org_id, name, status) values
    ('d1110000-0000-4000-8000-000000000021', %1$L, 'T-grouped-prep', 'NEW');
  insert into sub_recipe_lines (id, org_id, sub_recipe_id, line_number, product_id, nett_qty, nett_unit) values
    ('d1110000-0000-4000-8000-000000000022', %1$L, 'd1110000-0000-4000-8000-000000000021', 1,
     'd1110000-0000-4000-8000-000000000001', 1, 'kg');
$$, :'demo'));

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── a label is tidy or absent ───────────────────────────────────────';

select t.expect_rows($$update recipe_lines set group_label = 'Sauce' where id = 'd1110000-0000-4000-8000-000000000012'$$,
  'a dish line takes a label', 1);
select t.expect_value($$select group_label from recipe_lines where id = 'd1110000-0000-4000-8000-000000000012'$$,
  'and keeps it as typed', 'Sauce');
select t.expect_refused($$update recipe_lines set group_label = 'Sauce ' where id = 'd1110000-0000-4000-8000-000000000012'$$,
  'a label with a trailing space is refused, not a second "Sauce" group', 'recipe_lines_group_label_tidy');
select t.expect_refused($$update recipe_lines set group_label = '   ' where id = 'd1110000-0000-4000-8000-000000000012'$$,
  'a blank label is refused: no group is null', 'recipe_lines_group_label_tidy');
select t.expect_refused($$update recipe_lines set group_label = repeat('x', 41) where id = 'd1110000-0000-4000-8000-000000000012'$$,
  'a label longer than a heading is refused', 'recipe_lines_group_label_tidy');
select t.expect_value($$select group_label from recipe_lines where id = 'd1110000-0000-4000-8000-000000000012'$$,
  'and the label is still Sauce after the refusals', 'Sauce');

select t.expect_rows($$update sub_recipe_lines set group_label = 'Base' where id = 'd1110000-0000-4000-8000-000000000022'$$,
  'a preparation line takes a label', 1);
select t.expect_refused($$update sub_recipe_lines set group_label = ' Base' where id = 'd1110000-0000-4000-8000-000000000022'$$,
  'a preparation label with a leading space is refused', 'sub_recipe_lines_group_label_tidy');
select t.expect_refused($$update sub_recipe_lines set group_label = '' where id = 'd1110000-0000-4000-8000-000000000022'$$,
  'an empty preparation label is refused', 'sub_recipe_lines_group_label_tidy');
select t.expect_rows($$update sub_recipe_lines set group_label = null where id = 'd1110000-0000-4000-8000-000000000022'$$,
  'a label can be taken off again', 1);

select '── the label is part of the saved version ─────────────────────────';

select t.expect_ok($$set constraints all immediate$$, 'the save is taken as a version');
select t.expect_value($$select snapshot -> 'lines' -> 0 ->> 'group_label' from entity_versions
   where entity_type = 'recipes' and entity_id = 'd1110000-0000-4000-8000-000000000011'
   order by version_no desc limit 1$$,
  'the dish version records the line under Sauce', 'Sauce');

select '── a save through the cascade keeps the label ─────────────────────';

-- apply_cascade deletes a card's lines and inserts them again from the JSON
-- the screen sends. A column it does not name is lost on every save.
select t.expect_ok($$select apply_cascade('[]'::jsonb, jsonb_build_array(
    (select to_jsonb(r) from recipes r where r.id = 'd1110000-0000-4000-8000-000000000011')
    || jsonb_build_object('lines', jsonb_build_array(jsonb_build_object(
         'line_number', 1, 'product_id', 'd1110000-0000-4000-8000-000000000001',
         'nett_qty', 2, 'nett_unit', 'kg', 'ref_percent', 0, 'gross_qty', 2, 'gross_unit', 'kg',
         'cost_per_unit', 1, 'line_cost', 2, 'group_label', 'Garnish')))))$$,
  'a dish is saved through the cascade with a labelled line');
select t.expect_value($$select group_label from recipe_lines where recipe_id = 'd1110000-0000-4000-8000-000000000011'$$,
  'and the line it wrote is still under Garnish', 'Garnish');
select t.expect_value($$select nett_qty::text from recipe_lines where recipe_id = 'd1110000-0000-4000-8000-000000000011'$$,
  'and it is the new line, not the old one left behind', '2');

rollback;
