-- ---------------------------------------------------------------------------
-- 0288: a timesheet week is the venue's week, east of UTC
-- ---------------------------------------------------------------------------
-- Bali (UTC+8). T-5 works Monday 06:00-14:30 local with a 30-minute break
-- (8 hours), which starts on Sunday at 22:00 UTC, and Tuesday 09:00-17:30
-- (8 hours). The week of that Monday holds 16 hours; the week before none.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t5 from employees where employee_number = 'T-5' and org_id = :'demo' \gset
select (date_trunc('week', current_date) - interval '14 days')::date as wk \gset
select set_config('t.wk', :'wk', false), set_config('t.t5', :'t5', false);
update organizations set timezone = 'Asia/Makassar' where id = :'demo';
update employees set department_id = null where id = :'t5';
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;

insert into time_entries (id, org_id, employee_id, clock_in_at, clock_out_at, break_minutes, source, note) values
  ('b0000000-0000-4000-8000-000000204001', :'demo', :'t5', (:'wk'::date + time '06:00') at time zone 'Asia/Makassar', (:'wk'::date + time '14:30') at time zone 'Asia/Makassar', 30, 'MANAGER', 'T-204'),
  ('b0000000-0000-4000-8000-000000204002', :'demo', :'t5', (:'wk'::date + 1 + time '09:00') at time zone 'Asia/Makassar', (:'wk'::date + 1 + time '17:30') at time zone 'Asia/Makassar', 30, 'MANAGER', 'T-204');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into timesheet_approvals (org_id, employee_id, week_start)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid, current_setting('t.wk')::date - 7)$$,
  'the week before is approved first', 1);
select t.expect_value($$select hours::text from timesheet_approvals
   where employee_id = current_setting('t.t5')::uuid and week_start = current_setting('t.wk')::date - 7$$,
  'and holds none of Monday morning''s hours', '0.00');
select t.expect_rows($$insert into timesheet_approvals (org_id, employee_id, week_start)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t5')::uuid, current_setting('t.wk')::date)$$,
  'then the week itself', 1);
select t.expect_value($$select hours::text from timesheet_approvals
   where employee_id = current_setting('t.t5')::uuid and week_start = current_setting('t.wk')::date$$,
  'which holds both days, Monday''s early start included', '16.00');

reset role;
select t.expect_value($$select timesheet_week_approved(current_setting('t.t5')::uuid,
    (current_setting('t.wk')::date + time '06:00') at time zone 'Asia/Makassar')::text$$,
  'Monday 06:00 belongs to the week it is in, as the lock sees it', 'true');
update timesheet_approvals set revoked_reason = 'T-204', revoked_at = now()
 where employee_id = :'t5' and week_start = :'wk'::date;
select t.expect_value($$select timesheet_week_approved(current_setting('t.t5')::uuid,
    (current_setting('t.wk')::date + time '06:00') at time zone 'Asia/Makassar')::text$$,
  'and with that week reopened it is open, whatever the week before says', 'false');

rollback;
