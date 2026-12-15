-- ---------------------------------------------------------------------------
-- INV-007: stock valued as of a date (0230)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit) values
  ('b0000000-0000-4000-8000-000000158001', :'demo', 'T-Rice-158', 'Store', 'kg', 'ACTIVE', 'kg', 'kg'),
  ('b0000000-0000-4000-8000-000000158002', :'demo', 'T-Gift-158', 'Store', 'kg', 'ACTIVE', 'kg', 'kg'),
  ('b0000000-0000-4000-8000-000000158003', :'demo', 'T-Short-158', 'Store', 'kg', 'ACTIVE', 'kg', 'kg');

-- Rice: 10 kg at 2.00 on 1 March, 10 kg at 4.00 on 10 March, 5 kg used on
-- 5 March, and a price rise after the month: 10 kg at 9.00 on 2 April.
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, occurred_at) values
  (:'demo', 'b0000000-0000-4000-8000-000000158001', 'RECEIPT', 10, 'kg', 2, '2026-03-01 09:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000158001', 'USAGE',   -5, 'kg', null, '2026-03-05 09:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000158001', 'RECEIPT', 10, 'kg', 4, '2026-03-10 09:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000158001', 'RECEIPT', 10, 'kg', 9, '2026-04-02 09:00+00'),
  -- A sample: in, with no cost.
  (:'demo', 'b0000000-0000-4000-8000-000000158002', 'RECEIPT', 3, 'kg', null, '2026-03-02 09:00+00'),
  -- More used than was ever recorded in.
  (:'demo', 'b0000000-0000-4000-8000-000000158003', 'RECEIPT', 1, 'kg', 5, '2026-03-02 09:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000158003', 'USAGE',  -3, 'kg', null, '2026-03-03 09:00+00');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

create temp table v as
select * from public.stock_valuation(:'demo', '2026-03-31 23:59:59+00') where product_name like 'T-%-158';

select '── the end of March ──────────────────────────────────────────────';
select t.expect_value($$select on_hand::int || ' kg @ ' || average_cost::numeric(8,2) || ' = ' || value from v where product_name = 'T-Rice-158'$$,
  'rice: 15 kg left, at the average of what came in by then (3.00), worth 45.00', '15 kg @ 3.00 = 45.00');
select t.expect_value($$select coalesce(value::text, 'none') || ' / ' || problem from v where product_name = 'T-Gift-158'$$,
  'stock with no costed receipt has no value, not a value of zero', 'none / no costed receipt; value not known');
select t.expect_value($$select on_hand::int || ' / ' || coalesce(value::text, 'none') || ' / ' || problem from v where product_name = 'T-Short-158'$$,
  'negative stock is shown and not valued', '-2 / none / more recorded out than in; not valued');

select '── a later price does not change an earlier date ─────────────────';
select t.expect_value($$select value::text from public.stock_valuation((select id from organizations where name = 'Demo Kitchen'), '2026-04-30 23:59:59+00')
                         where product_name = 'T-Rice-158'$$,
  'end of April: 25 kg at (20 + 40 + 90) / 30 = 5.00, so 125.00', '125.00');
select t.expect_value($$select count(*)::text from public.stock_valuation((select id from organizations where name = 'Demo Kitchen'), '2026-02-28 23:59:59+00')
                         where product_name like 'T-%-158'$$,
  'before anything arrived there is nothing to value', '0');

select '── the end of the day where the venue is ─────────────────────────';
reset role;
update organizations set timezone = 'Asia/Dubai' where id = :'demo';
-- 22:00 UTC on 31 March is 02:00 on 1 April in Dubai: April's, not March's.
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, occurred_at)
values (:'demo', 'b0000000-0000-4000-8000-000000158001', 'RECEIPT', 5, 'kg', 3, '2026-03-31 22:00+00');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select on_hand::int::text from public.stock_valuation_on((select id from organizations where name = 'Demo Kitchen'), '2026-03-31')
                         where product_name = 'T-Rice-158'$$,
  'a delivery at 2 am on 1 April in Dubai is not in March''s valuation', '15');
select t.expect_value($$select on_hand::int::text from public.stock_valuation_on((select id from organizations where name = 'Demo Kitchen'), '2026-04-01')
                         where product_name = 'T-Rice-158'$$,
  'it is in April''s', '20');

select '── cost is money, and follows COSTS ──────────────────────────────';
select set_section_access('a0000000-0000-0000-0000-000000000004', 'INVENTORY', 'READ', null::uuid, 'T158 the cook reads stock');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select on_hand::int || ' / ' || coalesce(average_cost::text, 'hidden') || ' / ' || coalesce(value::text, 'hidden')
   from public.stock_valuation_on((select id from organizations where name = 'Demo Kitchen'), '2026-03-31') where product_name = 'T-Rice-158'$$,
  'a cook who reads stock but not costs sees the quantity and no money', '15 / hidden / hidden');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from public.stock_valuation((select id from organizations where name = 'Demo Kitchen'), '2026-03-31 23:59:59+00')$$,
  'somebody who cannot read stock gets nothing', '0');

rollback;
