-- ---------------------------------------------------------------------------
-- DOC-001/002: documents on a supplier, product or recipe follow the record (0262)
-- ---------------------------------------------------------------------------
--   chef@      every section WRITE, and the kitchen's approver here
--   nobody@    member, every section NONE
--   outsider@  owner of a venue of their own, with a supplier of their own
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as sup from suppliers where org_id = :'demo' order by name limit 1 \gset
select id as prod from products where org_id = :'demo' order by name limit 1 \gset
select set_config('t.sup', :'sup', false), set_config('t.prod', :'prod', false), set_config('t.demo', :'demo', false);
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;
insert into auth.users (id, email, instance_id, aud, role) values
  ('b0000000-0000-0000-0000-000000183001', 'outsider@test.local', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
select m.organization_id as theirs from organization_members m where m.user_id = 'b0000000-0000-0000-0000-000000183001' \gset
insert into suppliers (id, org_id, name) values ('b0000000-0000-4000-8000-000000183101', :'theirs', 'T-183 their supplier');
insert into storage.objects (bucket_id, name, metadata) values
  ('documents', :'demo' || '/SUPPLIER/' || :'sup' || '/cert.pdf', '{"size": 1000, "mimetype": "application/pdf"}'),
  ('documents', :'demo' || '/PRODUCT/' || :'prod' || '/spec.pdf', '{"size": 1000, "mimetype": "application/pdf"}'),
  ('documents', :'theirs' || '/SUPPLIER/b0000000-0000-4000-8000-000000183101/theirs.pdf', '{"size": 1000, "mimetype": "application/pdf"}');

set local role authenticated;

select '── filing ────────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into documents (parent_type, parent_id, kind, title, object_path, file_name, expires_on)
    values ('SUPPLIER', current_setting('t.sup')::uuid, 'CERTIFICATE', 'BRC certificate',
            current_setting('t.demo') || '/SUPPLIER/' || current_setting('t.sup') || '/cert.pdf', 'cert.pdf', current_date + 20)$$,
  'a certificate is filed on a supplier', 1);
select t.expect_rows($$insert into documents (parent_type, parent_id, kind, title, object_path, file_name)
    values ('PRODUCT', current_setting('t.prod')::uuid, 'SPECIFICATION', 'Spec sheet',
            current_setting('t.demo') || '/PRODUCT/' || current_setting('t.prod') || '/spec.pdf', 'spec.pdf')$$,
  'and a specification on a product', 1);
select t.expect_value($$select uploaded_by_email || ':' || (org_id = current_setting('t.demo')::uuid) from documents where title = 'BRC certificate'$$,
  'signed by whoever filed it, at the parent''s venue', 'chef@test.local:true');
select t.expect_refused($$insert into documents (parent_type, parent_id, kind, title, object_path, file_name)
    values ('SUPPLIER', current_setting('t.sup')::uuid, 'OTHER', 'x', current_setting('t.demo') || '/SUPPLIER/' || current_setting('t.sup') || '/nothing.pdf', 'x.pdf')$$,
  'a row needs its file uploaded first', 'no file at');
select t.expect_refused($$insert into documents (parent_type, parent_id, kind, title, object_path, file_name)
    values ('SUPPLIER', 'b0000000-0000-4000-8000-000000183101', 'OTHER', 'x',
            (select organization_id from organization_members where user_id = 'b0000000-0000-0000-0000-000000183001') || '/SUPPLIER/b0000000-0000-4000-8000-000000183101/theirs.pdf', 'x.pdf')$$,
  'nobody files on another venue''s supplier', 'edit access');

select '── who sees it: whoever sees the record ──────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from documents$$,
  'a member sees the venue''s suppliers and products, so sees their documents', '2');
select t.expect_value($$select count(*)::text from storage.objects where bucket_id = 'documents' and name like current_setting('t.demo') || '/%'$$,
  'and their files', '2');
select t.expect_refused($$insert into documents (parent_type, parent_id, kind, title, object_path, file_name)
    values ('PRODUCT', current_setting('t.prod')::uuid, 'OTHER', 'x', current_setting('t.demo') || '/PRODUCT/' || current_setting('t.prod') || '/spec.pdf', 'y.pdf')$$,
  'but filing needs write on the record''s section', 'edit access');
select t.act_as('b0000000-0000-0000-0000-000000183001', 'outsider@test.local');
select t.expect_value($$select count(*)::text from documents$$,
  'somebody from another venue sees none of them', '0');
select t.expect_value($$select count(*)::text from storage.objects where bucket_id = 'documents' and name like current_setting('t.demo') || '/%'$$,
  'nor their files', '0');

select '── changing one ──────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$update documents set file_name = 'other.pdf' where title = 'BRC certificate'$$,
  'the file itself is not swapped', 'permission denied');
select t.expect_rows($$update documents set expires_on = current_date + 200 where title = 'BRC certificate'$$,
  'the executive chef corrects the expiry date', 1);
select t.expect_value($$select changed_by_email || ':' || (changed_at is not null) from documents where title = 'BRC certificate'$$,
  'and the change is stamped', 'chef@test.local:true');
reset role;
select set_config('hcos.change_reason', 'T-183', true);
update member_access set level = 'WRITE' where user_id = 'a0000000-0000-0000-0000-000000000003' and section_code = 'SUPPLIERS' and org_id = :'demo';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$update documents set expires_on = current_date where title = 'BRC certificate'$$,
  'Suppliers write alone does not change a filed document', 'executive chef');

select '── running out ───────────────────────────────────────────────────';
reset role;
set local session_replication_role = replica;
update documents set expires_on = current_date + 20 where title = 'BRC certificate';
set local session_replication_role = origin;
select t.expect_value($$select public.chase_record_document_expiries()::text$$, 'a certificate running out in 20 days is told', '1');
select t.expect_value($$select public.chase_record_document_expiries()::text$$, 'once', '0');
select t.expect_value($$select kind::text from notifications where entity_type = 'documents' order by created_at desc limit 1$$,
  'filed as a supplier document', 'SUPPLIER_DOCUMENT_EXPIRING');

rollback;
