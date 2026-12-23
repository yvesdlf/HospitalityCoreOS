-- ---------------------------------------------------------------------------
-- HSK-013 (0300): lost property has a photo, a disposal list from the venue's
-- own hold, and a return needs proof attached to that item
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update organizations set lost_property_hold_days = 30 where id = :'demo';

insert into lost_property (id, org_id, description, found_on) values
  ('b0000000-0000-4000-8000-000000213001', :'demo', 'T-213 Black umbrella', venue_today(:'demo') - 40),
  ('b0000000-0000-4000-8000-000000213002', :'demo', 'T-213 Reading glasses', venue_today(:'demo') - 2),
  ('b0000000-0000-4000-8000-000000213003', :'demo', 'T-213 Phone charger', venue_today(:'demo') - 1);
insert into storage.objects (bucket_id, name, metadata)
select 'media', :'demo' || '/LOST_PROPERTY/' || l.id || '/aa11bb22-0000-4000-8000-0000002130' || right(l.id::text, 2) || '.jpg',
       jsonb_build_object('size', 120000, 'mimetype', 'image/jpeg')
  from lost_property l where l.description like 'T-213%';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── the venue''s hold, and the disposal list ──────────────────────';
select t.expect_value($$select hold_until - found_on from lost_property where description = 'T-213 Reading glasses'$$,
  'an item is held for the venue''s own period, here 30 days', '30');
select t.expect_value($$select string_agg(description || ' +' || days_past_hold, ', ') from lost_property_due where description like 'T-213%'$$,
  'what is past its hold and still held is listed, with how long past', 'T-213 Black umbrella +10');

select '── photographs ───────────────────────────────────────────────────';
select t.expect_rows($$insert into attachments (parent_type, parent_id, object_path, file_name, mime_type, kind, byte_size)
    select 'LOST_PROPERTY', l.id, o.name, 'photo.jpg', 'image/jpeg', 'IMAGE', 120000
      from lost_property l join storage.objects o on o.name like '%/LOST_PROPERTY/' || l.id || '/%'
     where l.description like 'T-213%'$$,
  'each item is photographed', 3);
select t.expect_value($$select (delete_after::date - uploaded_at::date between 364 and 366)::text from attachments
   where parent_id = 'b0000000-0000-4000-8000-000000213002'$$, 'and the photo is kept a year', 'true');

select '── a return needs proof on that item ────────────────────────────';
select t.expect_refused($$update lost_property set status = 'RETURNED', released_to = 'T-213 Ms Guest'
   where description = 'T-213 Reading glasses'$$,
  'a name alone does not return an item', 'needs a photo of the handover');
select t.expect_refused($$update lost_property set status = 'RETURNED', released_to = 'T-213 Ms Guest',
     release_proof_id = (select id from attachments where parent_id = 'b0000000-0000-4000-8000-000000213003')
   where description = 'T-213 Reading glasses'$$,
  'nor does a photo of a different item', 'must be an image attached to that item');
select t.expect_rows($$update lost_property set status = 'RETURNED', released_to = 'T-213 Ms Guest',
     release_proof_id = (select id from attachments where parent_id = 'b0000000-0000-4000-8000-000000213002')
   where description = 'T-213 Reading glasses'$$,
  'the name and a photo or signature on that item return it', 1);
select t.expect_value($$select released_to || ' / ' || released_by_email from lost_property where description = 'T-213 Reading glasses'$$,
  'and the record says who took it and who handed it over', 'T-213 Ms Guest / owner@test.local');
select t.expect_refused($$delete from attachments where parent_id = 'b0000000-0000-4000-8000-000000213002'$$,
  'a member cannot remove the proof by hand', '');

select '── the attachment wiring covers every parent ───────────────────';
select t.act_as_nobody();
reset role;
-- When retention removes the proof, the return stays on record.
delete from attachments where parent_id = 'b0000000-0000-4000-8000-000000213002';
select t.expect_value($$select status || ' / ' || released_to || ' / ' || coalesce(release_proof_id::text, 'proof expired')
   from lost_property where description = 'T-213 Reading glasses'$$,
  'a proof photo past its retention goes; the return stays recorded', 'RETURNED / T-213 Ms Guest / proof expired');
-- Restated in 0300 with LOST_PROPERTY added. A parent missing from any of
-- the three would make its photos unseeable, misfiled or unguarded.
select t.expect_value($$select coalesce(string_agg(v::text, ', ' order by v::text), 'none') from unnest(enum_range(null::attachment_parent)) v
   where attachment_parent_section(v::text) is null$$, 'every parent type has a section', 'none');
select t.expect_value($$select attachment_parent_org('LOST_PROPERTY', 'b0000000-0000-4000-8000-000000213001')::text = (select id::text from organizations where name = 'Demo Kitchen')$$,
  'a lost-property photo is filed under the item''s venue', 'true');
select t.expect_value($$select count(*)::text from unnest(enum_range(null::attachment_parent)) v
   where pg_get_functiondef('public.can_see_attachment(text,uuid)'::regprocedure) not like '%''' || v::text || '''%'
      or pg_get_functiondef('public.attachment_parent_org(text,uuid)'::regprocedure) not like '%''' || v::text || '''%'$$,
  'and every parent type is named in the visibility and venue checks', '0');

rollback;
