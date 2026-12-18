-- ---------------------------------------------------------------------------
-- INV-003: waste names a reason from the list and is valued at today's price (0213)
-- ---------------------------------------------------------------------------

begin;

select t.fixture($$
  insert into products (org_id, category, name, pack_unit, units_per_pack, total_qty, total_unit)
  select id, 'Dry Goods', 'T144-unpriced', 'bag', 1, 1, 'g' from organizations where name = 'Demo Kitchen' $$);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_refused($$insert into stock_movements (product_id, kind, quantity, unit, unit_cost)
                          select id, 'WASTE', -1, 'g', 10 from products where name = 'T-flour'$$,
  'waste with no reason is refused', 'waste needs a reason');
select t.expect_refused($$insert into stock_movements (product_id, kind, quantity, unit, unit_cost, reason)
                          select id, 'WASTE', -1, 'g', 10, 'because' from products where name = 'T-flour'$$,
  'a reason that is not on the list is refused', 'waste needs a reason');

select t.expect_rows($$insert into stock_movements (product_id, kind, quantity, unit, unit_cost, reason, note)
                       select id, 'WASTE', -2, 'g', 0.01, 'Spoiled', 'T144 a' from products where name = 'T-flour'$$,
  'waste with a listed reason is recorded', 1);
select t.expect_value($$select unit_cost::numeric::text from stock_movements where note = 'T144 a'$$,
  'at the price on file (10), not the price the browser sent (0.01)', '10.00000');

select t.expect_rows($$insert into stock_movements (product_id, kind, quantity, unit, unit_cost, reason, note)
                       select id, 'WASTE', -1, 'g', 99, 'Expired', 'T144 b' from products where name = 'T144-unpriced'$$,
  'a product with no price on file can still be wasted', 1);
select t.expect_value($$select coalesce(unit_cost::text, 'blank') from stock_movements where note = 'T144 b'$$,
  'and its cost is left blank rather than taken from the browser', 'blank');

select t.expect_rows($$insert into stock_movements (product_id, kind, quantity, unit, unit_cost, note)
                       select id, 'RECEIPT', 5, 'g', 7, 'T144 c' from products where name = 'T-flour'$$,
  'other movements need no reason', 1);
select t.expect_value($$select unit_cost::numeric::text from stock_movements where note = 'T144 c'$$,
  'and keep the cost they were given', '7.00000');

select t.expect_value($$select count(*)::text from waste_reasons$$,
  'every member reads the list of reasons', '9');

rollback;
