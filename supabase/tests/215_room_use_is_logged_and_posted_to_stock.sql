-- ---------------------------------------------------------------------------
-- HSK-012 (0302): minibar, linen and amenities are logged on the room, and
-- amenity and minibar use reaches the stock ledger, costed
-- ---------------------------------------------------------------------------
--   room 900 is a VILLA; T-salt stands in for a bottle of shampoo, at 4 a unit
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as room from rooms where room_number = '900' and org_id = :'demo' \gset
select id as shampoo from products where name = 'T-salt' and org_id = :'demo' \gset
select id as water from products where name = 'T-oil' and org_id = :'demo' \gset
insert into housekeeping_consumables (org_id, product_id, room_type_id, kind, quantity_per_room)
select :'demo', :'shampoo', r.room_type_id, 'DEPARTURE', 2 from rooms r where r.id = :'room';
insert into housekeeping_tasks (id, org_id, room_id, kind, task_date, status)
values ('b0000000-0000-4000-8000-000000215001', :'demo', :'room', 'DEPARTURE', venue_today(:'demo'), 'IN_PROGRESS');

select '── a finished clean uses the standard amenities ─────────────────';
update housekeeping_tasks set status = 'DONE' where id = 'b0000000-0000-4000-8000-000000215001';
select t.expect_value($$select category || ' ' || quantity::numeric(10,0) || ' ' || coalesce(unit, '?') from room_consumption
   where task_id = 'b0000000-0000-4000-8000-000000215001'$$,
  'marking the departure done logs two of the villa''s amenity', 'AMENITY 2 g');
update housekeeping_tasks set status = 'IN_PROGRESS' where id = 'b0000000-0000-4000-8000-000000215001';
update housekeeping_tasks set status = 'DONE' where id = 'b0000000-0000-4000-8000-000000215001';
select t.expect_value($$select count(*)::text from room_consumption where task_id = 'b0000000-0000-4000-8000-000000215001'$$,
  'and marking it done twice does not log it twice', '1');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── an attendant logs the minibar and the linen ──────────────────';
select t.expect_rows(format($$insert into room_consumption (room_id, product_id, category, quantity) values
   (%L, %L, 'MINIBAR', 3), (%L, %L, 'LINEN', 4)$$, :'room', :'water', :'room', :'shampoo'),
  'three from the minibar and four pieces of linen', 2);
select t.expect_value($$select recorded_by_email || ' ' || (used_on = venue_today(org_id)) from room_consumption where category = 'MINIBAR'$$,
  'stamped with who and the venue''s day', 'chef@test.local true');
select t.expect_refused(format($$insert into room_consumption (room_id, product_id, category, quantity, used_on)
   values (%L, %L, 'MINIBAR', 1, venue_today(%L) + 1)$$, :'room', :'water', :'demo'),
  'not for tomorrow', 'has not happened');

select '── nothing is edited; a mistake is corrected ────────────────────';
select t.expect_refused($$update room_consumption set quantity = 1 where category = 'MINIBAR'$$,
  'a logged line cannot be changed', 'permission denied');
select t.expect_refused($$delete from room_consumption where category = 'MINIBAR'$$,
  'or deleted', 'permission denied');
select t.expect_refused(format($$insert into room_consumption (room_id, product_id, category, quantity, corrects_id)
   select %L, %L, 'MINIBAR', -5, id from room_consumption where category = 'MINIBAR'$$, :'room', :'water'),
  'a correction cannot take away more than was logged', 'more than was logged');
select t.expect_rows(format($$insert into room_consumption (room_id, product_id, category, quantity, corrects_id)
   select %L, %L, 'MINIBAR', -1, id from room_consumption where category = 'MINIBAR' and quantity > 0$$, :'room', :'water'),
  'but one bottle too many can be taken back', 1);

select '── posting to stock needs Inventory, and costs it ───────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select post_room_consumption((select id from organizations where name = 'Demo Kitchen'))$$,
  'somebody without Inventory write cannot post', 'Inventory write');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select post_room_consumption((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'the amenity, the minibar line and its correction are posted; linen is not', '3');
select t.expect_value($$select string_agg((-quantity)::numeric(10,0) || ' x ' || unit_cost::numeric(10,0), ', ' order by quantity) from stock_movements
   where reason = 'rooms' and note like 'Room 900%'$$,
  'as USAGE at the product''s price, and the correction gives back', '3 x 20, 2 x 4, -1 x 20');
select t.expect_value($$select count(*)::text from room_consumption where category <> 'LINEN' and stock_movement_id is null$$,
  'every posted line says which movement it became', '0');
select t.expect_value($$select post_room_consumption((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'and posting again posts nothing twice', '0');
select t.expect_refused($$update room_consumption set stock_movement_id = null where category = 'MINIBAR'$$,
  'a posting cannot be undone by hand', 'permission denied');

-- The grant is the first wall. The trigger is the second, for anything
-- that runs with more rights than a signed-in person.
select t.act_as_nobody();
reset role;
select t.expect_refused($$update room_consumption set quantity = 1 where category = 'MINIBAR' and quantity > 0$$,
  'even with table rights a line is not edited', 'correct it with a negative line');
select t.expect_refused($$update room_consumption set stock_movement_id = null, posted_at = null where category = 'MINIBAR' and quantity > 0$$,
  'nor a posting undone outside the posting', 'correct it with a negative line');
select t.expect_refused($$delete from room_consumption where category = 'LINEN'$$,
  'nor a line deleted', 'correct it with a negative line');

select '── what the parent rows do to it ────────────────────────────────';
-- Found by deleting a probe venue: the first draft refused the cascade, so
-- a venue with any room use could not be removed at all.
select t.expect_rows($$delete from housekeeping_tasks where id = 'b0000000-0000-4000-8000-000000215001'$$,
  'a task can still be deleted, and its lines stay', 1);
select t.expect_value($$select count(*)::text from room_consumption where category = 'AMENITY' and task_id is null$$,
  'without the task', '1');
select t.expect_rows($$delete from rooms where room_number = '900'$$,
  'a room that is taken away takes its record with it', 1);
select t.expect_value($$select count(*)::text from room_consumption$$, 'all of it', '0');

rollback;
