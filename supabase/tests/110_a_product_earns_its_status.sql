-- ---------------------------------------------------------------------------
-- PRD-004: a product's status moves by rule; a dish cannot go live on an
-- unchecked product; discontinuing one tells the kitchen (0172)
-- ---------------------------------------------------------------------------
-- Fixtures, all in Demo Kitchen:
--   T-unchecked   a PENDING product, as the workbook import creates them
--   T-staple      an ACTIVE product, used by T-dish and T-prep
--   T-dish        a NEW recipe using T-unchecked, priced, with a method
--   T-live        a dish already ACTUAL, using T-staple
--   T-prep        a NEW preparation using T-staple
-- The owner acts throughout: every refusal below is the rule, not a missing
-- permission.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

select t.fixture(format($$
  insert into products (id, org_id, category, name, pack_unit, units_per_pack, status) values
    ('d1000000-0000-4000-8000-000000000001', %1$L, 'Produce', 'T-unchecked', 'kg', 1, 'PENDING'),
    ('d1000000-0000-4000-8000-000000000002', %1$L, 'Produce', 'T-staple',    'kg', 1, 'ACTIVE');
  insert into recipes (id, org_id, name, status, menu_price, method) values
    ('d1000000-0000-4000-8000-000000000011', %1$L, 'T-dish', 'NEW', 42, '{"Cook it."}'),
    ('d1000000-0000-4000-8000-000000000012', %1$L, 'T-live', 'NEW', 42, '{"Cook it."}');
  insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit) values
    (%1$L, 'd1000000-0000-4000-8000-000000000011', 1, 'd1000000-0000-4000-8000-000000000001', 1, 'kg'),
    (%1$L, 'd1000000-0000-4000-8000-000000000012', 1, 'd1000000-0000-4000-8000-000000000002', 1, 'kg');
  insert into sub_recipes (id, org_id, name, status) values
    ('d1000000-0000-4000-8000-000000000021', %1$L, 'T-prep', 'NEW'),
    ('d1000000-0000-4000-8000-000000000022', %1$L, 'T-prep-unchecked', 'NEW');
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, product_id, nett_qty, nett_unit) values
    (%1$L, 'd1000000-0000-4000-8000-000000000021', 1, 'd1000000-0000-4000-8000-000000000002', 1, 'kg'),
    (%1$L, 'd1000000-0000-4000-8000-000000000022', 1, 'd1000000-0000-4000-8000-000000000001', 1, 'kg');
  -- T-live goes live the way 0160 allows, before the rules under test matter.
  update recipes set status = 'PENDING' where id = 'd1000000-0000-4000-8000-000000000012';
  -- chef@ is the kitchen's approver for this file, as in 99.
  insert into department_approvers (org_id, department_id, approver_email, deputy_email)
  select %1$L, d.id, 'chef@test.local', null from departments d
   where d.org_id = %1$L and d.code = 'KITCHEN'
  on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;
$$, :'demo'));

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$select set_recipe_status('d1000000-0000-4000-8000-000000000012', 'ACTUAL')$$,
  'setup: T-live, built on a checked product, goes live');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── status moves only along its paths ──────────────────────────────';

select t.expect_refused($$update products set status = 'INACTIVE' where id = 'd1000000-0000-4000-8000-000000000001'$$,
  'an unchecked product cannot be parked as INACTIVE without being checked', 'cannot go from PENDING to INACTIVE');
select t.expect_refused($$update products set status = 'PENDING' where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'a checked product cannot become unchecked', 'cannot go from ACTIVE to PENDING');
select t.expect_value($$select status::text from products where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'and it is still ACTIVE', 'ACTIVE');
select t.expect_rows($$update products set status = 'INACTIVE' where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'ACTIVE to INACTIVE is allowed', 1);
select t.expect_rows($$update products set status = 'ACTIVE' where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'and back', 1);
select t.expect_rows($$update products set name = 'T-staple' where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'an edit that leaves status alone is not a move', 1);

select '── nothing goes live on an unchecked product ──────────────────────';

select t.expect_ok($$select set_recipe_status('d1000000-0000-4000-8000-000000000011', 'PENDING')$$,
  'a dish on an unchecked product can still be sent for tasting');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select set_recipe_status('d1000000-0000-4000-8000-000000000011', 'ACTUAL')$$,
  'but the executive chef cannot approve it onto the menu', 'not yet checked: T-unchecked');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select status::text from recipes where id = 'd1000000-0000-4000-8000-000000000011'$$,
  'and it is still waiting', 'PENDING');
select t.expect_refused($$update sub_recipes set status = 'ACTUAL' where id = 'd1000000-0000-4000-8000-000000000022'$$,
  'nor can a preparation built on it', 'not yet checked: T-unchecked');
select t.expect_rows($$update sub_recipes set status = 'ACTUAL' where id = 'd1000000-0000-4000-8000-000000000021'$$,
  'a preparation on checked products can', 1);
select t.expect_refused($$
  insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, product_id, nett_qty, nett_unit)
  select org_id, id, 2, 'd1000000-0000-4000-8000-000000000001', 1, 'kg' from sub_recipes
   where id = 'd1000000-0000-4000-8000-000000000021'$$,
  'and once live it cannot take the unchecked product either', 'cannot take T-unchecked');
select t.expect_refused($$
  insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit)
  select org_id, id, 2, 'd1000000-0000-4000-8000-000000000001', 1, 'kg' from recipes
   where id = 'd1000000-0000-4000-8000-000000000012'$$,
  'an unchecked product cannot be added to a dish already live', 'cannot take T-unchecked');
select t.expect_rows($$
  update recipe_lines set nett_qty = 2 where recipe_id = 'd1000000-0000-4000-8000-000000000012'$$,
  'a live dish''s existing line can still change quantity', 1);
select t.expect_rows($$update products set status = 'ACTIVE' where id = 'd1000000-0000-4000-8000-000000000001'$$,
  'the product is checked', 1);
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$select set_recipe_status('d1000000-0000-4000-8000-000000000011', 'ACTUAL')$$,
  'and now the dish goes live');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── discontinuing tells the kitchen ───────────────────────────────';

select t.expect_rows($$update products set status = 'DISCONTINUED' where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'a supplier stops T-staple', 1);
select t.expect_value($$
  select string_agg(subject || ' | ' || body || ' | ' || audience_role, ' // ')
    from notifications where kind = 'PRODUCT_DISCONTINUED' and entity_id = 'd1000000-0000-4000-8000-000000000002'$$,
  'one notice to the kitchen, naming the dish and the preparation that use it',
  'T-staple is discontinued — used in 2 dishes and preparations | Still using it: T-live, T-prep. They keep costing at its last price until it is replaced. | CHEF');
select t.expect_rows($$
  update recipe_lines set nett_qty = 3 where recipe_id = 'd1000000-0000-4000-8000-000000000012'$$,
  'the live dish built on it can still be saved', 1);
select t.expect_value($$select status::text from recipes where id = 'd1000000-0000-4000-8000-000000000012'$$,
  'and is still on the menu', 'ACTUAL');
select t.expect_rows($$update products set status = 'ACTIVE' where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'the supplier brings it back', 1);
select t.expect_rows($$update products set status = 'DISCONTINUED' where id = 'd1000000-0000-4000-8000-000000000002'$$,
  'and stops it again', 1);
select t.expect_value($$
  select count(*)::text from notifications where kind = 'PRODUCT_DISCONTINUED' and entity_id = 'd1000000-0000-4000-8000-000000000002'$$,
  'each discontinuation is its own notice', '2');
select t.expect_value($$
  -- One transaction gives every row the same changed_at, so the moves are
  -- compared as a set rather than in order.
  select string_agg(coalesce(old_value, '-') || '>' || new_value, ' ' order by coalesce(old_value, '-') || '>' || new_value)
    from field_changes where table_name = 'products' and field_name = 'status'
     and record_id = 'd1000000-0000-4000-8000-000000000002'$$,
  'the status history is in the field audit, with every move',
  'ACTIVE>DISCONTINUED ACTIVE>DISCONTINUED ACTIVE>INACTIVE DISCONTINUED>ACTIVE INACTIVE>ACTIVE');

rollback;
