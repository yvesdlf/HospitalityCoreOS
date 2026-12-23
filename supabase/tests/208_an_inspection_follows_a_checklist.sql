-- ---------------------------------------------------------------------------
-- HSK-004: an inspection follows a versioned checklist, and what fails
-- becomes work (0292)
-- ---------------------------------------------------------------------------
-- chef@ inspects with Housekeeping write and no Maintenance access, so the
-- work order raised for a broken lamp is the system's doing, not theirs.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into locations (id, org_id, code, name, kind) values
  ('b0000000-0000-4000-8000-000002080001', :'demo', 'T208-R1', 'T208 room', 'GUEST_ROOM');
insert into rooms (id, org_id, location_id, room_type_id, room_number, state, occupancy)
select 'b0000000-0000-4000-8000-000002080010', :'demo', 'b0000000-0000-4000-8000-000002080001',
       (select id from room_types where org_id = :'demo' order by code limit 1), '2081', 'CLEAN', 'VACANT';
insert into housekeeping_tasks (id, org_id, room_id, kind, standard_minutes, status) values
  ('b0000000-0000-4000-8000-000002080020', :'demo', 'b0000000-0000-4000-8000-000002080010', 'DEPARTURE', 30, 'DONE');
update member_access set level = 'NONE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000002' and section_code = 'MAINTENANCE';
insert into member_access (org_id, user_id, section_code, level)
select :'demo', 'a0000000-0000-0000-0000-000000000002', 'MAINTENANCE', 'NONE'
 where not exists (select 1 from member_access where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000002'
                   and section_code = 'MAINTENANCE' and business_unit_id is null);

select '── a venue starts with a checklist ───────────────────────────────';
select t.expect_value($$select name || ' v' || version || ', ' || jsonb_array_length(items) || ' items' from housekeeping_checklists
   where org_id = (select id from organizations where name = 'Demo Kitchen') and active$$,
  'every venue has a starting room inspection checklist', 'Room inspection v1, 8 items');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select has_table_privilege('authenticated', 'work_orders', 'INSERT')::text || ':' ||
     can_write_section('MAINTENANCE', (select id from organizations where name = 'Demo Kitchen'))::text$$,
  'the inspector cannot raise maintenance work themselves', 'true:false');

select '── versions ──────────────────────────────────────────────────────';
select t.expect_refused($$update housekeeping_checklists set items = '[]' where name = 'Room inspection'$$,
  'a checklist is not edited in place', 'permission denied');
select t.expect_ok($$select save_housekeeping_checklist((select id from organizations where name = 'Demo Kitchen'),
    (select family_id from housekeeping_checklists where name = 'Room inspection' and active), 'Room inspection', null,
    '[{"key":"bed","label":"Bed made","critical":true},{"key":"lamp","label":"Lamps work","maintenance":true},{"key":"bins","label":"Bins emptied"}]')$$,
  'a change saves a new version');
select t.expect_value($$select string_agg(version || ':' || active, ' ' order by version) from housekeeping_checklists where name = 'Room inspection'$$,
  'and retires the old one, which is kept', '1:false 2:true');
select t.expect_refused($$select save_housekeeping_checklist((select id from organizations where name = 'Demo Kitchen'), null, 'Bad', null,
    '[{"key":"a","label":"A"},{"key":"a","label":"Again"}]')$$,
  'two items cannot share a key', 'same key');

select '── answering it ──────────────────────────────────────────────────';
select t.expect_refused($$insert into housekeeping_inspections (org_id, task_id, passed, checklist_id, answers)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000002080020', true,
            (select id from housekeeping_checklists where name = 'Room inspection' and active),
            '{"bed":{"passed":true},"lamp":{"passed":true}}')$$,
  'every item is answered', 'answer every item');
select t.expect_ok($$select save_housekeeping_checklist((select id from organizations where name = 'Demo Kitchen'), null, 'T208 other type',
    (select id from room_types where org_id = (select id from organizations where name = 'Demo Kitchen')
      and id <> (select room_type_id from rooms where room_number = '2081') limit 1),
    '[{"key":"x","label":"X"}]')$$, 'a checklist for another room type exists');
select t.expect_refused($$insert into housekeeping_inspections (org_id, task_id, passed, checklist_id, answers)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000002080020', true,
            (select id from housekeeping_checklists where name = 'T208 other type'), '{"x":{"passed":true}}')$$,
  'a room is not inspected against another type''s checklist', 'another type of room');
select t.expect_refused($$insert into housekeeping_inspections (org_id, task_id, passed, checklist_id, answers)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000002080020', true,
            (select id from housekeeping_checklists where name = 'Room inspection' and version = 1),
            '{}')$$,
  'not against a version that has been replaced', 'has been replaced');
select t.expect_refused($$insert into housekeeping_inspections (org_id, task_id, passed, checklist_id, answers)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000002080020', true,
            (select id from housekeeping_checklists where name = 'Room inspection' and active),
            '{"bed":{"passed":false},"lamp":{"passed":true},"bins":{"passed":true}}')$$,
  'a room with a critical item failed cannot pass', 'cannot pass');

select t.expect_ok($$insert into housekeeping_inspections (org_id, task_id, passed, score, checklist_id, answers)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000002080020', false, 99,
            (select id from housekeeping_checklists where name = 'Room inspection' and active),
            '{"bed":{"passed":false,"note":"stain on the sheet"},"lamp":{"passed":false,"note":"bedside lamp dead"},"bins":{"passed":true}}')$$,
  'a failing inspection is recorded');

select '── what fails becomes work ───────────────────────────────────────';
reset role;
select t.expect_value($$select score || ' v' || checklist_version || ' | ' || findings from housekeeping_inspections
   where task_id = 'b0000000-0000-4000-8000-000002080020'$$,
  'the score comes from the answers, not what was typed, and the findings from what failed',
  '33 v2 | Failed: Bed made: stain on the sheet; Lamps work: bedside lamp dead');
select t.expect_value($$select h.kind || ' ' || h.status || ' ' || (h.task_date = current_date) || ' ' || coalesce(h.assigned_to::text, 'unassigned')
   from housekeeping_inspections i join housekeeping_tasks h on h.id = i.follow_up_task_id
  where i.task_id = 'b0000000-0000-4000-8000-000002080020'$$,
  'the room gets a new cleaning task for today', 'DEPARTURE PENDING true unassigned');
select t.expect_value($$select w.title || ' | ' || w.source || ' | ' || w.raised_by_email || ' | ' || coalesce(w.detail, '')
   from housekeeping_inspections i join work_orders w on w.id = any (i.work_order_ids)
  where i.task_id = 'b0000000-0000-4000-8000-000002080020'$$,
  'and the dead lamp is a work order raised in the inspector''s name, though they have no Maintenance access',
  'Room 2081: Lamps work | INSPECTION | chef@test.local | bedside lamp dead');
select t.expect_value($$select coalesce(current_setting('request.jwt.claims', true), '') like '%chef@test.local%'$$,
  'and the inspector''s own session is put back afterwards', 'true');
select t.expect_value($$select jsonb_array_length(items_at_the_time)::text from housekeeping_inspections
   where task_id = 'b0000000-0000-4000-8000-000002080020'$$,
  'the inspection keeps the items it was answered against', '3');

rollback;
