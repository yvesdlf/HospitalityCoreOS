-- ---------------------------------------------------------------------------
-- PUR-007: tax per line, a price entered with or without it (0209)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into suppliers (id, org_id, name) values
  ('b0000000-0000-4000-8000-000001400001', :'demo', 'T140 Supplier');
insert into purchase_orders (id, org_id, reference, supplier_id, status, created_by_email)
values ('b0000000-0000-4000-8000-000001400010', :'demo', 'T140-PO', 'b0000000-0000-4000-8000-000001400001',
        'DRAFT', 'buyer@test.local');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

-- Food at 11 %, net: 10 kg at 100 is 1000 before tax.
-- Chemicals at 21 %, typed as 121 a can including tax: 2 cans are 200 net.
-- The browser's line_total is a lie on purpose; the database ignores it.
insert into purchase_order_lines (purchase_order_id, description, quantity, unit, tax_percent,
                                  entered_price, entered_incl_tax, line_total, line_number)
values ('b0000000-0000-4000-8000-000001400010', 'T140 flour', 10, 'kg', 11, 100, false, 999999, 1),
       ('b0000000-0000-4000-8000-000001400010', 'T140 degreaser', 2, 'can', 21, 121, true, 0, 2);

select t.expect_value($$select string_agg(unit_price::numeric(18,2)::text || '/' || line_total::numeric(18,2)::text, ' ' order by line_number)
                         from purchase_order_lines where purchase_order_id = 'b0000000-0000-4000-8000-000001400010'$$,
  'an inclusive price is stored net, and every line total is the database''s own sum',
  '100.00/1000.00 100.00/200.00');

select t.expect_value($$select subtotal::numeric(18,2) || ' ' || tax_amount::numeric(18,2) || ' ' || total_amount::numeric(18,2)
                         from purchase_orders where id = 'b0000000-0000-4000-8000-000001400010'$$,
  'each line is taxed at its own rate, and the inclusive one is not taxed twice',
  '1200.00 152.00 1352.00');

select t.expect_value($$select entered_price::numeric(18,2) || ' ' || entered_incl_tax::text
                         from purchase_order_lines where description = 'T140 degreaser'$$,
  'what was typed is kept beside what it means', '121.00 true');

update purchase_order_lines set tax_percent = 10 where description = 'T140 degreaser';
select t.expect_value($$select unit_price::numeric(18,2)::text from purchase_order_lines where description = 'T140 degreaser'$$,
  'changing the rate re-derives the net price of an inclusive line', '110.00');

select t.expect_refused($$update purchase_order_lines set tax_percent = 140 where description = 'T140 flour'$$,
  'a rate over 100 % is refused', 'purchase_order_lines_tax_range');

rollback;
