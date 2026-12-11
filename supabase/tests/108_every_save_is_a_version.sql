-- ---------------------------------------------------------------------------
-- AUD-002: every save of a product, recipe, sub-recipe or menu is a numbered,
-- immutable snapshot (0170)
-- ---------------------------------------------------------------------------
-- The version is taken when the save commits. A test cannot commit, so each
-- "save" below ends with SET CONSTRAINTS ALL IMMEDIATE, which runs the
-- deferred triggers there and then, as COMMIT would.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit)
values ('b0000000-0000-4000-8000-000000108001', :'demo', 'T-Rice-108', 'Store', 'g', 'ACTIVE', 'g', 'g'),
       ('b0000000-0000-4000-8000-000000108002', :'demo', 'T-Stock-108', 'Store', 'g', 'ACTIVE', 'g', 'g');

select '── versions: one per save, whatever the save touched ───────────';

-- A new dish: header and two lines, three statements, one save.
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit)
values ('b0000000-0000-4000-8000-000000108010', :'demo', 'T-Risotto-108', 'Mains', 'NEW', 4, 'portion');
insert into recipe_lines (recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000108010', 1, 'b0000000-0000-4000-8000-000000108001', 320, 'g', 320, 'g');
insert into recipe_lines (recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000108010', 2, 'b0000000-0000-4000-8000-000000108002', 1000, 'g', 1000, 'g');
set constraints all immediate; set constraints all deferred;

select t.expect_value($$
  select string_agg(version_no || ':' || jsonb_array_length(snapshot -> 'lines') || ':' || saved_by_email, ', ')
    from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000108010'$$,
  'a new dish is version 1, with both its lines, saved by who saved it',
  '1:2:chef@test.local');

-- An edit: the name and one line's quantity.
update recipes set name = 'T-Mushroom risotto-108' where id = 'b0000000-0000-4000-8000-000000108010';
update recipe_lines set nett_qty = 360, gross_qty = 360
 where recipe_id = 'b0000000-0000-4000-8000-000000108010' and line_number = 1;
set constraints all immediate; set constraints all deferred;

select t.expect_value($$
  select string_agg(version_no || ' ' || (snapshot ->> 'name') || ' '
                    || (snapshot -> 'lines' -> 0 ->> 'nett_qty')::numeric::text, ', ' order by version_no)
    from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000108010'$$,
  'an edit to header and lines together is one new version, and version 1 still says what it said',
  '1 T-Risotto-108 320, 2 T-Mushroom risotto-108 360');

-- A save that changes nothing anybody reads.
update recipes set version = version + 1 where id = 'b0000000-0000-4000-8000-000000108010';
set constraints all immediate; set constraints all deferred;
select t.expect_value($$
  select max(version_no)::text from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000108010'$$,
  'a save that changes nothing a person reads is not a version', '2');

-- A line removed.
delete from recipe_lines where recipe_id = 'b0000000-0000-4000-8000-000000108010' and line_number = 2;
set constraints all immediate; set constraints all deferred;
select t.expect_value($$
  select version_no || ':' || jsonb_array_length(snapshot -> 'lines') from entity_versions
   where entity_id = 'b0000000-0000-4000-8000-000000108010' order by version_no desc limit 1$$,
  'removing a line is a version too', '3:1');

select '── versions: cannot be changed, and outlive the dish ────────────';

select t.expect_refused($$
  update entity_versions set snapshot = '{}'::jsonb where entity_id = 'b0000000-0000-4000-8000-000000108010'$$,
  'not even the table owner can edit a version', 'cannot be changed');
select t.expect_refused($$
  delete from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000108010'$$,
  'nor delete one', 'cannot be changed');

delete from recipe_lines where recipe_id = 'b0000000-0000-4000-8000-000000108010';
delete from recipes where id = 'b0000000-0000-4000-8000-000000108010';
set constraints all immediate; set constraints all deferred;
select t.expect_value($$
  select string_agg(version_no::text, ',' order by version_no) from entity_versions
   where entity_id = 'b0000000-0000-4000-8000-000000108010'$$,
  'deleting the dish keeps every version of it', '1,2,3');

select '── versions: sub-recipes, products and menus ────────────────────';

insert into sub_recipes (id, org_id, name, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000000108020', :'demo', 'T-Brown stock-108', 5, 'l');
insert into sub_recipe_lines (sub_recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000108020', 1, 'b0000000-0000-4000-8000-000000108002', 2000, 'g', 2000, 'g');
update products set name = 'T-Arborio-108' where id = 'b0000000-0000-4000-8000-000000108001';
insert into menus (id, org_id, code, name, active_from)
values ('b0000000-0000-4000-8000-000000108030', :'demo', 'T-M108', 'T-Lunch-108', current_date);
set constraints all immediate; set constraints all deferred;

select t.expect_value($$
  select string_agg(entity_type || ' ' || version_no, ', ' order by entity_type collate "C", version_no)
    from entity_versions where entity_id in ('b0000000-0000-4000-8000-000000108020',
      'b0000000-0000-4000-8000-000000108001', 'b0000000-0000-4000-8000-000000108030')$$,
  'a renamed product gets its next version; a new sub-recipe and a new menu their first',
  'menus 1, products 1, products 2, sub_recipes 1');

select '── versions: read like the thing itself ─────────────────────────';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$
  select count(*)::text from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000108030'$$,
  'the owner reads the menu''s versions', '1');
select t.expect_fail($$
  insert into entity_versions (org_id, entity_type, entity_id, version_no, snapshot)
  values ((select id from organizations where name = 'Demo Kitchen'), 'recipes', gen_random_uuid(), 1, '{}')$$,
  'and cannot write one by hand');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$
  select count(*)::text from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000108030'$$,
  'somebody without Menu does not', '0');

reset role;
rollback;
