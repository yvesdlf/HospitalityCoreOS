-- ---------------------------------------------------------------------------
-- CST-004: what 0174 made faster still gives the same answers
-- ---------------------------------------------------------------------------
-- 0174 refreshes a card's "may contain" once per card per statement instead
-- of once per line. These are the cases that would show a stale list if that
-- shortcut skipped a refresh it needed:
--   - several lines saved together: the list has every line's warning
--   - a preparation whose own list is set in the same commit: the dish above
--     it still hears about it
--   - a line added in a later statement of the same transaction
-- 0174 also turned auth_section_level into plpgsql; the access checks across
-- the suite are what prove that, and two direct ones are here.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into products (id, org_id, name, category, pack_unit, status, may_contain) values
  ('b0000000-0000-4000-8000-000000112001', :'demo', 'T-112-a', 'Dry', 'kg', 'ACTIVE', '{MILK}'),
  ('b0000000-0000-4000-8000-000000112002', :'demo', 'T-112-b', 'Dry', 'kg', 'ACTIVE', '{PEANUTS}'),
  ('b0000000-0000-4000-8000-000000112003', :'demo', 'T-112-c', 'Dry', 'kg', 'ACTIVE', '{SESAME}'),
  ('b0000000-0000-4000-8000-000000112004', :'demo', 'T-112-d', 'Dry', 'kg', 'ACTIVE', '{MUSTARD}');
insert into sub_recipes (id, org_id, name, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000000112020', :'demo', 'T-112-prep', 1, 'kg');
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit)
values ('b0000000-0000-4000-8000-000000112010', :'demo', 'T-112-dish', 'Main', 'NEW', 1, 'portion');
-- Three lines in one statement, one of them the preparation written above.
insert into recipe_lines (recipe_id, line_number, product_id, sub_recipe_id, nett_qty, nett_unit, gross_qty, gross_unit) values
  ('b0000000-0000-4000-8000-000000112010', 1, 'b0000000-0000-4000-8000-000000112001', null, 1, 'kg', 1, 'kg'),
  ('b0000000-0000-4000-8000-000000112010', 2, 'b0000000-0000-4000-8000-000000112002', null, 1, 'kg', 1, 'kg'),
  ('b0000000-0000-4000-8000-000000112010', 3, null, 'b0000000-0000-4000-8000-000000112020', 1, 'kg', 1, 'kg');
-- The preparation's line goes in last, so at commit the dish's lines are
-- refreshed first, from a preparation that does not yet say SESAME. The dish
-- must still end with it: the preparation's change is carried upward, and the
-- dish's own row is refreshed again when its list moves. (Disabling the
-- upward path alone leaves this green, because the second path covers it.)
insert into sub_recipe_lines (sub_recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000112020', 1, 'b0000000-0000-4000-8000-000000112003', 1, 'kg', 1, 'kg');
set constraints all immediate; set constraints all deferred;

select '── one refresh per card still sees every line ─────────────────────';

select t.expect_value($$select array_to_string(may_contain, ',') from sub_recipes where id = 'b0000000-0000-4000-8000-000000112020'$$,
  'the preparation may contain what its product may contain', 'SESAME');
select t.expect_value($$select array_to_string(may_contain, ',') from recipes where id = 'b0000000-0000-4000-8000-000000112010'$$,
  'the dish has every line''s warning, including the preparation''s set in the same commit', 'MILK,PEANUTS,SESAME');

-- A later statement in the same transaction is a new refresh.
insert into recipe_lines (recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000112010', 4, 'b0000000-0000-4000-8000-000000112004', 1, 'kg', 1, 'kg');
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(may_contain, ',') from recipes where id = 'b0000000-0000-4000-8000-000000112010'$$,
  'a line added by a later statement is heard', 'MILK,MUSTARD,PEANUTS,SESAME');

delete from recipe_lines where recipe_id = 'b0000000-0000-4000-8000-000000112010' and line_number = 1;
set constraints all immediate; set constraints all deferred;
select t.expect_value($$select array_to_string(may_contain, ',') from recipes where id = 'b0000000-0000-4000-8000-000000112010'$$,
  'and a line taken off takes its warning with it', 'MUSTARD,PEANUTS,SESAME');

select '── the access rule is the same rule ───────────────────────────────';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select auth_section_level('recipes', '$$ || :'demo' || $$'::uuid, null)::text$$,
  'an owner of the venue writes', 'WRITE');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select auth_section_level('recipes', '$$ || :'demo' || $$'::uuid, null)::text$$,
  'somebody with no grant has none', 'NONE');

rollback;
