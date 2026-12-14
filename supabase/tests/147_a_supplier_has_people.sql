-- ---------------------------------------------------------------------------
-- SUP-001: supplier contacts and documents (0216)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into suppliers (id, org_id, name) values ('b0000000-0000-4000-8000-000000147001', :'demo', 'T147 Fish Co');
insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000147900', 'T-Other 147', 't-other-147');
insert into suppliers (id, org_id, name) values ('b0000000-0000-4000-8000-000000147901', 'b0000000-0000-4000-8000-000000147900', 'Theirs');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_rows($$insert into supplier_contacts (supplier_id, name, role, email, is_primary)
                       values ('b0000000-0000-4000-8000-000000147001', 'Ana', 'Sales rep', 'ana@fish.test', true)$$,
  'a primary contact is added', 1);
select t.expect_value($$select contact_name || ' ' || email from suppliers where id = 'b0000000-0000-4000-8000-000000147001'$$,
  'and copied onto the supplier, where orders read it', 'Ana ana@fish.test');
select t.expect_rows($$insert into supplier_contacts (supplier_id, name, role, phone)
                       values ('b0000000-0000-4000-8000-000000147001', 'Budi', 'Accounts', '+62 21 555')$$,
  'a second, not primary, is added', 1);
select t.expect_value($$select contact_name from suppliers where id = 'b0000000-0000-4000-8000-000000147001'$$,
  'and does not replace the primary', 'Ana');
select t.expect_refused($$insert into supplier_contacts (supplier_id, name, email, is_primary)
                          values ('b0000000-0000-4000-8000-000000147001', 'Citra', 'c@fish.test', true)$$,
  'a second primary is refused', 'supplier_contacts_one_primary');
select t.expect_refused($$insert into supplier_contacts (supplier_id, name) values ('b0000000-0000-4000-8000-000000147001', 'Dewi')$$,
  'a contact with no way to reach them is refused', 'supplier_contacts_reachable');
select t.expect_refused($$insert into supplier_contacts (supplier_id, name, email)
                          values ('b0000000-0000-4000-8000-000000147901', 'Eko', 'e@x.test')$$,
  'another venue''s supplier is refused', 'another organisation');

select t.expect_refused($$insert into supplier_certificates (supplier_id, kind, issued_on, expires_on)
                          values ('b0000000-0000-4000-8000-000000147001', 'HACCP', '2026-06-01', '2026-01-01')$$,
  'a document that expires before it was issued is refused', 'supplier_certificates_dates');
select t.expect_rows($$insert into supplier_certificates (supplier_id, kind, issued_on, expires_on)
                       values ('b0000000-0000-4000-8000-000000147001', 'HACCP', '2026-01-01', '2027-01-01')$$,
  'a valid one is recorded', 1);

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from supplier_contacts$$,
  'somebody without the suppliers section reads no contacts', '0');

rollback;
