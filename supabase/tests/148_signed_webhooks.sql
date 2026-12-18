-- ---------------------------------------------------------------------------
-- INT-002: signed webhooks (0217)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit, reorder_point, par_level)
values ('b0000000-0000-4000-8000-000000148001', :'demo', 'T148-Lime', 'Produce', 'kg', 'ACTIVE', 'g', 'g', 10, 30);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select t.expect_rows($$insert into webhook_endpoints (id, url, events, description) values
  ('b0000000-0000-4000-8000-000000148100', 'https://hooks.example.test/hcos', array['purchase_order.approved', 'stock.below_reorder'], 'T148')$$,
  'an administrator adds an endpoint for two events', 1);
select t.expect_refused($$insert into webhook_endpoints (url, events) values ('http://plain.example.test', array['stock.below_reorder'])$$,
  'an endpoint that is not https is refused', 'webhook_endpoints_url_check');
select t.expect_refused($$insert into webhook_endpoints (url, events) values ('https://x.example.test', array['order.everything'])$$,
  'an event that does not exist is refused', 'webhook_endpoints_events_check');
select t.expect_refused($$select secret from webhook_endpoints$$,
  'the secret cannot be selected as a column', 'permission denied');
select t.expect_value($$select (webhook_secret('b0000000-0000-4000-8000-000000148100') ~ '^[0-9a-f]{64}$')::text$$,
  'an administrator reads it through webhook_secret()', 'true');
select t.expect_refused($$select public.emit_webhook('$$ || :'demo' || $$', 'purchase_order.approved', '{}'::jsonb)$$,
  'a browser cannot announce an event itself', 'permission denied');

select '── stock crossing its reorder point ──────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.fixture($$insert into stock_movements (product_id, kind, quantity, unit)
                   values ('b0000000-0000-4000-8000-000000148001', 'RECEIPT', 20, 'g')$$);
select t.fixture($$insert into stock_movements (product_id, kind, quantity, unit)
                   values ('b0000000-0000-4000-8000-000000148001', 'USAGE', -15, 'g')$$);
select t.fixture($$insert into stock_movements (product_id, kind, quantity, unit)
                   values ('b0000000-0000-4000-8000-000000148001', 'USAGE', -1, 'g')$$);

reset role;
select t.expect_value($$select count(*)::text || ' ' || min((body -> 'data' ->> 'on_hand')) from webhook_deliveries
                         where event = 'stock.below_reorder' and body -> 'data' ->> 'product_id' = 'b0000000-0000-4000-8000-000000148001'$$,
  'falling from 20 to 5 under a point of 10 is told once; going on down to 4 is not news', '1 5');
select t.expect_value($$select (signature = encode(extensions.hmac(signed_at::text || '.' || body::text,
                                 (select secret from webhook_endpoints where id = endpoint_id), 'sha256'), 'hex'))::text
                         from webhook_deliveries where event = 'stock.below_reorder' limit 1$$,
  'and the signature is the HMAC of the timestamp and the body with the endpoint''s secret', 'true');

select '── an approved order, and a delivery nobody subscribed to ─────────';
insert into purchase_orders (id, org_id, supplier_id, status)
select 'b0000000-0000-4000-8000-000000148200', :'demo', (select id from suppliers where org_id = :'demo' limit 1), 'SUBMITTED';
update purchase_orders set status = 'APPROVED' where id = 'b0000000-0000-4000-8000-000000148200';
select t.expect_value($$select count(*)::text from webhook_deliveries
                         where event = 'purchase_order.approved' and body -> 'data' ->> 'purchase_order_id' = 'b0000000-0000-4000-8000-000000148200'$$,
  'approving an order writes one delivery', '1');
insert into goods_receipts (org_id, purchase_order_id, supplier_id, received_on)
values (:'demo', 'b0000000-0000-4000-8000-000000148200', (select supplier_id from purchase_orders where id = 'b0000000-0000-4000-8000-000000148200'), current_date);
select t.expect_value($$select count(*)::text from webhook_deliveries where event = 'goods_receipt.posted'
                         and endpoint_id = 'b0000000-0000-4000-8000-000000148100'$$,
  'a delivery posted is not sent to an endpoint that did not ask for it', '0');

select '── sending and settling ──────────────────────────────────────────';
select t.expect_value($$select (public.send_webhooks() >= 2)::text$$, 'the worker sends what is due', 'true');
select t.expect_value($$select count(*)::text from webhook_deliveries where endpoint_id = 'b0000000-0000-4000-8000-000000148100' and external_id is null$$,
  'and every delivery has a request in flight', '0');
insert into net._http_response (id, status_code) select external_id::bigint, 503 from webhook_deliveries
 where event = 'purchase_order.approved' and endpoint_id = 'b0000000-0000-4000-8000-000000148100';
insert into net._http_response (id, status_code) select external_id::bigint, 204 from webhook_deliveries
 where event = 'stock.below_reorder' and endpoint_id = 'b0000000-0000-4000-8000-000000148100';
select t.fixture($$select public.reconcile_webhooks()$$);
select t.expect_value($$select string_agg(event || ' ' || status || ' ' || coalesce(response_code::text, '-'), ', ' order by event)
                         from webhook_deliveries where endpoint_id = 'b0000000-0000-4000-8000-000000148100'$$,
  'a 2xx is sent; a 503 waits to be tried again', 'purchase_order.approved PENDING 503, stock.below_reorder SENT 204');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from webhook_deliveries$$, 'somebody without admin reads no deliveries', '0');
select t.expect_refused($$select webhook_secret('b0000000-0000-4000-8000-000000148100')$$,
  'or the secret', 'only an administrator');

rollback;
