-- ---------------------------------------------------------------------------
-- PUR-006: awarded quotes become draft orders (0256)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-178', true);
insert into suppliers (id, org_id, name) values
  ('b0000000-0000-4000-8000-000000178010', :'demo', 'T-178 Fish-Co'),
  ('b0000000-0000-4000-8000-000000178011', :'demo', 'T-178 Veg-Co');
insert into rfqs (id, org_id, reference, title, needed_by) values
  ('b0000000-0000-4000-8000-000000178100', :'demo', 'RFQ-T178', 'T-178 Christmas week', current_date + 7);
insert into rfq_lines (id, org_id, rfq_id, description, quantity, unit, line_number) values
  ('b0000000-0000-4000-8000-000000178201', :'demo', 'b0000000-0000-4000-8000-000000178100', 'T-178 Turbot', 12, 'kg', 1),
  ('b0000000-0000-4000-8000-000000178202', :'demo', 'b0000000-0000-4000-8000-000000178100', 'T-178 Sprouts', 20, 'kg', 2);
insert into rfq_quotes (org_id, rfq_id, rfq_line_id, supplier_id, unit_price) values
  (:'demo', 'b0000000-0000-4000-8000-000000178100', 'b0000000-0000-4000-8000-000000178201', 'b0000000-0000-4000-8000-000000178010', 38.50),
  (:'demo', 'b0000000-0000-4000-8000-000000178100', 'b0000000-0000-4000-8000-000000178201', 'b0000000-0000-4000-8000-000000178011', 41.00),
  (:'demo', 'b0000000-0000-4000-8000-000000178100', 'b0000000-0000-4000-8000-000000178202', 'b0000000-0000-4000-8000-000000178011', 2.10);
insert into rfqs (id, org_id, reference, title) values
  ('b0000000-0000-4000-8000-000000178101', :'demo', 'RFQ-T178B', 'T-178 No rate given');
insert into rfq_lines (id, org_id, rfq_id, description, quantity, unit) values
  ('b0000000-0000-4000-8000-000000178203', :'demo', 'b0000000-0000-4000-8000-000000178101', 'T-178 Lemons', 4, 'box');
insert into rfq_quotes (org_id, rfq_id, rfq_line_id, supplier_id, unit_price) values
  (:'demo', 'b0000000-0000-4000-8000-000000178101', 'b0000000-0000-4000-8000-000000178203', 'b0000000-0000-4000-8000-000000178011', 9);
delete from tax_rates where org_id = :'demo' and is_default;
insert into tax_rates (org_id, name, percent, is_default) values (:'demo', 'T-178 standard', 7.5, true);
insert into rfq_awards (org_id, rfq_id, rfq_line_id, supplier_id, rationale) values
  (:'demo', 'b0000000-0000-4000-8000-000000178101', 'b0000000-0000-4000-8000-000000178203', 'b0000000-0000-4000-8000-000000178011', 'Only quote'),
  (:'demo', 'b0000000-0000-4000-8000-000000178100', 'b0000000-0000-4000-8000-000000178201', 'b0000000-0000-4000-8000-000000178010', 'Cheapest'),
  (:'demo', 'b0000000-0000-4000-8000-000000178100', 'b0000000-0000-4000-8000-000000178202', 'b0000000-0000-4000-8000-000000178011', 'Only quote');

set local role authenticated;

select '── who may ───────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select public.order_rfq_awards('b0000000-0000-4000-8000-000000178100', 5)$$,
  'somebody without Purchasing cannot raise the orders', 'no such request');

select '── the orders ────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select count(*)::text from public.order_rfq_awards('b0000000-0000-4000-8000-000000178100', 5)$$,
  'one draft order for each supplier awarded', '2');
select t.expect_value($$select o.status || ' ' || (o.reference <> '') || ' ' || l.quantity::numeric(10,1) || ' ' || l.unit_price::numeric(10,2) || ' ' || l.tax_percent::numeric(5,1)
    from purchase_orders o join purchase_order_lines l on l.purchase_order_id = o.id
   where o.supplier_id = 'b0000000-0000-4000-8000-000000178010'$$,
  'a draft, numbered by the database, at the quoted price and the rate given', 'DRAFT true 12.0 38.50 5.0');
select t.expect_value($$select count(*)::text from rfq_awards a join purchase_orders o on o.id = a.purchase_order_id
   where a.rfq_id = 'b0000000-0000-4000-8000-000000178100' and o.supplier_id = a.supplier_id$$,
  'and each award points at its order', '2');
select t.expect_refused($$select public.order_rfq_awards('b0000000-0000-4000-8000-000000178100', 5)$$,
  'ordering again raises nothing twice', 'nothing awarded');

-- Called in its own statement: the order it inserts is not visible to the
-- query that called it, which reads with the snapshot it started with.
select public.order_rfq_awards('b0000000-0000-4000-8000-000000178101');
select t.expect_value($$select l.tax_percent::numeric(5,1)::text from purchase_orders o
    join purchase_order_lines l on l.purchase_order_id = o.id where o.notes = 'From quote request RFQ-T178B'$$,
  'with no rate given, the venue''s default rate is used', '7.5');

select '── an ordered award holds ────────────────────────────────────────';
select t.expect_refused($$update rfq_awards set purchase_order_id = (select id from purchase_orders where supplier_id = 'b0000000-0000-4000-8000-000000178011' limit 1)
   where rfq_line_id = 'b0000000-0000-4000-8000-000000178201'$$,
  'it cannot be moved to another order', 'already been ordered');
select t.expect_refused($$delete from rfq_awards where rfq_line_id = 'b0000000-0000-4000-8000-000000178201'$$,
  'nor withdrawn', 'cannot be withdrawn');

rollback;
