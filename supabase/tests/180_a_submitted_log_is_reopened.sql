-- ---------------------------------------------------------------------------
-- A submitted daily log is reopened by the executive chef (0258)
-- ---------------------------------------------------------------------------
--   chef@    the kitchen's approver here (department_approvers)
--   staff@   Daily log write, not the approver
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
\set log '''b0000000-0000-4000-8000-000000180001'''
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;
set local session_replication_role = replica;
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'DAILY_LOG';
insert into member_access (org_id, user_id, section_code, level)
select :'demo', 'a0000000-0000-0000-0000-000000000004', 'DAILY_LOG', 'WRITE'
 where not exists (select 1 from member_access where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'DAILY_LOG');
set local session_replication_role = origin;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into daily_logs (id, org_id, on_date) values (:log, :'demo', date '2030-02-11');
insert into daily_log_notes (log_id, body) values (:log, 'Fryer two slow to temperature');
update daily_logs set status = 'SUBMITTED' where id = :log;

select '── still locked against a plain edit ─────────────────────────────';
select t.expect_refused($$update daily_logs set status = 'DRAFT' where id = 'b0000000-0000-4000-8000-000000180001'$$,
  'a submitted log cannot simply be set back to a draft', 'locked');
select t.expect_refused($$insert into daily_log_reopenings (org_id, log_id, version, reason)
    select org_id, id, version, 'x' from daily_logs where id = 'b0000000-0000-4000-8000-000000180001'$$,
  'nor can a reopening be written into the ledger by hand', 'permission denied');

select '── who reopens it ────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select reopen_daily_log('b0000000-0000-4000-8000-000000180001', 'typo')$$,
  'Daily log write alone does not reopen it', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select reopen_daily_log('b0000000-0000-4000-8000-000000180001', '  ')$$,
  'the executive chef says why', 'say why');
select t.expect_ok($$select reopen_daily_log('b0000000-0000-4000-8000-000000180001', 'Fryer note was the wrong fryer')$$,
  'the executive chef reopens it, with a reason');
select t.expect_value($$select status || ':' || coalesce(submitted_by_email, '-') || ':' || version from daily_logs where id = 'b0000000-0000-4000-8000-000000180001'$$,
  'it is a draft again, no longer marked submitted, one version on', 'DRAFT:-:3');
select t.expect_value($$select reopened_by_email || ':' || version || ':' || reason from daily_log_reopenings where log_id = 'b0000000-0000-4000-8000-000000180001'$$,
  'the ledger keeps who, which version and why', 'chef@test.local:2:Fryer note was the wrong fryer');
select t.expect_refused($$select reopen_daily_log('b0000000-0000-4000-8000-000000180001', 'again')$$,
  'a draft is not reopened, it is edited', 'not submitted');

select '── then edited and submitted again ──────────────────────────────';
select t.expect_rows($$update daily_log_notes set body = 'Fryer one slow to temperature' where log_id = 'b0000000-0000-4000-8000-000000180001'$$,
  'the note can be put right', 1);
select t.expect_rows($$update daily_logs set status = 'SUBMITTED' where id = 'b0000000-0000-4000-8000-000000180001'$$,
  'and the log submitted again', 1);
select t.expect_refused($$update daily_log_notes set body = 'x' where log_id = 'b0000000-0000-4000-8000-000000180001'$$,
  'after which it is locked again', 'locked');
select t.expect_refused($$update daily_log_reopenings set reason = 'x'$$,
  'the reopening cannot be rewritten', 'permission denied');

select '── who reads the ledger ──────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from daily_log_reopenings$$,
  'somebody without the Daily log reads none of it', '0');

rollback;
