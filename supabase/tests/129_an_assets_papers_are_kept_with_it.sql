-- ---------------------------------------------------------------------------
-- AST-004: an asset's documents, filed in its folder, read through
-- maintenance, kept, and told before they run out (0195, 0196)
-- ---------------------------------------------------------------------------
--   chef@    maintenance WRITE (fixtures: every section)
--   nobody@  every section NONE
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-129', true);
\set demo '(select id from organizations where name = ''Demo Kitchen'')'
delete from notifications where kind = 'DOCUMENT_EXPIRING';
delete from asset_documents;

insert into assets (id, org_id, code, name, status) values
  ('b0000000-0000-4000-8000-000000129001', :demo, 'T-129a', 'T-Gas range', 'IN_SERVICE'),
  ('b0000000-0000-4000-8000-000000129002', :demo, 'T-129b', 'T-Extinguisher', 'IN_SERVICE');
create temp table p129 as select (select id from organizations where name = 'Demo Kitchen')::text || '/b0000000-0000-4000-8000-000000129001/' as dir;
grant select on p129 to authenticated;

select '── the file goes in the asset''s folder, by maintenance ──────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_rows($$insert into storage.objects (bucket_id, name) select 'asset-documents', dir || 'gas-cert-2026.pdf' from p129$$,
  'somebody with maintenance stores a file', 1);
insert into asset_documents (asset_id, kind, title, object_path, file_name, expires_on)
select 'b0000000-0000-4000-8000-000000129001', 'CERTIFICATE', 'Gas safety certificate', dir || 'gas-cert-2026.pdf', 'gas-cert-2026.pdf', current_date + 20 from p129;
select t.expect_value($$select uploaded_by_email || ' ' || (org_id = (select id from organizations where name = 'Demo Kitchen'))
                          from asset_documents where file_name = 'gas-cert-2026.pdf'$$,
  'filed under the asset''s venue, signed by whoever filed it', 'chef@test.local true');
select t.expect_refused($$insert into asset_documents (asset_id, kind, title, object_path, file_name)
                          select 'b0000000-0000-4000-8000-000000129002', 'MANUAL', 'Manual', dir || 'range-manual.pdf', 'x.pdf' from p129$$,
  'a row cannot point at another asset''s file', 'this asset''s folder');
select t.expect_refused($$update asset_documents set object_path = 'elsewhere/x.pdf' where file_name = 'gas-cert-2026.pdf'$$,
  'nor be moved to another file afterwards', 'permission denied');
select t.expect_rows($$update asset_documents set expires_on = current_date + 21 where file_name = 'gas-cert-2026.pdf'$$,
  'a mistyped expiry is corrected', 1);
select t.expect_refused($$delete from asset_documents where file_name = 'gas-cert-2026.pdf'$$,
  'and a document is not deleted: last year''s certificate is evidence', 'permission denied');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_value($$select count(*)::text from asset_documents$$, 'without maintenance, the register is not readable', '0');
select t.expect_value($$select count(*)::text from storage.objects where bucket_id = 'asset-documents'$$,
  'nor the files, so no link can be signed for them', '0');
select t.expect_refused($$insert into storage.objects (bucket_id, name) select 'asset-documents', dir || 'mine.pdf' from p129$$,
  'nor written', 'row-level security');

select '── told before it runs out, and quiet once renewed ──────────────';

reset role;
select t.act_as_nobody();
insert into asset_documents (asset_id, kind, title, object_path, file_name, expires_on)
select 'b0000000-0000-4000-8000-000000129002', 'CERTIFICATE', 'Annual service',
       (select id from organizations where name = 'Demo Kitchen')::text || '/b0000000-0000-4000-8000-000000129002/svc.pdf', 'svc.pdf', current_date + 5;
insert into asset_documents (asset_id, kind, title, object_path, file_name, expires_on)
select 'b0000000-0000-4000-8000-000000129002', 'CERTIFICATE', 'Annual service',
       (select id from organizations where name = 'Demo Kitchen')::text || '/b0000000-0000-4000-8000-000000129002/svc-new.pdf', 'svc-new.pdf', current_date + 370;

select t.expect_value($$select chase_document_expiries()::text$$,
  'the gas certificate at 21 days is told; the service renewed beside its old one is not', '1');
select t.expect_value($$select subject || ' > ' || audience_role from notifications where kind = 'DOCUMENT_EXPIRING'$$,
  'to the duty manager, naming the document and the asset',
  'Gas safety certificate for T-Gas range expires in 21 days > ADMIN');
select t.expect_value($$select chase_document_expiries()::text$$, 'and once', '0');
select t.expect_value($$select notification_section('DOCUMENT_EXPIRING')$$, 'filed with maintenance', 'MAINTENANCE');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_refused($$select chase_document_expiries()$$, 'the timer''s, not a member''s', 'permission denied');

rollback;
