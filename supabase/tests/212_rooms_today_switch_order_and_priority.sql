-- ---------------------------------------------------------------------------
-- 0298 (HSK-006, -007, -009, -010): the housekeeping switch, out of order,
-- and today's occupancy and guest flags
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('t.demo', :'demo', false);
set local session_replication_role = replica;
insert into locations (id, org_id, code, name, kind)
values ('b0000000-0000-4000-8000-000000212001', :'demo', 'T212-1', 'T212 room', 'GUEST_ROOM');
insert into rooms (id, org_id, location_id, room_number, state, guest_flags, guest_flags_on)
values ('b0000000-0000-4000-8000-000000212101', :'demo', 'b0000000-0000-4000-8000-000000212001', '2121', 'DIRTY',
        array['VIP'], date '2000-01-01');
set local session_replication_role = origin;

set local role authenticated;
select '── the switch (HSK-006) ─────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select set_venue_module(current_setting('t.demo')::uuid, 'HOUSEKEEPING', false, 'x')$$,
  'only an owner switches housekeeping off', 'only an owner');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select module_enabled(current_setting('t.demo')::uuid, 'HOUSEKEEPING')::text$$, 'it is on unless switched off', 'true');
select t.expect_ok($$select set_venue_module(current_setting('t.demo')::uuid, 'HOUSEKEEPING', false, 'T-212 a restaurant, no rooms')$$,
  'the owner switches it off, with a reason');
select t.expect_refused($$insert into housekeeping_tasks (org_id, room_id, kind, task_date, standard_minutes)
  values (current_setting('t.demo')::uuid, 'b0000000-0000-4000-8000-000000212101', 'DEPARTURE', venue_today(current_setting('t.demo')::uuid), 30)$$,
  'while it is off, no room is given out', 'housekeeping is switched off');
select t.expect_value($$select count(*)::text from rooms where room_number = '2121'$$, 'and the rooms stay', '1');
select t.expect_ok($$select set_venue_module(current_setting('t.demo')::uuid, 'HOUSEKEEPING', true, null)$$, 'switched back on');
select t.expect_rows($$insert into housekeeping_tasks (org_id, room_id, kind, task_date, standard_minutes)
  values (current_setting('t.demo')::uuid, 'b0000000-0000-4000-8000-000000212101', 'DEPARTURE', venue_today(current_setting('t.demo')::uuid), 30)$$,
  'tasks can be made again', 1);
select t.expect_value($$select string_agg(enabled::text || ' by ' || changed_by_email || coalesce(' (' || reason || ')', ''), '; ' order by id)
   from venue_module_events where org_id = current_setting('t.demo')::uuid$$,
  'each change is kept, with who and when',
  'false by owner@test.local (T-212 a restaurant, no rooms); true by owner@test.local');
select t.expect_refused($$delete from venue_module_events$$, 'and the record cannot be wiped', 'permission denied');

select '── out of order or out of service (HSK-007) ─────────────────────';
select t.expect_rows($$update rooms set state = 'OUT_OF_SERVICE', out_of_service_reason = 'T-212 basin cracked', out_of_order = true
   where room_number = '2121'$$, 'a room goes out of order', 1);
select t.expect_value($$select out_of_order::text from housekeeping_board where room_number = '2121'$$, 'the board says out of order', 'true');
select t.expect_rows($$update rooms set state = 'DIRTY' where room_number = '2121'$$, 'it comes back', 1);
select t.expect_value($$select out_of_order::text from rooms where room_number = '2121'$$,
  'and the flag does not outlive the state', 'false');

select '── today''s occupancy and flags (HSK-009, -010) ──────────────────';
select t.expect_value($$select array_to_string(guest_flags, ',') from housekeeping_board where room_number = '2121'$$,
  'a flag set on another day is not shown today', '');
select t.expect_rows($$update rooms set occupancy = 'ARRIVAL', occupancy_set_at = '2000-01-01', occupancy_set_by_email = 'someone@else',
   guest_flags = array['LATE_CHECKOUT', 'VIP', 'VIP'] where room_number = '2121'$$, 'today''s arrival is flagged', 1);
select t.expect_value($$select array_to_string(guest_flags, ',') || ' / ' || (guest_flags_on = venue_today(org_id))::text || ' / '
     || guest_flags_set_by_email from rooms where room_number = '2121'$$,
  'flags are kept once each, for today, by whoever set them', 'LATE_CHECKOUT,VIP / true / owner@test.local');
select t.expect_value($$select array_to_string(guest_flags, ',') from housekeeping_board where room_number = '2121'$$,
  'and the board shows them', 'LATE_CHECKOUT,VIP');
select t.expect_value($$select occupancy_set_by_email || ' / ' || (occupancy_set_at > now() - interval '1 minute')::text
   from rooms where room_number = '2121'$$,
  'the occupancy stamp is the database''s, not what the browser sent', 'owner@test.local / true');
select t.expect_rows($$update rooms set note = 'T-212', occupancy_set_at = '2000-01-01' where room_number = '2121'$$, 'an unrelated edit', 1);
select t.expect_value($$select (occupancy_set_at > now() - interval '1 minute')::text from rooms where room_number = '2121'$$,
  'cannot back-date the occupancy stamp', 'true');
select t.expect_refused($$update rooms set guest_flags = array['HONEYMOON'] where room_number = '2121'$$,
  'only the flags the board knows', 'rooms_guest_flags_known');

rollback;
