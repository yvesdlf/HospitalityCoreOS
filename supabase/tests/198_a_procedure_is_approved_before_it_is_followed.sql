-- ---------------------------------------------------------------------------
-- DOC-003: SOP versions, approval by someone else, frozen once approved (0280)
--   staff@  Hygiene write: writes the procedure
--   chef@   the kitchen's named approver
--   owner@  an owner, but not the kitchen approver once one is named
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
reset role;
delete from department_approvers a using departments d where d.id = a.department_id and d.code = 'KITCHEN' and a.org_id = :'demo';
insert into department_approvers (org_id, department_id, approver_email, business_unit_id)
select :'demo', d.id, 'chef@test.local', d.id from departments d where d.code = 'KITCHEN' and d.org_id = :'demo';
create temp view t198 as select v.version_no, v.status, v.body from sop_versions v join sops s on s.id = v.sop_id where s.code = 'T198-COOL';
grant select on t198 to authenticated;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select set_section_access('a0000000-0000-0000-0000-000000000004', 'HYGIENE', 'WRITE', null::uuid, 'T198 the cook writes procedures');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
insert into sops (id, org_id, section_code, code, title, critical)
values ('e0000000-0000-4000-8000-000000198001', :'demo', 'HYGIENE', 'T198-COOL', 'Cooling cooked rice', true);
insert into sop_versions (id, sop_id, body, version_no, status)
values ('e0000000-0000-4000-8000-000000198011', 'e0000000-0000-4000-8000-000000198001', 'Spread on trays.', 99, 'APPROVED');

select '── a draft is the database''s, whatever the caller sends ─────────';
select t.expect_value($$select version_no || ':' || status from t198$$, 'version 1, a draft, not the 99 and APPROVED asked for', '1:DRAFT');
select t.expect_rows($$update sop_versions set body = 'Spread on trays; below 5 °C within 2 hours.' where id = 'e0000000-0000-4000-8000-000000198011'$$,
  'the author edits the draft', 1);
select t.expect_refused($$update sop_versions set status = 'APPROVED' where id = 'e0000000-0000-4000-8000-000000198011'$$,
  'and cannot approve it by writing the status', 'permission denied');
select t.expect_refused($$insert into sop_versions (sop_id, body) values ('e0000000-0000-4000-8000-000000198001', 'A second draft')$$,
  'one draft at a time', 'duplicate key');

select '── sent for approval; the author cannot approve it ──────────────';
select t.expect_ok($$select submit_sop_version('e0000000-0000-4000-8000-000000198011')$$, 'the cook sends it');
select t.expect_rows($$update sop_versions set body = 'changed after sending' where id = 'e0000000-0000-4000-8000-000000198011'$$,
  'a version waiting for approval cannot be edited', 0);
select t.expect_refused($$select decide_sop_version('e0000000-0000-4000-8000-000000198011', true)$$,
  'the cook cannot approve their own', 'executive chef');
reset role;
select t.expect_value($$select string_agg(u.email, ' ') from notifications n join auth.users u on u.id = n.audience_user_id
    where n.kind = 'SOP_SUBMITTED' and n.entity_id = 'e0000000-0000-4000-8000-000000198001'$$,
  'the executive chef is told it is waiting, and nobody else', 'chef@test.local');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select decide_sop_version('e0000000-0000-4000-8000-000000198011', true)$$,
  'an owner is not the kitchen approver once one is named', 'executive chef');

select '── sent back with a reason, then approved ───────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select decide_sop_version('e0000000-0000-4000-8000-000000198011', false, ' ')$$,
  'sending back needs a reason', 'say what needs changing');
select t.expect_ok($$select decide_sop_version('e0000000-0000-4000-8000-000000198011', false, 'Add the probe check')$$, 'the chef sends it back');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$update sop_versions set body = body || ' Probe the centre.' where id = 'e0000000-0000-4000-8000-000000198011'$$,
  'back to a draft the cook can edit', 1);
select t.expect_ok($$select submit_sop_version('e0000000-0000-4000-8000-000000198011')$$, 'and sends again');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$select decide_sop_version('e0000000-0000-4000-8000-000000198011', true)$$, 'the chef approves');
reset role;
select t.expect_value($$select string_agg(n.subject, '; ' order by n.created_at) from notifications n
    where n.kind = 'SOP_DECIDED' and n.entity_id = 'e0000000-0000-4000-8000-000000198001'$$,
  'the cook hears each answer', 'Cooling cooked rice v1 was sent back; Cooling cooked rice v1 was approved');

select '── approved is frozen; the next version supersedes it ───────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$update sop_versions set body = 'rewritten' where id = 'e0000000-0000-4000-8000-000000198011'$$,
  'an approved version is not edited', 0);
insert into sop_versions (id, sop_id, body) values ('e0000000-0000-4000-8000-000000198012', 'e0000000-0000-4000-8000-000000198001', 'Version two.');
select submit_sop_version('e0000000-0000-4000-8000-000000198012');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select decide_sop_version('e0000000-0000-4000-8000-000000198012', true);
select t.expect_value($$select string_agg(version_no || ':' || status, ' ' order by version_no) from t198$$,
  'both kept: the old one superseded, the new one approved', '1:SUPERSEDED 2:APPROVED');

select '── acknowledgements are of an approved version, by oneself ──────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_ok($$insert into sop_acknowledgements (version_id, user_id) values ('e0000000-0000-4000-8000-000000198012', 'a0000000-0000-0000-0000-000000000001')$$,
  'the cook acknowledges version 2');
select t.expect_value($$select user_email from sop_acknowledgements where version_id = 'e0000000-0000-4000-8000-000000198012'$$,
  'as themselves, not as whoever they named', 'staff@test.local');
select '── the approver cannot approve a version they wrote ────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into sop_versions (id, sop_id, body) values ('e0000000-0000-4000-8000-000000198013', 'e0000000-0000-4000-8000-000000198001', 'Draft three, by the chef.');
select submit_sop_version('e0000000-0000-4000-8000-000000198013');
select t.expect_refused($$select decide_sop_version('e0000000-0000-4000-8000-000000198013', true)$$,
  'the executive chef cannot approve their own version', 'wrote, last edited or sent');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$insert into sop_acknowledgements (version_id) values ('e0000000-0000-4000-8000-000000198013')$$,
  'a version not yet approved cannot be acknowledged', 'row-level security');

select '── issuing to staff: People write, an approved version, once ────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select set_section_access('a0000000-0000-0000-0000-000000000004', 'PEOPLE', 'READ', null::uuid, 'T198 the cook reads People only');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select issue_sop_to_staff('e0000000-0000-4000-8000-000000198012')$$,
  'the cook cannot issue to staff without People write', 'edit access to People');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select issue_sop_to_staff('e0000000-0000-4000-8000-000000198013')$$,
  'a version waiting for approval is not issued', 'only the approved version');
select t.expect_ok($$select issue_sop_to_staff('e0000000-0000-4000-8000-000000198012')$$, 'the chef issues version 2');
reset role;
select t.expect_value($$select (select count(*) from staff_document_recipients r join sop_versions v on v.staff_document_id = r.document_id
    where v.id = 'e0000000-0000-4000-8000-000000198012')
  = (select count(*) from employees e where e.org_id = (select org_id from sops where code = 'T198-COOL') and e.employment_status::text in ('PROBATION','ACTIVE','NOTICE'))
  and (select count(*) from staff_document_recipients r join sop_versions v on v.staff_document_id = r.document_id
    where v.id = 'e0000000-0000-4000-8000-000000198012') > 0$$,
  'every current employee is a recipient', 'true');
select t.expect_value($$select d.kind || ':' || d.requires_acknowledgement || ':' || d.title from staff_documents d join sop_versions v on v.staff_document_id = d.id
    where v.id = 'e0000000-0000-4000-8000-000000198012'$$,
  'as a policy to acknowledge, named by code and version', 'POLICY:true:T198-COOL v2: Cooling cooked rice');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select (issue_sop_to_staff('e0000000-0000-4000-8000-000000198012')
    = (select staff_document_id from sop_versions where id = 'e0000000-0000-4000-8000-000000198012'))::text$$,
  'issuing again returns the same document', 'true');

select '── whoever edited or sent a version does not approve it ────────';
-- A housekeeping procedure: approved by an admin. The owner sends the cook's
-- draft back, rewrites it, and the cook sends the rewrite.
select set_section_access('a0000000-0000-0000-0000-000000000004', 'HOUSEKEEPING', 'WRITE', null::uuid, 'T198 the cook writes housekeeping');
select set_section_access('a0000000-0000-0000-0000-000000000004', 'HYGIENE', 'NONE', null::uuid, 'T198 the cook loses Hygiene');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
insert into sops (id, org_id, section_code, code, title)
values ('e0000000-0000-4000-8000-000000198002', :'demo', 'HOUSEKEEPING', 'T198-BED', 'Stripping a bed');
insert into sop_versions (id, sop_id, body) values ('e0000000-0000-4000-8000-000000198021', 'e0000000-0000-4000-8000-000000198002', 'Linen to the cage.');
select submit_sop_version('e0000000-0000-4000-8000-000000198021');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select decide_sop_version('e0000000-0000-4000-8000-000000198021', false, 'Gloves first');
select t.expect_rows($$update sop_versions set body = 'Gloves on. Linen to the cage.' where id = 'e0000000-0000-4000-8000-000000198021'$$,
  'the owner rewrites the draft', 1);
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select submit_sop_version('e0000000-0000-4000-8000-000000198021');
select t.expect_value($$select count(*)::text from notifications where kind = 'SOP_DECIDED' and entity_id = 'e0000000-0000-4000-8000-000000198002'$$,
  'the cook, with no Hygiene, still sees the answer addressed to them', '1');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select decide_sop_version('e0000000-0000-4000-8000-000000198021', true)$$,
  'the owner cannot approve text they last edited', 'last edited');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select set_section_access('a0000000-0000-0000-0000-000000000004', 'PEOPLE', 'WRITE', null::uuid, 'T198 the cook now writes People');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select issue_sop_to_staff('e0000000-0000-4000-8000-000000198012')$$,
  'People write alone does not issue a procedure from a section one cannot read', 'not here');

select '── a section that cannot be read cannot see the procedure ──────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from sops where code = 'T198-COOL'$$, 'somebody from no venue sees nothing', '0');

rollback;
