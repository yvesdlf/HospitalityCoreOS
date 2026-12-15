-- ---------------------------------------------------------------------------
-- INC-003: photographs on an incident see what the incident sees (0250)
-- ---------------------------------------------------------------------------
--   chef@   every section
--   staff@  employee T-5, Hygiene write, no People
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as me from employees where employee_number = 'T-5' and org_id = :'demo' \gset
select id as other from employees where employee_number = 'T-1' and org_id = :'demo' \gset
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'HYGIENE' and business_unit_id is null;

insert into incidents (id, org_id, kind, severity, summary, employee_id) values
  ('b0000000-0000-4000-8000-000000173001', :'demo', 'GUEST_COMPLAINT', 'LOW', 'T-173 Cold soup', null),
  ('b0000000-0000-4000-8000-000000173002', :'demo', 'INJURY', 'MODERATE', 'T-173 Cut on the mandoline', :'other'),
  ('b0000000-0000-4000-8000-000000173003', :'demo', 'INJURY', 'LOW', 'T-173 Slipped by the dish pit', :'me');
insert into storage.objects (bucket_id, name, metadata)
select 'media', :'demo' || '/INCIDENT/' || i.id || '/aa11bb22-0000-4000-8000-0000001730' || right(i.id::text, 2) || '.jpg',
       jsonb_build_object('size', 240000, 'mimetype', 'image/jpeg')
  from incidents i where i.summary like 'T-173%';

set local role authenticated;

select '── adding photographs ────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into attachments (parent_type, parent_id, object_path, file_name, mime_type, kind, byte_size)
    select 'INCIDENT', i.id, o.name, 'photo.jpg', 'image/jpeg', 'IMAGE', 240000
      from incidents i join storage.objects o on o.name like '%/INCIDENT/' || i.id || '/%'
     where i.summary like 'T-173%' and i.employee_id is distinct from (select id from employees where employee_number = 'T-5' and org_id = i.org_id)$$,
  'somebody with Hygiene and People attaches to a complaint and an injury', 2);
select t.expect_value($$select (delete_after::date - uploaded_at::date between 2189 and 2191)::text from attachments
   where parent_id = 'b0000000-0000-4000-8000-000000173001'$$,
  'and the photograph is kept six years', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$insert into attachments (parent_type, parent_id, object_path, file_name, mime_type, kind, byte_size)
    select 'INCIDENT', i.id, o.name, 'photo.jpg', 'image/jpeg', 'IMAGE', 240000
      from incidents i join storage.objects o on o.name like '%/INCIDENT/' || i.id || '/%'
     where i.id = 'b0000000-0000-4000-8000-000000173003'$$,
  'the person an injury happened to can photograph it', 1);
select t.expect_refused($$insert into attachments (parent_type, parent_id, object_path, file_name, mime_type, kind, byte_size)
    values ('INCIDENT', 'b0000000-0000-4000-8000-000000173002',
            (select id from organizations where name = 'Demo Kitchen') || '/INCIDENT/b0000000-0000-4000-8000-000000173002/aa11bb22-0000-4000-8000-000000173002.jpg',
            'photo.jpg', 'image/jpeg', 'IMAGE', 240000)$$,
  'but not somebody else''s injury, which they cannot see', 'row-level security');

select '── seeing them ───────────────────────────────────────────────────';
select t.expect_value($$select string_agg(i.summary, ', ' order by i.summary) from attachments a join incidents i on i.id = a.parent_id
   where a.parent_type = 'INCIDENT' and i.summary like 'T-173%'$$,
  'without People, the complaint''s photo and their own injury''s, not another person''s injury',
  'T-173 Cold soup, T-173 Slipped by the dish pit');
select t.expect_value($$select count(*)::text from storage.objects
   where bucket_id = 'media' and name like '%/INCIDENT/b0000000-0000-4000-8000-000000173002/%'$$,
  'nor can they fetch the file of another person''s injury from storage', '0');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from attachments where parent_type = 'INCIDENT'$$,
  'somebody with neither section sees none', '0');

rollback;
