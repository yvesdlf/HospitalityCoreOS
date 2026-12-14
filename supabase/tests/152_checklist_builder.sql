-- ---------------------------------------------------------------------------
-- NOT-005: a form is checked when saved; a photo or signature is a picture
-- (0222, 0223)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── the form is checked when saved' as "──";
select t.expect_rows($$insert into checklist_forms (id, title, items) values ('b0000000-0000-4000-8000-000000152001', 'T152 Closing',
  '[{"key":"door","label":"Photograph the locked door","type":"photo","required":true},
    {"key":"sign","label":"Sign off","type":"signature","required":true},
    {"key":"fridge","label":"Walk-in temperature","type":"temperature","max":5,"required":true},
    {"key":"area","label":"Which area","type":"choice","options":["Kitchen","Bar"]}]')$$,
  'a form with photo, signature, temperature and choice items saves', 1);
select t.expect_refused($$insert into checklist_forms (title, items) values ('T152 bad', '[{"key":"a","label":"A","type":"smell"}]')$$,
  'an unknown item type is refused', 'unknown type');
select t.expect_refused($$insert into checklist_forms (title, items) values ('T152 bad', '[{"key":"a","label":"A","type":"text"},{"key":"a","label":"B","type":"text"}]')$$,
  'two items with one key are refused', 'share the key');
select t.expect_refused($$insert into checklist_forms (title, items) values ('T152 bad', '[{"key":"a","label":"A","type":"choice","options":["Only"]}]')$$,
  'a choice with one option is refused', 'fewer than two options');
select t.expect_refused($$insert into checklist_forms (title, items) values ('T152 bad', '[{"key":"a","label":"A","type":"temperature","min":8,"max":5}]')$$,
  'a range the wrong way round is refused', 'above its highest');
select t.expect_refused($$update checklist_forms set items = '[{"key":"a","type":"text"}]' where id = 'b0000000-0000-4000-8000-000000152001'$$,
  'and so is an edit that leaves a question unworded', 'no question');

select '── a photo answer is a picture of this run' as "──";
select t.expect_rows($$insert into checklist_runs (id, form_id) values ('b0000000-0000-4000-8000-000000152010', 'b0000000-0000-4000-8000-000000152001')$$,
  'a run starts', 1);
select t.expect_refused($$insert into checklist_answers (run_id, item_key, value) values ('b0000000-0000-4000-8000-000000152010', 'door', 'done')$$,
  'typing "done" for a photograph is refused', 'needs a picture, not text');
select t.expect_refused($$insert into checklist_answers (run_id, item_key, value) values ('b0000000-0000-4000-8000-000000152010', 'door', 'b0000000-0000-4000-8000-0000001520ff')$$,
  'so is the id of a picture that is not on this run', 'attached to this run');

reset role;
insert into storage.objects (bucket_id, name, metadata) values
  ('media', :'demo' || '/CHECKLIST_RUN/b0000000-0000-4000-8000-000000152010/aa11bb22-0000-4000-8000-000000152020.jpg',
   jsonb_build_object('size', 2000, 'mimetype', 'image/jpeg'));
insert into attachments (id, org_id, parent_type, parent_id, object_path, file_name, mime_type, kind, byte_size)
values ('b0000000-0000-4000-8000-000000152020', :'demo', 'CHECKLIST_RUN', 'b0000000-0000-4000-8000-000000152010',
        :'demo' || '/CHECKLIST_RUN/b0000000-0000-4000-8000-000000152010/aa11bb22-0000-4000-8000-000000152020.jpg',
        'door.jpg', 'image/jpeg', 'IMAGE', 2000);
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_rows($$insert into checklist_answers (run_id, item_key, value) values ('b0000000-0000-4000-8000-000000152010', 'door', 'b0000000-0000-4000-8000-000000152020')$$,
  'the photograph taken on this run answers it', 1);
select t.expect_value($$select passed::text from checklist_answers where run_id = 'b0000000-0000-4000-8000-000000152010' and item_key = 'door'$$,
  'and passes', 'true');
select t.expect_value($$select public.can_attach_to('CHECKLIST_RUN', 'b0000000-0000-4000-8000-000000152010')::text$$,
  'whoever can fill in the checklist can photograph for it', 'true');
select t.expect_value($$select count(*)::text from attachment_retention where parent_type = 'CHECKLIST_RUN'$$,
  'checklist photographs have a retention period', '2');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select public.can_attach_to('CHECKLIST_RUN', 'b0000000-0000-4000-8000-000000152010')::text$$,
  'somebody without hygiene cannot', 'false');

rollback;
