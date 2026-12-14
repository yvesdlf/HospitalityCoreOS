-- ---------------------------------------------------------------------------
-- PUR-003: delivery photographs and receiving variance (0218, 0219)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

select t.expect_value($$
  select coalesce(string_agg(v::text, ', '), '') from unnest(enum_range(null::attachment_parent)) v
   where public.attachment_parent_section(v::text) is null$$,
  'every kind of attachment parent names the section that guards it', '');
select t.expect_value($$select count(*)::text from attachment_retention r join organizations o on o.id = r.org_id
                         where o.name = 'Demo Kitchen' and r.parent_type = 'GOODS_RECEIPT'$$,
  'delivery photographs have a retention period, so they are not kept for ever', '2');

insert into purchase_orders (id, org_id, supplier_id, status)
select 'b0000000-0000-4000-8000-000000149001', :'demo', (select id from suppliers where org_id = :'demo' limit 1), 'ORDERED';
insert into purchase_order_lines (id, org_id, purchase_order_id, product_id, description, quantity, unit, unit_price, line_number)
values ('b0000000-0000-4000-8000-000000149002', :'demo', 'b0000000-0000-4000-8000-000000149001',
        (select id from products where name = 'T-flour'), 'T149 flour', 10, 'g', 5, 1),
       ('b0000000-0000-4000-8000-000000149003', :'demo', 'b0000000-0000-4000-8000-000000149001',
        (select id from products where name = 'T-salt'), 'T149 salt', 4, 'g', 2, 2);
insert into goods_receipts (id, org_id, purchase_order_id, supplier_id, received_on)
select 'b0000000-0000-4000-8000-000000149010', :'demo', 'b0000000-0000-4000-8000-000000149001', supplier_id, current_date
  from purchase_orders where id = 'b0000000-0000-4000-8000-000000149001';
insert into goods_receipt_lines (org_id, goods_receipt_id, purchase_order_line_id, product_id, quantity_received, unit,
                                 quantity_rejected, rejection_reason, unit_price, line_number)
values (:'demo', 'b0000000-0000-4000-8000-000000149010', 'b0000000-0000-4000-8000-000000149002',
        (select id from products where name = 'T-flour'), 8, 'g', 2, 'Torn sacks', 5, 1),
       (:'demo', 'b0000000-0000-4000-8000-000000149010', 'b0000000-0000-4000-8000-000000149003',
        (select id from products where name = 'T-salt'), 5, 'g', 0, null, 2.5, 2);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_value($$select received::numeric::text || '/' || rejected::numeric::text || '/' || accepted::numeric::text || '/' || still_owed::numeric::text
                         from purchase_order_line_receiving where purchase_order_line_id = 'b0000000-0000-4000-8000-000000149002'$$,
  'ten ordered, eight came, two turned away: six accepted and four still owed', '8.00000/2.00000/6.00000/4.00000');
select t.expect_value($$select still_owed::numeric::text || ' ' || coalesce(different_price::numeric::text, 'same')
                         from purchase_order_line_receiving where purchase_order_line_id = 'b0000000-0000-4000-8000-000000149003'$$,
  'one more salt than ordered reads as owed minus one, at a different price', '-1.00000 2.50000');

select t.expect_value($$select public.can_attach_to('GOODS_RECEIPT', 'b0000000-0000-4000-8000-000000149010')::text$$,
  'whoever can receive can photograph the delivery', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select public.can_attach_to('GOODS_RECEIPT', 'b0000000-0000-4000-8000-000000149010')::text$$,
  'somebody without purchasing cannot', 'false');
select t.expect_value($$select count(*)::text from purchase_order_line_receiving
                         where purchase_order_id = 'b0000000-0000-4000-8000-000000149001'$$,
  'or read the variance', '0');

rollback;
