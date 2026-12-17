-- ---------------------------------------------------------------------------
-- A food-safety record is corrected by the executive chef (0259)
-- ---------------------------------------------------------------------------
--   chef@   CHEF, the kitchen's approver for this file
--   owner@  OWNER, verifies; not the approver once somebody is named
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-181', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
insert into haccp_records (form_id, covers_date, values, breach, breach_detail, corrective_action)
select id, current_date, '{"Cleaned and checked":"no"}'::jsonb, true, 'T-181', 'T-181 cleaned again'
  from haccp_forms where code = '1.1' and org_id = (select id from organizations where name = 'Demo Kitchen');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
update haccp_records set verified_by_email = 'owner@test.local', verified_at = now() where breach_detail like 'T-181%';

select '── a verified reading is still closed to a plain edit ────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$update haccp_records set values = '{"Cleaned and checked":"yes"}'::jsonb where breach_detail like 'T-181%'$$,
  'a plain update is refused as before', 'verified by');
select t.expect_refused($$insert into haccp_record_changes (org_id, record_id, was_breach, reason, new_values)
    select org_id, id, true, 'x', '{}'::jsonb from haccp_records where breach_detail like 'T-181%'$$,
  'and a change cannot be written into the ledger by hand', 'permission denied');

select '── who corrects it ───────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select correct_haccp_record((select id from haccp_records where breach_detail like 'T-181%'),
    '{"Cleaned and checked":"yes"}'::jsonb, null, 'typed no by mistake')$$,
  'the owner is not the executive chef once one is named', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select correct_haccp_record((select id from haccp_records where breach_detail like 'T-181%'),
    '{"Cleaned and checked":"yes"}'::jsonb, null, ' ')$$,
  'a correction says why', 'say why');
select t.expect_ok($$select correct_haccp_record((select id from haccp_records where breach_detail like 'T-181%'),
    '{"Cleaned and checked":"yes"}'::jsonb, null, 'typed no by mistake; it was cleaned')$$,
  'the executive chef corrects it');

select '── what it keeps ─────────────────────────────────────────────────';
select t.expect_value($$select (values ->> 'Cleaned and checked') || ':' || completed_by_email || ':' || coalesce(verified_by_email, 'unverified')
    from haccp_records where breach_detail like 'T-181%'$$,
  'the new reading, the same recorder, and no countersignature', 'yes:chef@test.local:unverified');
select t.expect_value($$select breach::text from haccp_records where breach_detail like 'T-181%'$$,
  'and the breach is decided again from the corrected reading', 'false');
select t.expect_value($$select (old_values ->> 'Cleaned and checked') || ':' || old_corrective_action || ':' || was_breach || ':' || was_verified_by_email || ':' || changed_by_email
    from haccp_record_changes$$,
  'the ledger keeps the old reading, what was done, the breach, who had verified it, and who changed it',
  'no:T-181 cleaned again:true:owner@test.local:chef@test.local');
select t.expect_refused($$update haccp_record_changes set reason = 'x'$$,
  'the change cannot be rewritten', 'permission denied');
select t.expect_refused($$update haccp_records set covers_date = covers_date - 1 where breach_detail like 'T-181%'$$,
  'when it was checked still cannot be changed', 'cannot be changed');

select '── verified again by somebody else ───────────────────────────────';
select t.expect_refused($$update haccp_records set verified_by_email = 'chef@test.local', verified_at = now() where breach_detail like 'T-181%'$$,
  'the recorder still cannot countersign it', 'verifies their own');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_rows($$update haccp_records set verified_by_email = 'owner@test.local', verified_at = now() where breach_detail like 'T-181%'$$,
  'somebody else countersigns the corrected record', 1);

select '── who reads the ledger ──────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from haccp_record_changes$$,
  'somebody without Hygiene reads none of it', '0');

rollback;
