-- ---------------------------------------------------------------------------
-- IAM-004: pay is read through a door that writes down who opened it, and
-- staff read their own (0169)
-- ---------------------------------------------------------------------------
--   owner@     OWNER, holds Pay implicitly
--   chef@      CHEF, every section WRITE (fixtures) — Pay included
--   Pat        a member of staff on the portal: an account, an employee
--              record, and no membership of the venue (AGENTS.md §7)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001c1', 'pat.portal@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());
insert into employees (id, org_id, employee_number, first_name, last_name, work_email, employment_status)
values ('b0000000-0000-4000-8000-0000001070a1', :'demo', 'T-PAT-107', 'Pat', 'Portal',
        'pat.portal@test.local', 'ACTIVE'),
       ('b0000000-0000-4000-8000-0000001070a2', :'demo', 'T-SAM-107', 'Sam', 'Other',
        'sam.other@test.local', 'ACTIVE');
-- A rate records who set it from the JWT (0064), so the owner sets these.
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
insert into pay_rates (org_id, employee_id, basis, amount, effective_from) values
  (:'demo', 'b0000000-0000-4000-8000-0000001070a1', 'HOURLY', 50000, '2026-01-01'),
  (:'demo', 'b0000000-0000-4000-8000-0000001070a2', 'HOURLY', 70000, '2026-01-01');
insert into payroll_runs (id, org_id, period_from, period_to, status)
values ('b0000000-0000-4000-8000-0000001070b1', :'demo', '2026-11-01', '2026-11-30', 'DRAFT');
insert into payroll_lines (org_id, run_id, employee_id, employee_name, hours, rate, gross) values
  (:'demo', 'b0000000-0000-4000-8000-0000001070b1', 'b0000000-0000-4000-8000-0000001070a1', 'Pat Portal', 10, 50000, 500000),
  (:'demo', 'b0000000-0000-4000-8000-0000001070b1', 'b0000000-0000-4000-8000-0000001070a2', 'Sam Other', 10, 70000, 700000);

select '── pay: no read without a trace ─────────────────────────────────';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$
  select ((select count(*) from pay_rates where employee_id::text like 'b0000000-0000-4000-8000-0000001070a%')
        + (select count(*) from payroll_lines where run_id = 'b0000000-0000-4000-8000-0000001070b1'))::text$$,
  'even the owner reads no pay straight from the tables', '0');

select t.expect_value($$
  select count(*)::text from read_pay_rates()
   where employee_id::text like 'b0000000-0000-4000-8000-0000001070a%'$$,
  'through the door the owner reads both rates', '2');
select t.expect_value($$
  select count(*)::text from read_payroll_lines('b0000000-0000-4000-8000-0000001070b1')$$,
  'and both lines of the run', '2');

reset role;
select t.expect_value($$
  select string_agg(what || ' ' || actor_email || ' ' || (rows_read >= 2), ', ' order by what collate "C") from pay_reads
   where org_id = (select id from organizations where name = 'Demo Kitchen')
     and actor_user_id = 'a0000000-0000-0000-0000-000000000001'$$,
  'and each read is written down with who read it',
  'PAYROLL_LINES owner@test.local true, PAY_RATES owner@test.local true');

select t.expect_value($$ select hcos_gate from (select coalesce(current_setting('hcos.pay_read', true), '') as hcos_gate) g $$,
  'and the door closes behind them', '');

select '── pay: staff read their own, and only their own ───────────────';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-0000000001c1', 'pat.portal@test.local');
select t.expect_value($$ select string_agg(amount::text, ', ') from read_pay_rates() $$,
  'Pat reads their own rate and not Sam''s', '50000.00000');
select t.expect_value($$
  select count(*)::text from read_payroll_lines('b0000000-0000-4000-8000-0000001070b1')$$,
  'a draft run is the office''s working, not their pay yet', '0');

reset role;
update payroll_runs set status = 'EXPORTED', exported_at = now()
 where id = 'b0000000-0000-4000-8000-0000001070b1';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-0000000001c1', 'pat.portal@test.local');
select t.expect_value($$
  select string_agg(employee_name || ' ' || gross::text, ', ')
    from read_payroll_lines('b0000000-0000-4000-8000-0000001070b1')$$,
  'once it has gone to the provider they read their own line, and only it',
  'Pat Portal 500000.00000');

select t.expect_value($$
  select count(*)::text from pay_reads
   where org_id = (select auth_employee_org())$$,
  'and cannot read who looked at pay', '0');

reset role;
select t.expect_value($$
  select string_agg(what || ' ' || rows_read, ', ' order by what collate "C") from pay_reads
   where actor_user_id = 'a0000000-0000-0000-0000-0000000001c1'
     and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'their reads are written down at the venue that pays them, not the one sign-up made them',
  'PAYROLL_LINES 1, PAY_RATES 1');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-0000000001c1', 'pat.portal@test.local');
select t.expect_fail($$
  insert into pay_reads (org_id, actor_user_id, what, rows_read)
  values ((select id from organizations where name = 'Demo Kitchen'),
          'a0000000-0000-0000-0000-0000000001c1', 'PAY_RATES', 0)$$,
  'nor write a line in it');

select '── pay: labour cost still sees the rate it is allowed to ───────';

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$
  select count(*)::text from pay_rate_on('b0000000-0000-4000-8000-0000001070a2', current_date)$$,
  'somebody without Pay gets no rate from labour cost either', '0');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$
  select amount::text from pay_rate_on('b0000000-0000-4000-8000-0000001070a2', current_date)$$,
  'the owner does', '70000.00000');

reset role;
rollback;
