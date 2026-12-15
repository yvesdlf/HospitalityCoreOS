-- ---------------------------------------------------------------------------
-- INV-005: request, approve, send, receive (0234)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into locations (id, org_id, code, name) values
  ('b0000000-0000-4000-8000-000001610001', :'demo', 'T161-MAIN', 'T161 Main kitchen store'),
  ('b0000000-0000-4000-8000-000001610002', :'demo', 'T161-BEACH', 'T161 Beach bar');
insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit) values
  ('b0000000-0000-4000-8000-000001610010', :'demo', 'T161-Limes', 'Produce', 'kg', 'ACTIVE', 'kg', 'kg');
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, location_id)
values (:'demo', 'b0000000-0000-4000-8000-000001610010', 'RECEIPT', 20, 'kg', 3, 'b0000000-0000-4000-8000-000001610001');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select set_section_access('a0000000-0000-0000-0000-000000000004', 'INVENTORY', 'WRITE', null::uuid, 'T161 the cook moves stock');

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

select '── asked for ─────────────────────────────────────────────────────';
insert into ids select 'limes', request_stock_transfer('b0000000-0000-4000-8000-000001610010',
  'b0000000-0000-4000-8000-000001610001', 'b0000000-0000-4000-8000-000001610002', 8, 'kg', 'weekend at the beach');
select t.expect_value($$select status::text || ' by ' || requested_by_email from stock_transfers where id = (select id from ids where name = 'limes')$$,
  'chef@ asks for 8 kg to go to the beach bar', 'REQUESTED by chef@test.local');
select t.expect_refused($$select request_stock_transfer('b0000000-0000-4000-8000-000001610010',
  'b0000000-0000-4000-8000-000001610001', 'b0000000-0000-4000-8000-000001610001', 1, 'kg')$$,
  'a transfer to the same place is not a transfer', 'same place');
select t.expect_refused($$select request_stock_transfer('b0000000-0000-4000-8000-000001610010',
  'b0000000-0000-4000-8000-000001610001', 'b0000000-0000-4000-8000-000001610002', 8000, 'g')$$,
  'it moves in the unit the place holds it in, not another', 'holds it in kg');
select t.expect_refused($$update stock_transfers set status = 'RECEIVED'$$,
  'nobody moves a transfer on by hand', 'permission denied');
select t.expect_refused($$select send_stock_transfer((select id from ids where name = 'limes'))$$,
  'it cannot leave before it is approved', 'cannot be moved on');

select '── nobody approves their own ─────────────────────────────────────';
select t.expect_refused($$select decide_stock_transfer((select id from ids where name = 'limes'), true)$$,
  'the person who asked cannot approve it', 'cannot approve it');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select decide_stock_transfer((select id from ids where name = 'limes'), false)$$,
  'turning one down says why', 'say why');
select t.expect_ok($$select decide_stock_transfer((select id from ids where name = 'limes'), true)$$,
  'somebody else approves it');

select '── a changed amount goes back for approval ───────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$select change_stock_transfer_qty((select id from ids where name = 'limes'), 10, 'more guests')$$,
  'chef@ makes it 10 kg');
select t.expect_value($$select status::text || ' ' || quantity::int from stock_transfers where id = (select id from ids where name = 'limes')$$,
  'which needs approving again: nobody agreed to 10', 'REQUESTED 10');
select t.expect_value($$select old_qty::int || ' → ' || new_qty::int || ', ' || note || ', ' || actor_email
                         from stock_transfer_events where transfer_id = (select id from ids where name = 'limes') and old_qty is not null$$,
  'the change is kept with the old amount, why, who and when', '8 → 10, more guests, chef@test.local');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_ok($$select decide_stock_transfer((select id from ids where name = 'limes'), true, 'fine')$$, 'approved again');

select '── on its way ────────────────────────────────────────────────────';
select t.expect_ok($$select send_stock_transfer((select id from ids where name = 'limes'))$$, 'sent');
select t.expect_value($$select (select sum(quantity)::int from stock_movements where product_id = 'b0000000-0000-4000-8000-000001610010' and location_id = 'b0000000-0000-4000-8000-000001610001')
                         || ' / ' || coalesce((select sum(quantity)::int from stock_movements where product_id = 'b0000000-0000-4000-8000-000001610010' and location_id = 'b0000000-0000-4000-8000-000001610002'), 0)
                         || ' / ' || (select quantity::int from stock_in_transit where product_id = 'b0000000-0000-4000-8000-000001610010')$$,
  'the store is down 10, the bar has nothing yet, and 10 kg is on its way', '10 / 0 / 10');
select t.expect_refused($$select cancel_stock_transfer((select id from ids where name = 'limes'), 'changed my mind')$$,
  'once it has left it cannot be cancelled', 'cannot be moved on');

select '── arrived, short ────────────────────────────────────────────────';
select t.expect_refused($$select receive_stock_transfer((select id from ids where name = 'limes'), 12)$$,
  'more cannot arrive than was sent', 'more arrived');
select t.expect_refused($$select receive_stock_transfer((select id from ids where name = 'limes'), 9)$$,
  'a short delivery says what happened to the rest', 'say what happened');
select t.expect_ok($$select receive_stock_transfer((select id from ids where name = 'limes'), 9, 'one bag split in the van')$$, 'received 9 of 10');
select t.expect_value($$select (select sum(quantity)::int from stock_movements where product_id = 'b0000000-0000-4000-8000-000001610010' and location_id = 'b0000000-0000-4000-8000-000001610002')
                         || ' / ' || (select sum(quantity)::int from stock_movements where product_id = 'b0000000-0000-4000-8000-000001610010')
                         || ' / ' || (select count(*) from stock_in_transit where product_id = 'b0000000-0000-4000-8000-000001610010')$$,
  'the bar has 9, the venue 19 of its 20 (1 kg lost), and nothing is on its way', '9 / 19 / 0');
select t.expect_value($$select string_agg(coalesce(from_status, '-') || '→' || to_status, ' ' order by seq)
                         from stock_transfer_events where transfer_id = (select id from ids where name = 'limes')$$,
  'every step is in the history', '-→REQUESTED REQUESTED→APPROVED APPROVED→REQUESTED REQUESTED→APPROVED APPROVED→IN_TRANSIT IN_TRANSIT→RECEIVED');
select t.expect_refused($$delete from stock_transfer_events$$, 'and the history cannot be removed', 'permission denied');

select '── somebody without Inventory ───────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from stock_transfers where product_id = 'b0000000-0000-4000-8000-000001610010'$$,
  'sees no transfers', '0');
select t.expect_refused($$select request_stock_transfer('b0000000-0000-4000-8000-000001610010',
  'b0000000-0000-4000-8000-000001610001', 'b0000000-0000-4000-8000-000001610002', 1, 'kg')$$,
  'and cannot ask for one', 'no such product');

rollback;
