-- ---------------------------------------------------------------------------
-- AI-001: a workbook import is remembered and can be undone (0182)
-- ---------------------------------------------------------------------------
-- An import of six records, as chef@ (every section WRITE):
--   T-Butter-119   product, used only by the import's own preparation and dish
--   T-Shared-119   product, also used by a dish that was already there
--   T-Stocked-119  product, counted into stock since
--   T-Sauce-119    preparation using T-Butter-119
--   T-Plate-119    dish using T-Sauce-119 and T-Butter-119
--   T-Edited-119   dish somebody has renamed since
-- Undo removes the first, fourth and fifth and keeps the rest, saying why.
-- staff@ is a CHEF of the venue with no section access (fixtures).
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-119', true);

insert into products (id, org_id, name, category, pack_unit, status, stock_unit) values
  ('b0000000-0000-4000-8000-000000119001', :'demo', 'T-Butter-119',  'Dairy', 'kg', 'PENDING', 'g'),
  ('b0000000-0000-4000-8000-000000119002', :'demo', 'T-Shared-119',  'Dairy', 'kg', 'PENDING', 'g'),
  ('b0000000-0000-4000-8000-000000119003', :'demo', 'T-Stocked-119', 'Dry',   'kg', 'PENDING', 'g'),
  ('b0000000-0000-4000-8000-000000119004', :'demo', 'T-Lone-119',    'Dry',   'kg', 'PENDING', 'g');
insert into sub_recipes (id, org_id, name) values
  ('b0000000-0000-4000-8000-000000119010', :'demo', 'T-Sauce-119');
insert into sub_recipe_lines (sub_recipe_id, line_number, product_id, nett_qty, nett_unit, org_id) values
  ('b0000000-0000-4000-8000-000000119010', 1, 'b0000000-0000-4000-8000-000000119001', 50, 'g', :'demo');
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit) values
  ('b0000000-0000-4000-8000-000000119020', :'demo', 'T-Plate-119',  'Mains', 'NEW', 1, 'portion'),
  ('b0000000-0000-4000-8000-000000119021', :'demo', 'T-Edited-119', 'Mains', 'NEW', 1, 'portion'),
  ('b0000000-0000-4000-8000-000000119029', :'demo', 'T-Before-119', 'Mains', 'NEW', 1, 'portion');
insert into recipe_lines (recipe_id, line_number, product_id, sub_recipe_id, nett_qty, nett_unit, org_id) values
  ('b0000000-0000-4000-8000-000000119020', 1, null, 'b0000000-0000-4000-8000-000000119010', 1, 'portion', :'demo'),
  ('b0000000-0000-4000-8000-000000119020', 2, 'b0000000-0000-4000-8000-000000119001', null, 10, 'g', :'demo'),
  ('b0000000-0000-4000-8000-000000119029', 1, 'b0000000-0000-4000-8000-000000119002', null, 10, 'g', :'demo');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── the import is recorded by the database ─────────────────────────';

insert into import_batches (id, org_id, source_name, created_by_email, created_at)
values ('b0000000-0000-4000-8000-000000119100', :'demo', 'T-119.xlsx', 'someone@else', now() - interval '9 days');
select t.expect_value($$select created_by_email || ' ' || (created_at > now() - interval '1 minute')::text
                          from import_batches where id = 'b0000000-0000-4000-8000-000000119100'$$,
  'who imported and when are stamped, whatever was sent', 'chef@test.local true');

select t.expect_refused($$insert into import_batch_items (batch_id, org_id, record_kind, record_id)
   values ('b0000000-0000-4000-8000-000000119100', gen_random_uuid(), 'PRODUCT', 'b0000000-0000-4000-8000-000000119001')$$,
  'the caller names the import and the record, nothing else', 'permission denied');
select t.expect_refused($$insert into import_item_fingerprints values
   ('b0000000-0000-4000-8000-000000119100', 'PRODUCT', 'b0000000-0000-4000-8000-000000119001', 'forged')$$,
  'nobody supplies a fingerprint; the database takes it', 'permission denied');
insert into import_batch_items (batch_id, record_kind, record_id)
select 'b0000000-0000-4000-8000-000000119100', k, id::uuid from (values
  ('PRODUCT',    'b0000000-0000-4000-8000-000000119001'),
  ('PRODUCT',    'b0000000-0000-4000-8000-000000119002'),
  ('PRODUCT',    'b0000000-0000-4000-8000-000000119003'),
  ('SUB_RECIPE', 'b0000000-0000-4000-8000-000000119010'),
  ('RECIPE',     'b0000000-0000-4000-8000-000000119020'),
  ('RECIPE',     'b0000000-0000-4000-8000-000000119021')) as x(k, id);
select t.expect_refused($$select fingerprint from import_item_fingerprints limit 1$$,
  'nor reads one: a hash of a row with a price in it tests guesses at the price', 'permission denied');
select t.expect_refused($$select import_fingerprint('PRODUCT', 'b0000000-0000-4000-8000-000000119001')$$,
  'nor computes one', 'permission denied');
select t.expect_refused($$insert into import_batch_items (batch_id, record_kind, record_id)
   values ('b0000000-0000-4000-8000-000000119100', 'RECIPE', gen_random_uuid())$$,
  'an item must name a record of this venue', 'No recipe with that id');
select t.expect_refused($$delete from import_batch_items where batch_id = 'b0000000-0000-4000-8000-000000119100'$$,
  'items are not deleted', 'permission denied');
select t.expect_refused($$update import_batches set source_name = 'other.xlsx' where id = 'b0000000-0000-4000-8000-000000119100'$$,
  'nor is the import edited', 'the only change it takes is being undone');

-- What happened after the import.
update recipes set name = 'T-Edited-119 (renamed)' where id = 'b0000000-0000-4000-8000-000000119021';
reset role;
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, reason)
values (:'demo', 'b0000000-0000-4000-8000-000000119003', 'COUNT', 100, 'g', 1, 'T-119');

select '── staff without section access cannot spend the undo ────────────';

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
set local role authenticated;
select t.expect_refused($$select undo_import('b0000000-0000-4000-8000-000000119100')$$,
  'an undo in which every delete is refused fails', 'has not been undone');
select t.expect_value($$select coalesce(undone_at::text, 'open') from import_batches where id = 'b0000000-0000-4000-8000-000000119100'$$,
  'and leaves the import open', 'open');

select '── undo removes what is as the import left it ────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select (undo_import('b0000000-0000-4000-8000-000000119100') ->> 'removed')$$,
  'undo removes three', '3');
select t.expect_value($$select string_agg(name, ', ' order by name) from (
    select name from products where id::text like 'b0000000-0000-4000-8000-00000011900%'
    union all select name from sub_recipes where id = 'b0000000-0000-4000-8000-000000119010'
    union all select name from recipes where id::text like 'b0000000-0000-4000-8000-00000011902%') x$$,
  'the untouched dish, its preparation and the product only they used are gone; the rest stay',
  'T-Before-119, T-Edited-119 (renamed), T-Lone-119, T-Shared-119, T-Stocked-119');
select t.expect_value($$select string_agg(k->>'name' || ': ' || split_part(k->>'reason', ' (', 1), '; ' order by k->>'name')
                          from import_batches, jsonb_array_elements(undo_report->'kept') k
                         where id = 'b0000000-0000-4000-8000-000000119100'$$,
  'and the report says why each was kept',
  'T-Edited-119: changed since the import; T-Shared-119: T-Shared-119 has a history; T-Stocked-119: T-Stocked-119 has a history');
select t.expect_value($$select undone_by_email from import_batches where id = 'b0000000-0000-4000-8000-000000119100'$$,
  'who undid it is recorded', 'chef@test.local');
select t.expect_refused($$select undo_import('b0000000-0000-4000-8000-000000119100')$$,
  'an import is undone once', 'was undone on');
select t.expect_refused($$insert into import_batch_items (batch_id, record_kind, record_id)
   values ('b0000000-0000-4000-8000-000000119100', 'PRODUCT', 'b0000000-0000-4000-8000-000000119004')$$,
  'nothing is added to an undone import', 'nothing more can be added');

select '── another venue sees none of it ─────────────────────────────────';

select t.act_as_nobody();
select t.expect_value($$select count(*)::text from import_batches where id = 'b0000000-0000-4000-8000-000000119100'$$,
  'somebody with no venue reads no import', '0');

rollback;
