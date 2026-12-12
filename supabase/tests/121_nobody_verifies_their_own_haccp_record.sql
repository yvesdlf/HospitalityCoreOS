-- ---------------------------------------------------------------------------
-- HAC-004: a HACCP record is countersigned by somebody else, once (0184)
-- ---------------------------------------------------------------------------
-- Before 0184 the verifier was whatever email the client sent: chef@ could
-- record a failed check and countersign it as itself, or as anybody, and a
-- verified reading could be edited afterwards.
--
--   chef@   CHEF, every section WRITE (fixtures)
--   owner@  OWNER of Demo Kitchen
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-121', true);

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

insert into haccp_records (form_id, covers_date, values, breach, breach_detail, corrective_action,
                           completed_by_email, verified_by_email, verified_at)
select id, current_date, '{"Cleaned and checked":"no"}'::jsonb, true,
       'T-121 not done', 'T-121 done again at 3', 'someone@else', 'owner@test.local', now()
  from haccp_forms where code = '1.1'
   and org_id = (select id from organizations where name = 'Demo Kitchen');

select t.expect_value($$select completed_by_email || ' ' || coalesce(verified_by_email, 'unverified')
                          from haccp_records where breach_detail = 'T-121 not done'$$,
  'who recorded it is the person signed in, and nobody is verified at the moment of recording',
  'chef@test.local unverified');

select '── the recorder cannot countersign ───────────────────────────────';

select t.expect_refused($$update haccp_records set verified_by_email = 'owner@test.local', verified_at = now()
   where breach_detail = 'T-121 not done'$$,
  'chef@ cannot verify their own record, whatever name they send', 'verifies their own');

select '── nor change what was read ──────────────────────────────────────';

select t.expect_refused($$update haccp_records set values = '{"Cleaned and checked":"yes"}'::jsonb
   where breach_detail = 'T-121 not done'$$,
  'a reading that was taken was taken', 'cannot be changed');
select t.expect_refused($$update haccp_records set breach = false where breach_detail = 'T-121 not done'$$,
  'nor is a breach undone', 'cannot be changed');
select t.expect_rows($$update haccp_records set corrective_action = 'T-121 done again at 3; supplier told'
   where breach_detail = 'T-121 not done'$$,
  'what was done about it can still be added to before it is verified', 1);

select '── somebody else countersigns, once ──────────────────────────────';

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_rows($$update haccp_records set verified_by_email = 'chef@test.local', verified_at = now() - interval '3 days'
   where breach_detail = 'T-121 not done'$$,
  'owner@ countersigns', 1);
select t.expect_value($$select verified_by_email || ' ' || (verified_at > now() - interval '1 minute')::text
                          from haccp_records where breach_detail = 'T-121 not done'$$,
  'as themselves and now, whatever was sent', 'owner@test.local true');
select t.expect_refused($$update haccp_records set corrective_action = 'T-121 rewritten'
   where breach_detail = 'T-121 not done'$$,
  'a verified record is closed', 'verified');
select t.expect_refused($$update haccp_records set verified_by_email = null, verified_at = null
   where breach_detail = 'T-121 not done'$$,
  'and its countersignature is not withdrawn', 'verified');

rollback;
