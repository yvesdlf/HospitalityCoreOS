-- ---------------------------------------------------------------------------
-- SRF-002, CST-003: nesting loops are refused at save, depth is a setting (0157)
-- ---------------------------------------------------------------------------
-- Before 0157 only a preparation listing itself was refused; A uses B uses A
-- saved, and every cost through it was cut off at ten levels.
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

-- T-Jus <- T-Demi <- T-Sauce: three preparations, each using the one before.
insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000000960001', :'demo', 'T-Jus',   'Sauces', 'ACTUAL', 1, 'l'),
       ('b0000000-0000-4000-8000-000000960002', :'demo', 'T-Demi',  'Sauces', 'ACTUAL', 1, 'l'),
       ('b0000000-0000-4000-8000-000000960003', :'demo', 'T-Sauce', 'Sauces', 'ACTUAL', 1, 'l'),
       ('b0000000-0000-4000-8000-000000960004', :'demo', 'T-Glaze', 'Sauces', 'ACTUAL', 1, 'l');

select '── nesting: a chain that does not loop is fine ──────────────────';

select t.expect_rows($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, child_sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
  select org_id, 'b0000000-0000-4000-8000-000000960002', 1, 'b0000000-0000-4000-8000-000000960001', 1, 'l', 1, 'l'
    from sub_recipes where id = 'b0000000-0000-4000-8000-000000960002'$$,
  'T-Demi may use T-Jus', 1);
select t.expect_rows($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, child_sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
  select org_id, 'b0000000-0000-4000-8000-000000960003', 1, 'b0000000-0000-4000-8000-000000960002', 1, 'l', 1, 'l'
    from sub_recipes where id = 'b0000000-0000-4000-8000-000000960003'$$,
  'and T-Sauce may use T-Demi', 1);

select '── nesting: a loop is refused, by name ──────────────────────────';

select t.expect_refused($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, child_sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
  select org_id, 'b0000000-0000-4000-8000-000000960001', 1, 'b0000000-0000-4000-8000-000000960003', 1, 'l', 1, 'l'
    from sub_recipes where id = 'b0000000-0000-4000-8000-000000960001'$$,
  'T-Jus cannot use T-Sauce, which already uses it two levels down',
  '"T-Jus" cannot use "T-Sauce": that would make it part of itself \(T-Jus → T-Sauce → T-Demi → T-Jus\)');

select t.expect_refused($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, child_sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
  select org_id, 'b0000000-0000-4000-8000-000000960001', 1, 'b0000000-0000-4000-8000-000000960002', 1, 'l', 1, 'l'
    from sub_recipes where id = 'b0000000-0000-4000-8000-000000960001'$$,
  'nor T-Demi, one level down', 'part of itself');

select t.expect_refused($$
  update sub_recipe_lines set child_sub_recipe_id = 'b0000000-0000-4000-8000-000000960003'
   where sub_recipe_id = 'b0000000-0000-4000-8000-000000960002'$$,
  'and an edit cannot close the loop either', 'part of itself');

select t.expect_value($$
  select count(*)::text from sub_recipe_lines where sub_recipe_id = 'b0000000-0000-4000-8000-000000960001'$$,
  'T-Jus still has no lines afterwards', '0');

select '── nesting: the depth a venue allows is a setting ───────────────';

select t.expect_ok($$update organizations set max_preparation_depth = 3 where name = 'Demo Kitchen'$$,
  'a venue can allow three levels');
select t.expect_refused($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, child_sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
  select org_id, 'b0000000-0000-4000-8000-000000960004', 1, 'b0000000-0000-4000-8000-000000960003', 1, 'l', 1, 'l'
    from sub_recipes where id = 'b0000000-0000-4000-8000-000000960004'$$,
  'then a fourth level (T-Glaze over T-Sauce over T-Demi over T-Jus) is refused',
  'nests preparations 4 deep, and this venue allows 3');
select t.expect_ok($$update organizations set max_preparation_depth = 4 where name = 'Demo Kitchen'$$,
  'raising it to four');
select t.expect_rows($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, child_sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
  select org_id, 'b0000000-0000-4000-8000-000000960004', 1, 'b0000000-0000-4000-8000-000000960003', 1, 'l', 1, 'l'
    from sub_recipes where id = 'b0000000-0000-4000-8000-000000960004'$$,
  'lets it save', 1);
select t.expect_fail($$update organizations set max_preparation_depth = 11 where name = 'Demo Kitchen'$$,
  'and the setting cannot go past ten, the depth the 0111 views walk');
select t.expect_fail($$update organizations set max_preparation_depth = 0 where name = 'Demo Kitchen'$$,
  'nor below one');

select '── nesting: the direct case is still refused ────────────────────';

select t.expect_fail($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, child_sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit)
  select org_id, 'b0000000-0000-4000-8000-000000960002', 9, 'b0000000-0000-4000-8000-000000960002', 1, 'l', 1, 'l'
    from sub_recipes where id = 'b0000000-0000-4000-8000-000000960002'$$,
  'a preparation cannot list itself');

rollback;
