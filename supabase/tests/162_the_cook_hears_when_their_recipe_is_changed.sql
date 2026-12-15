-- ---------------------------------------------------------------------------
-- AUD-006: the author of a recipe is told when somebody else edits it (0237)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit) values
  ('b0000000-0000-4000-8000-000001620010', :'demo', 'T162-Limes', 'Produce', 'kg', 'ACTIVE', 'kg', 'kg');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select set_section_access('a0000000-0000-0000-0000-000000000004', 'RECIPES', 'WRITE', null::uuid, 'T162 the cook writes recipes');

-- staff@ writes the recipe, so staff@ is its author.
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
insert into recipes (id, org_id, name, status) values ('c0000000-0000-4000-8000-000000162001', :'demo', 'T162 Ceviche', 'NEW');

create temp view mine as
  select subject, read_at from notifications
   where kind = 'RECIPE_EDITED' and entity_id = 'c0000000-0000-4000-8000-000000162001';
grant select on mine to authenticated;

select '── the author editing their own recipe hears nothing ─────────────';
update recipes set name = 'T162 Ceviche, lime' where id = 'c0000000-0000-4000-8000-000000162001';
select t.expect_value($$select count(*)::text from mine$$, 'no notice for your own edit', '0');

select '── somebody else edits it ────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
update recipes set method = '{"Cure for 10 minutes."}' where id = 'c0000000-0000-4000-8000-000000162001';
update recipes set menu_price = 18 where id = 'c0000000-0000-4000-8000-000000162001';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*) || ': ' || min(subject) from mine$$,
  'the author is told, once for two edits, and by whom',
  '1: chef@test.local changed your recipe T162 Ceviche, lime');
select t.expect_value($$select body from notifications where kind = 'RECIPE_EDITED' and entity_id = 'c0000000-0000-4000-8000-000000162001'$$,
  'and what changed', 'chef@test.local changed method of T162 Ceviche, lime. The recipe''s history shows each change.');

select '── read, then edited again ───────────────────────────────────────';
select t.expect_rows($$update notifications set read_at = now(), read_by = auth.uid()
                        where kind = 'RECIPE_EDITED' and entity_id = 'c0000000-0000-4000-8000-000000162001'$$,
  'the author reads it', 1);
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit)
values (:'demo', 'c0000000-0000-4000-8000-000000162001', 1, 'b0000000-0000-4000-8000-000001620010', 1, 'kg');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*) filter (where read_at is null)::text from mine$$,
  'a change to the ingredients is a new notice once the last was read', '1');

select '── what is not an edit ───────────────────────────────────────────';
update notifications set read_at = now() where kind = 'RECIPE_EDITED' and entity_id = 'c0000000-0000-4000-8000-000000162001';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
update recipes set status = 'PENDING' where id = 'c0000000-0000-4000-8000-000000162001';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*) filter (where read_at is null)::text from mine$$,
  'sending it for approval is not editing it', '0');

select '── nobody else reads it ──────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select count(*)::text from mine$$,
  'the notice is the author''s alone, even for a chef with every section', '0');

rollback;
