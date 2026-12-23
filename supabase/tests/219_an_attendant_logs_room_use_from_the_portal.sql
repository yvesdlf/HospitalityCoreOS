-- ---------------------------------------------------------------------------
-- 0306: an attendant on the staff portal logs room use, but only for a room
-- on their own sheet today, and only the venue's housekeeping items
-- ---------------------------------------------------------------------------
--   staff@ is employee T-5; T-salt is on the villa's consumables list;
--   T-flour is a kitchen product and must not be offered
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as room from rooms where room_number = '900' and org_id = :'demo' \gset
select id as shampoo from products where name = 'T-salt' and org_id = :'demo' \gset
select id as flour from products where name = 'T-flour' and org_id = :'demo' \gset
select id as me from employees where employee_number = 'T-5' and org_id = :'demo' \gset
select id as other from employees where employee_number = 'T-1' and org_id = :'demo' \gset
update products set category = 'Dry goods' where id = :'flour';
insert into housekeeping_consumables (org_id, product_id, room_type_id, kind, quantity_per_room)
select :'demo', :'shampoo', r.room_type_id, 'DEPARTURE', 2 from rooms r where r.id = :'room';
-- Assigning a room needs a rota shift (0084); the rota is not what is tested
-- here, so the sheet is written with triggers off.
set local session_replication_role = replica;
insert into housekeeping_tasks (id, org_id, room_id, kind, task_date, status, assigned_to) values
  ('b0000000-0000-4000-8000-000000219001', :'demo', :'room', 'DEPARTURE', venue_today(:'demo'), 'IN_PROGRESS', :'me'),
  ('b0000000-0000-4000-8000-000000219002', :'demo', :'room', 'STAYOVER', venue_today(:'demo'), 'PENDING', :'other'),
  ('b0000000-0000-4000-8000-000000219003', :'demo', :'room', 'STAYOVER', venue_today(:'demo') - 1, 'PENDING', :'me');
set local session_replication_role = origin;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');

select '── what the attendant is offered ─────────────────────────────────';
select t.expect_value(format($$select count(*)::text from room_use_items_for_me() where product_id = %L$$, :'shampoo'),
  'the villa''s shampoo is offered', '1');
select t.expect_value(format($$select count(*)::text from room_use_items_for_me() where product_id = %L$$, :'flour'),
  'a kitchen product is not', '0');

select '── logging against their own room ────────────────────────────────';
select t.expect_ok(format($$select log_my_room_use('b0000000-0000-4000-8000-000000219001', %L, 'MINIBAR', 2)$$, :'shampoo'),
  'two from the minibar of the room on their own sheet');
select t.act_as_nobody();
reset role;
select t.expect_value($$select category || ' ' || quantity::numeric(10,0) || ' ' || recorded_by_email || ' ' || (stock_movement_id is null)
   from room_consumption where task_id = 'b0000000-0000-4000-8000-000000219001' and note = 'from the staff portal'$$,
  'the same room-use line as from the board, unposted', 'MINIBAR 2 staff@test.local true');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');

select '── and nothing else ───────────────────────────────────────────────';
select t.expect_refused(format($$select log_my_room_use('b0000000-0000-4000-8000-000000219002', %L, 'MINIBAR', 1)$$, :'shampoo'),
  'not a room on somebody else''s sheet', 'your own sheet today');
select t.expect_refused(format($$select log_my_room_use('b0000000-0000-4000-8000-000000219003', %L, 'MINIBAR', 1)$$, :'shampoo'),
  'not yesterday''s room', 'your own sheet today');
select t.expect_refused(format($$select log_my_room_use('b0000000-0000-4000-8000-000000219001', %L, 'AMENITY', 1)$$, :'flour'),
  'not a kitchen product', 'housekeeping items');
select t.expect_refused(format($$select log_my_room_use('b0000000-0000-4000-8000-000000219001', %L, 'AMENITY', 0)$$, :'shampoo'),
  'not nothing', 'quantity');
select t.expect_refused(format($$select log_my_room_use('b0000000-0000-4000-8000-000000219001', %L, 'BREAKFAST', 1)$$, :'shampoo'),
  'not something that is not room use', 'minibar, linen or an amenity');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused(format($$select log_my_room_use('b0000000-0000-4000-8000-000000219001', %L, 'MINIBAR', 1)$$, :'shampoo'),
  'somebody who is not on staff logs nothing', 'your own sheet today');
select t.expect_value($$select count(*)::text from room_use_items_for_me()$$, 'and is offered nothing', '0');

rollback;
