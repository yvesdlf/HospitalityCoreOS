-- ---------------------------------------------------------------------------
-- SUP-005: fill rate and price variance on the scorecard (0255)
-- ---------------------------------------------------------------------------
-- Fill is counted by line on finished orders only. An order still being
-- delivered is short because it is not finished, and scoring it would
-- punish whoever has the most open orders.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-177', true);
insert into suppliers (id, org_id, name) values ('b0000000-0000-4000-8000-000000177010', :'demo', 'T-177 Short-Co');
insert into purchase_orders (id, org_id, supplier_id, status, ordered_on, expected_on, notes) values
  ('b0000000-0000-4000-8000-000000177101', :'demo', 'b0000000-0000-4000-8000-000000177010', 'ORDERED', current_date - 5, current_date - 3, 'T-177'),
  ('b0000000-0000-4000-8000-000000177102', :'demo', 'b0000000-0000-4000-8000-000000177010', 'ORDERED', current_date - 5, current_date - 3, 'T-177'),
  ('b0000000-0000-4000-8000-000000177103', :'demo', 'b0000000-0000-4000-8000-000000177010', 'ORDERED', current_date - 5, current_date - 3, 'T-177');
insert into purchase_order_lines (id, org_id, purchase_order_id, description, quantity, unit, unit_price) values
  ('b0000000-0000-4000-8000-000000177201', :'demo', 'b0000000-0000-4000-8000-000000177101', 'T-177 Lemons', 10, 'box', 12),
  ('b0000000-0000-4000-8000-000000177202', :'demo', 'b0000000-0000-4000-8000-000000177101', 'T-177 Limes', 5, 'box', 14),
  ('b0000000-0000-4000-8000-000000177203', :'demo', 'b0000000-0000-4000-8000-000000177102', 'T-177 Sea bass', 8, 'kg', 22),
  ('b0000000-0000-4000-8000-000000177204', :'demo', 'b0000000-0000-4000-8000-000000177103', 'T-177 Turbot', 4, 'kg', 40);
insert into goods_receipts (id, org_id, supplier_id, purchase_order_id, received_on, received_by_email, notes) values
  ('b0000000-0000-4000-8000-000000177301', :'demo', 'b0000000-0000-4000-8000-000000177010', 'b0000000-0000-4000-8000-000000177101', current_date - 3, 'seed@test.local', 'T-177'),
  ('b0000000-0000-4000-8000-000000177302', :'demo', 'b0000000-0000-4000-8000-000000177010', 'b0000000-0000-4000-8000-000000177102', current_date - 3, 'seed@test.local', 'T-177'),
  ('b0000000-0000-4000-8000-000000177303', :'demo', 'b0000000-0000-4000-8000-000000177010', 'b0000000-0000-4000-8000-000000177103', current_date - 3, 'seed@test.local', 'T-177');
-- Lemons in full; limes two boxes short; sea bass in full but at 24 not 22;
-- the turbot order is still open and one kilo short.
insert into goods_receipt_lines (org_id, goods_receipt_id, purchase_order_line_id, quantity_received, quantity_rejected, unit, unit_price, line_number) values
  (:'demo', 'b0000000-0000-4000-8000-000000177301', 'b0000000-0000-4000-8000-000000177201', 10, 0, 'box', 12, 1),
  (:'demo', 'b0000000-0000-4000-8000-000000177301', 'b0000000-0000-4000-8000-000000177202', 3, 0, 'box', 14, 2),
  (:'demo', 'b0000000-0000-4000-8000-000000177302', 'b0000000-0000-4000-8000-000000177203', 8, 0, 'kg', 24, 1),
  (:'demo', 'b0000000-0000-4000-8000-000000177303', 'b0000000-0000-4000-8000-000000177204', 3, 0, 'kg', 40, 1);
update purchase_orders set status = 'CLOSED' where id = 'b0000000-0000-4000-8000-000000177101';
update purchase_orders set status = 'RECEIVED' where id = 'b0000000-0000-4000-8000-000000177102';
update purchase_orders set status = 'PARTIALLY_RECEIVED' where id = 'b0000000-0000-4000-8000-000000177103';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_value($$select fill_lines_scored || ' ' || lines_short || ' ' || fill_percent from supplier_scorecard where supplier_name = 'T-177 Short-Co'$$,
  'three finished lines, one short: the open order is not scored', '3 1 66.7');
select t.expect_value($$select fill_flagged::text from supplier_scorecard where supplier_name = 'T-177 Short-Co'$$,
  'below the venue''s 95%, fill is flagged', 'true');
select t.expect_value($$select concerns::text from supplier_scorecard where supplier_name = 'T-177 Short-Co'$$,
  'and counts as a concern', '1');
select t.expect_value($$select lines_at_another_price::text from supplier_scorecard where supplier_name = 'T-177 Short-Co'$$,
  'the sea bass booked in at another price is counted', '1');
insert into suppliers (org_id, name) values ((select id from organizations where name = 'Demo Kitchen'), 'T-177 Untried-Co');
select t.expect_value($$select coalesce(fill_percent::text, 'null') || ' ' || concerns from supplier_scorecard where supplier_name = 'T-177 Untried-Co'$$,
  'a supplier with no finished order lines is unmeasured, not perfect', 'null 0');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from supplier_fill_record$$,
  'somebody without Purchasing sees no fill record', '0');

rollback;
