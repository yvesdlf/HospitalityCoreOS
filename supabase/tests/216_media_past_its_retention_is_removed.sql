-- ---------------------------------------------------------------------------
-- 0303: a photograph past its venue's retention is removed, the record it
-- was attached to stays, and a line says a file was there
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into lost_property (id, org_id, description, found_on) values
  ('b0000000-0000-4000-8000-000000216001', :'demo', 'T-216 Scarf', venue_today(:'demo') - 1),
  ('b0000000-0000-4000-8000-000000216002', :'demo', 'T-216 Watch', venue_today(:'demo') - 1);
insert into storage.objects (bucket_id, name, metadata)
select 'media', :'demo' || '/LOST_PROPERTY/' || l.id || '/aa11bb22-0000-4000-8000-0000002160' || right(l.id::text, 2) || '.jpg',
       jsonb_build_object('size', 90000, 'mimetype', 'image/jpeg')
  from lost_property l where l.description like 'T-216%';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
insert into attachments (parent_type, parent_id, object_path, file_name, mime_type, kind, byte_size)
select 'LOST_PROPERTY', l.id, o.name, 'photo.jpg', 'image/jpeg', 'IMAGE', 90000
  from lost_property l join storage.objects o on o.name like '%/LOST_PROPERTY/' || l.id || '/%'
 where l.description like 'T-216%';
select t.act_as_nobody();
reset role;
-- The scarf's photo is a day past its retention; the watch's is not due.
update attachments set delete_after = now() - interval '1 day' where parent_id = 'b0000000-0000-4000-8000-000000216001';

select '── the sweep ──────────────────────────────────────────────────────';
select t.expect_value($$select sweep_expired_attachments()::text$$, 'one photo is past its retention', '1');
select t.expect_value($$select count(*)::text from attachments where parent_id = 'b0000000-0000-4000-8000-000000216001'$$,
  'and it is gone', '0');
select t.expect_value($$select count(*)::text from attachments where parent_id = 'b0000000-0000-4000-8000-000000216002'$$,
  'the photo not yet due stays', '1');
select t.expect_value($$select count(*)::text from lost_property where description like 'T-216%'$$,
  'the items themselves stay', '2');
select t.expect_value($$select reason from storage_deletions where path like '%216001/%'$$,
  'the file is queued for deletion from storage, saying why', 'past retention: lost property image');
select t.expect_value($$select file_name || ' ' || uploaded_by_email from attachment_expiries where parent_id = 'b0000000-0000-4000-8000-000000216001'$$,
  'and a line says a file was there, and whose', 'photo.jpg owner@test.local');
select t.expect_value($$select sweep_expired_attachments()::text$$, 'a second sweep finds nothing', '0');

select '── who sees the line, and who may change it ─────────────────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select count(*)::text from attachment_expiries where parent_id = 'b0000000-0000-4000-8000-000000216001'$$,
  'whoever can see the item sees that its photo was removed', '1');
select t.expect_refused($$select sweep_expired_attachments()$$, 'a member cannot run the sweep', 'permission denied');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from attachment_expiries where parent_id = 'b0000000-0000-4000-8000-000000216001'$$,
  'somebody outside the venue does not', '0');
select t.act_as_nobody();
reset role;
select t.expect_refused($$delete from attachment_expiries where parent_id = 'b0000000-0000-4000-8000-000000216001'$$,
  'the line is kept', 'is kept');
select t.expect_value($$select count(*)::text from cron.job where jobname = 'sweep-expired-attachments'$$,
  'and the sweep runs daily', '1');

rollback;
