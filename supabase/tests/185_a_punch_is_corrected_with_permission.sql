-- ---------------------------------------------------------------------------
-- A time punch is corrected with the executive chef's permission (0264)
-- ---------------------------------------------------------------------------
--   chef@   the kitchen's approver here
--   staff@  a member who can write at the venue, not an approver
--   owner@  OWNER, not the approver once somebody is named
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.change_reason', 'T-185', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t1 from employees where employee_number = 'T-1' and org_id = :'demo' \gset
update employees set department_id = null where id = :'t1';
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;
insert into time_entries (id, org_id, employee_id, clock_in_at, clock_out_at, break_minutes, source, note) values
  ('b0000000-0000-4000-8000-000000185001', :'demo', :'t1', now() - interval '30 days 9 hours', now() - interval '30 days 1 hour', 30, 'MANAGER', 'T-185'),
  ('b0000000-0000-4000-8000-000000185002', :'demo', :'t1', now() - interval '29 days 9 hours', now() - interval '29 days 1 hour', 30, 'MANAGER', 'T-185');
-- staff@ gets People write, so that the missing approver role is what refuses them.
set local session_replication_role = replica;
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'PEOPLE' and business_unit_id is null;
set local session_replication_role = origin;
set local role authenticated;

select '── asked for, under the asker''s own name ──────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$insert into time_corrections (org_id, time_entry_id, corrected_break_minutes, reason, requested_by_email)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000000185001', 60, 'T-185 took an hour', 'gm@test.local')$$,
  'a correction is asked for', 1);
select t.expect_value($$select requested_by_email || ':' || status from time_corrections where time_entry_id = 'b0000000-0000-4000-8000-000000185001'$$,
  'in the name of whoever is signed in, whatever was sent', 'staff@test.local:REQUESTED');

select '── who decides ───────────────────────────────────────────────────';
select t.expect_refused($$update time_corrections set status = 'APPROVED', decided_by_email = 'chef@test.local'
   where time_entry_id = 'b0000000-0000-4000-8000-000000185001'$$,
  'somebody who is not the executive chef cannot approve it, under any name', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$update time_corrections set status = 'APPROVED' where time_entry_id = 'b0000000-0000-4000-8000-000000185001'$$,
  'nor the owner, once an executive chef is named', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$update time_corrections set status = 'APPROVED', decided_by_email = 'someone@else', decided_at = now() - interval '9 days'
   where time_entry_id = 'b0000000-0000-4000-8000-000000185001'$$,
  'the executive chef approves it', 1);
select t.expect_value($$select decided_by_email || ':' || (decided_at > now() - interval '1 minute') from time_corrections where time_entry_id = 'b0000000-0000-4000-8000-000000185001'$$,
  'stamped with the chef''s own name and the real time', 'chef@test.local:true');
select t.expect_value($$select break_minutes::text from time_entries_effective where id = 'b0000000-0000-4000-8000-000000185001'$$,
  'and the punch now reads with the corrected break', '60');

select '── decided stays decided ─────────────────────────────────────────';
select t.expect_refused($$update time_corrections set status = 'REJECTED' where time_entry_id = 'b0000000-0000-4000-8000-000000185001'$$,
  'a decision is not changed afterwards; a new correction is raised', 'was decided');

select '── nobody approves their own request ─────────────────────────────';
select t.expect_rows($$insert into time_corrections (org_id, time_entry_id, corrected_break_minutes, reason)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000000185002', 45, 'T-185 mine')$$,
  'the chef asks for a correction', 1);
select t.expect_refused($$update time_corrections set status = 'APPROVED' where time_entry_id = 'b0000000-0000-4000-8000-000000185002'$$,
  'and cannot approve it themselves', 'asked for it');
rollback;
