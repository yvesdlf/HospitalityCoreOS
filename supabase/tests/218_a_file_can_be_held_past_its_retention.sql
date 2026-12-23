-- ---------------------------------------------------------------------------
-- 0305: a record's files can be held past their retention, and only an
-- owner lets them go
-- ---------------------------------------------------------------------------
--   chef@   every section, not an owner
--   staff@  no Housekeeping
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into lost_property (id, org_id, description, found_on) values
  ('b0000000-0000-4000-8000-000000218001', :'demo', 'T-218 Handbag', venue_today(:'demo') - 1),
  ('b0000000-0000-4000-8000-000000218002', :'demo', 'T-218 Umbrella', venue_today(:'demo') - 1);
insert into storage.objects (bucket_id, name, metadata)
select 'media', :'demo' || '/LOST_PROPERTY/' || l.id || '/aa11bb22-0000-4000-8000-0000002180' || right(l.id::text, 2) || '.jpg',
       jsonb_build_object('size', 90000, 'mimetype', 'image/jpeg')
  from lost_property l where l.description like 'T-218%';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
insert into attachments (parent_type, parent_id, object_path, file_name, mime_type, kind, byte_size)
select 'LOST_PROPERTY', l.id, o.name, 'photo.jpg', 'image/jpeg', 'IMAGE', 90000
  from lost_property l join storage.objects o on o.name like '%/LOST_PROPERTY/' || l.id || '/%'
 where l.description like 'T-218%';

select '── placing a hold ─────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select place_record_hold('LOST_PROPERTY', 'b0000000-0000-4000-8000-000000218001', 'guest complaint')$$,
  'somebody without Housekeeping cannot hold a lost item''s photos', '');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select place_record_hold('LOST_PROPERTY', 'b0000000-0000-4000-8000-000000218001', '  ')$$,
  'a hold says why', 'say why');
select t.expect_ok($$select place_record_hold('LOST_PROPERTY', 'b0000000-0000-4000-8000-000000218001', 'Guest says it went to the wrong person')$$,
  'somebody with Housekeeping holds the handbag''s photos');
select t.expect_refused($$select place_record_hold('LOST_PROPERTY', 'b0000000-0000-4000-8000-000000218001', 'again')$$,
  'one open hold per record', 'already held');
select t.expect_value($$select placed_by_email || ': ' || reason from record_holds where parent_id = 'b0000000-0000-4000-8000-000000218001'$$,
  'the hold says who and why', 'chef@test.local: Guest says it went to the wrong person');

select '── the sweep passes it by ─────────────────────────────────────────';
select t.act_as_nobody();
reset role;
update attachments set delete_after = now() - interval '1 day' where parent_id in
  ('b0000000-0000-4000-8000-000000218001', 'b0000000-0000-4000-8000-000000218002');
select t.expect_value($$select sweep_expired_attachments()::text$$, 'only the unheld photo is removed', '1');
select t.expect_value($$select count(*)::text from attachments where parent_id = 'b0000000-0000-4000-8000-000000218001'$$,
  'the held one stays, though past its date', '1');
select t.expect_refused($$update record_holds set released_at = now() where parent_id = 'b0000000-0000-4000-8000-000000218001'$$,
  'a hold is not ended by editing it', 'release it instead');
select t.expect_refused($$delete from record_holds where parent_id = 'b0000000-0000-4000-8000-000000218001'$$,
  'or by deleting it', 'release it instead');

select '── releasing it ───────────────────────────────────────────────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select release_record_hold((select id from record_holds where parent_id = 'b0000000-0000-4000-8000-000000218001'), 'done')$$,
  'somebody who is not an owner cannot release it', 'only an owner');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select release_record_hold((select id from record_holds where parent_id = 'b0000000-0000-4000-8000-000000218001'), '')$$,
  'a release says why', 'say why');
select t.expect_ok($$select release_record_hold((select id from record_holds where parent_id = 'b0000000-0000-4000-8000-000000218001'), 'Guest confirmed it was theirs')$$,
  'an owner releases it, saying why');
select t.expect_value($$select released_by_email || ': ' || release_reason from record_holds where parent_id = 'b0000000-0000-4000-8000-000000218001'$$,
  'and the release is on the record beside the hold', 'owner@test.local: Guest confirmed it was theirs');
select t.act_as_nobody();
reset role;
select t.expect_value($$select sweep_expired_attachments()::text$$, 'the next sweep takes the photo that is now free to go', '1');

rollback;
