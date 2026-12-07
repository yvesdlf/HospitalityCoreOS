-- ---------------------------------------------------------------------------
-- PRD-002: conversions chain, in SQL as in the engine, and the
-- missing-conversions report lists only lines nothing connects (0162)
-- ---------------------------------------------------------------------------
-- T-Mint is priced per gram. On record: 1 box = 5 bunch, 1 bunch = 80 g, and
-- a mistyped 1 kg = 100 g. Lines ask for it by the box, the bunch-in-kg
-- (by weight), and the crate, which nothing defines.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit) values
  ('c0000000-0000-4000-8000-0000000000f1', :'demo', 'T-Mint', 'Produce', 'bunch', 'ACTIVE', 'g', 'g');
-- What it costs lives apart from what it is (0166).
insert into product_costs (product_id, gross_price_per_unit) values
  ('c0000000-0000-4000-8000-0000000000f1', 0.05);
insert into product_unit_conversions (org_id, product_id, from_unit, to_unit, factor) values
  (:'demo', 'c0000000-0000-4000-8000-0000000000f1', 'box', 'bunch', 5),
  (:'demo', 'c0000000-0000-4000-8000-0000000000f1', 'bunch', 'g', 80),
  (:'demo', 'c0000000-0000-4000-8000-0000000000f1', 'kg', 'g', 100);
insert into recipes (id, org_id, name, status) values
  ('c0000000-0000-4000-8000-0000000000f2', :'demo', 'T-Mojito base', 'NEW');
insert into recipe_lines (id, org_id, recipe_id, line_number, product_id, nett_qty, nett_unit) values
  ('c0000000-0000-4000-8000-0000000000f3', :'demo', 'c0000000-0000-4000-8000-0000000000f2', 1, 'c0000000-0000-4000-8000-0000000000f1', 1, 'Box'),
  ('c0000000-0000-4000-8000-0000000000f4', :'demo', 'c0000000-0000-4000-8000-0000000000f2', 2, 'c0000000-0000-4000-8000-0000000000f1', 0.2, 'KG'),
  ('c0000000-0000-4000-8000-0000000000f5', :'demo', 'c0000000-0000-4000-8000-0000000000f2', 3, 'c0000000-0000-4000-8000-0000000000f1', 1, 'crate');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── chains ───────────────────────────────────────────────────────';

select t.expect_value($$select unit_factor('c0000000-0000-4000-8000-0000000000f1', 'box', 'g')::numeric(12,4)::text$$,
  'a box is five bunches of eighty grams', '400.0000');
select t.expect_value($$select unit_factor('c0000000-0000-4000-8000-0000000000f1', 'bunch', 'KG')::numeric(12,4)::text$$,
  'a bunch is 0.08 kg, through physics after the product''s own row', '0.0800');
select t.expect_value($$select unit_factor('c0000000-0000-4000-8000-0000000000f1', 'g', 'box')::numeric(12,6)::text$$,
  'and back the other way', '0.002500');
select t.expect_value($$select unit_factor('c0000000-0000-4000-8000-0000000000f1', 'Kilo', 'g')::numeric(12,4)::text$$,
  'a mistyped "1 kg = 100 g" does not redefine the kilogram', '1000.0000');
select t.expect_value($$select coalesce(unit_factor('c0000000-0000-4000-8000-0000000000f1', 'crate', 'g')::text, 'none')$$,
  'a crate nobody has defined has no factor', 'none');

select '── the report lists only what cannot be costed ─────────────────';

select t.expect_value($$
  select string_agg(line_unit, ',' order by line_number) from recipe_lines_needing_conversion
   where recipe_id = 'c0000000-0000-4000-8000-0000000000f2'$$,
  'only the crate line needs a conversion; the box line chains', 'crate');

rollback;
