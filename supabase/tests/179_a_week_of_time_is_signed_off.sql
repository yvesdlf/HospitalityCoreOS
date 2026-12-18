-- ---------------------------------------------------------------------------
-- PPL-006: a week's timesheet is approved, and then it is locked (0257)
-- ---------------------------------------------------------------------------
--   chef@   People write
--   staff@  employee T-5, given People write here so that "not their own"
--           is what refuses them, not the missing grant
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t5 from employees where employee_number = 'T-5' and org_id = :'demo' \gset
select (date_trunc('week', current_date) - interval '14 days')::date as wk \gset
select set_config('t.wk', :'wk', false), set_config('t.t5', :'t5', false);
select set_config('hcos.change_reason', 'T-179', true);
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id in ('a0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000003')
   and section_code = 'PEOPLE' and business_unit_id is null;
-- chef@ is the executive chef here; T-5 has no department, so the kitchen's approver decides.
update employees set department_id = null where id = :'t5';
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;

-- Monday and Tuesday, 09:00 to 17:30 with a 30-minute break: 8 hours each.
insert into time_entries (id, org_id, employee_id, clock_in_at, clock_out_at, break_minutes, source, note) values
  ('b0000000-0000-4000-8000-000000179001', :'demo', :'t5', (:'wk'::date + time '09:00') at time zone 'UTC', (:'wk'::date + time '17:30') at time zone 'UTC', 30, 'MANAGER', 'T-179'),
  ('b0000000-0000-4000-8000-000000179002', :'demo', :'t5', (:'wk'::date + 1 + time '09:00') at time zone 'UTC', null, 0, 'MANAGER', 'T-179');
insert into time_corrections (id, org_id, time_entry_id, corrected_break_minutes, reason, requested_by_email) values
  ('b0000000-0000-4000-8000-000000179101', :'demo', 'b0000000-0000-4000-8000-000000179001', 30, 'T-179 break was taken', 'staff@test.local');

set local role authenticated;

select '── not yet ───────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$insert into timesheet_approvals (org_id, employee_id, week_start)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid, current_setting('t.wk')::date)$$,
  'not while a punch in the week is open', 'still open');
select t.expect_rows($$update time_entries set clock_out_at = clock_in_at + interval '8 hours 30 minutes', break_minutes = 30
   where id = 'b0000000-0000-4000-8000-000000179002'$$, 'the open punch is closed', 1);
select t.expect_refused($$insert into timesheet_approvals (org_id, employee_id, week_start)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid, current_setting('t.wk')::date)$$,
  'nor while a correction waits for a decision', 'waiting for a decision');
update time_corrections set status = 'REJECTED', decided_by = 'a0000000-0000-0000-0000-000000000002', decided_by_email = 'chef@test.local'
 where id = 'b0000000-0000-4000-8000-000000179101';
select t.expect_refused($$insert into timesheet_approvals (org_id, employee_id, week_start)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid, current_setting('t.wk')::date + 2)$$,
  'a week starts on a Monday', 'timesheet_approvals_week_start_check');

select '── nobody signs their own ────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$insert into timesheet_approvals (org_id, employee_id, week_start)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid, current_setting('t.wk')::date)$$,
  'the person whose time it is cannot approve it', 'their own timesheet');

select '── approved ──────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into timesheet_approvals (org_id, employee_id, week_start)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid, current_setting('t.wk')::date)$$,
  'somebody else approves it', 1);
select t.expect_value($$select hours::text || ' ' || approved_by_email from timesheet_approvals where employee_id = current_setting('t.t5')::uuid$$,
  'keeping the hours as approved, and who', '16.00 chef@test.local');

select '── locked ────────────────────────────────────────────────────────';
select t.expect_refused($$insert into time_entries (org_id, employee_id, clock_in_at, clock_out_at, source)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid,
            (current_setting('t.wk')::date + 3 + time '09:00') at time zone 'UTC', (current_setting('t.wk')::date + 3 + time '12:00') at time zone 'UTC', 'MANAGER')$$,
  'no punch can be added to the week', 'is approved');
select t.expect_refused($$insert into time_corrections (org_id, time_entry_id, corrected_break_minutes, reason, requested_by_email)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000000179001', 0, 'x', 'chef@test.local')$$,
  'nor a correction raised against it', 'is approved');
select t.expect_rows($$insert into time_entries (org_id, employee_id, clock_in_at, clock_out_at, source, note)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid,
            (current_setting('t.wk')::date + 7 + time '09:00') at time zone 'UTC', (current_setting('t.wk')::date + 7 + time '12:00') at time zone 'UTC', 'MANAGER', 'T-179')$$,
  'the next week is open as before', 1);
select t.expect_refused($$update timesheet_approvals set hours = 40 where employee_id = current_setting('t.t5')::uuid$$,
  'the approved hours cannot be edited', 'permission denied');

select '── revoked ───────────────────────────────────────────────────────';
select t.expect_refused($$update timesheet_approvals set revoked_reason = ' ' where employee_id = current_setting('t.t5')::uuid$$,
  'revoking says why', 'say why');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$update timesheet_approvals set revoked_reason = 'I worked Wednesday' where employee_id = current_setting('t.t5')::uuid$$,
  'and is not done by the person themselves', 'their own timesheet');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$update timesheet_approvals set revoked_reason = 'Wednesday shift was missed off' where employee_id = current_setting('t.t5')::uuid$$,
  'People write alone does not reopen it; that needs the executive chef', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$update timesheet_approvals set revoked_reason = 'Wednesday shift was missed off' where employee_id = current_setting('t.t5')::uuid$$,
  'the executive chef reopens it, with a reason', 1);
select t.expect_value($$select revoked_by_email || ' ' || (revoked_at is not null) from timesheet_approvals where employee_id = current_setting('t.t5')::uuid$$,
  'stamped with who and when', 'chef@test.local true');
select t.expect_rows($$insert into time_entries (org_id, employee_id, clock_in_at, clock_out_at, source, note)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid,
            (current_setting('t.wk')::date + 2 + time '09:00') at time zone 'UTC', (current_setting('t.wk')::date + 2 + time '17:00') at time zone 'UTC', 'MANAGER', 'T-179')$$,
  'and the week can be put right', 1);
select t.expect_refused($$update timesheet_approvals set revoked_reason = 'again' where employee_id = current_setting('t.t5')::uuid$$,
  'a revoked approval stays revoked; the week is approved again instead', 'approve the week again');

select '── outside the kitchen, the department head decides ──────────────';
reset role;
-- Fixture only: moving somebody between departments is guarded, and that guard is not under test.
set local session_replication_role = replica;
update employees set department_id = (select id from departments where code = 'T-ENG' and org_id = :'demo') where id = :'t5';
set local session_replication_role = origin;
set local role authenticated;
select t.expect_value($$select public.timesheet_reopen_ok((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid)::text$$,
  'the executive chef does not reopen another department''s week', 'false');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'boss@test.local');
select t.expect_value($$select public.timesheet_reopen_ok((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid)::text$$,
  'that department''s head does', 'true');

select '── who reads it ──────────────────────────────────────────────────';
reset role;
set local session_replication_role = replica;
update member_access set level = 'NONE'
 where user_id = 'a0000000-0000-0000-0000-000000000003' and section_code = 'PEOPLE';
set local session_replication_role = origin;
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from timesheet_approvals$$,
  'somebody without People reads none', '0');

rollback;
