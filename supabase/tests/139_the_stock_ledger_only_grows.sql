-- ---------------------------------------------------------------------------
-- INV-001: the stock ledger only grows (0206)
-- ---------------------------------------------------------------------------
-- Run as the table's owner on purpose: a grant already stops a signed-in
-- person, and the point of the trigger is the security definer function,
-- which runs as the owner.

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit)
values ('b0000000-0000-4000-8000-000000139001', :'demo', 'T-139 Butter', 'Dairy', 'kg', 'ACTIVE', 'g', 'g');
insert into stock_movements (id, org_id, product_id, kind, quantity, unit, occurred_at, reason) values
  ('b0000000-0000-4000-8000-000000139011', :'demo', 'b0000000-0000-4000-8000-000000139001', 'RECEIPT', 5000, 'g', now() - interval '3 days', null),
  ('b0000000-0000-4000-8000-000000139012', :'demo', 'b0000000-0000-4000-8000-000000139001', 'USAGE', -1200, 'g', now() - interval '2 days', null),
  ('b0000000-0000-4000-8000-000000139013', :'demo', 'b0000000-0000-4000-8000-000000139001', 'WASTE', -300, 'g', now() - interval '1 day', 'Spoiled');

select '── no edits, no deletions ────────────────────────────────────';

select t.expect_refused($$update stock_movements set quantity = 6000 where id = 'b0000000-0000-4000-8000-000000139011'$$,
  'a received quantity cannot be edited, even by the owner of the table', 'never an edit');
select t.expect_refused($$delete from stock_movements where id = 'b0000000-0000-4000-8000-000000139013'$$,
  'a waste entry cannot be deleted', 'never deleted');
select t.expect_refused($$delete from products where id = 'b0000000-0000-4000-8000-000000139001'$$,
  'a product with stock history cannot be deleted and take its history with it', 'cannot be deleted');
select t.expect_value($$select count(*)::text from stock_movements where product_id = 'b0000000-0000-4000-8000-000000139001'$$,
  'all three movements are still there', '3');

select '── the running balance ───────────────────────────────────────';

select t.expect_value($$select string_agg(balance_after::numeric(18,0)::text, ' > ' order by occurred_at)
                          from stock_ledger_running where product_id = 'b0000000-0000-4000-8000-000000139001'$$,
  'after each movement, in the order they happened', '5000 > 3800 > 3500');
select t.expect_value($$select (select on_hand from product_stock where product_id = 'b0000000-0000-4000-8000-000000139001')::numeric(18,0)::text$$,
  'and the last balance is what is on hand', '3500');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000138099', 't-outsider@test.local');
select t.expect_value($$select count(*)::text from stock_ledger_running where product_id = 'b0000000-0000-4000-8000-000000139001'$$,
  'somebody from another venue sees none of it', '0');

rollback;
