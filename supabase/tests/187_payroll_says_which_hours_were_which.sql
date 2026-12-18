-- ---------------------------------------------------------------------------
-- PPL-007: a payroll line splits its hours (0266)
-- ---------------------------------------------------------------------------
-- Three days for one person, in a venue on UTC with the default rules
-- (overtime past 8 hours a day, night 22:00 to 06:00):
--   day 1  09:00-19:00, no break           10 h: 8 ordinary, 2 overtime
--   day 2  20:00-02:00, an hour's break      5 h: 5 ordinary; 4 of the 6 h
--                                           span are night, worth 4 x 5/6
--   day 3  09:00-13:00 on a public holiday   4 h: all holiday
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.pay_read', 'on', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
update organizations set timezone = 'UTC' where id = :'demo';
insert into employees (id, org_id, employee_number, first_name, last_name, started_on)
values ('b0000000-0000-4000-8000-000000187001', :'demo', 'T-187', 'Nat', 'Nights', current_date - 400);
insert into pay_rates (org_id, employee_id, basis, amount, effective_from, set_by_email)
values (:'demo', 'b0000000-0000-4000-8000-000000187001', 'HOURLY', 100, current_date - 400, 'gm@test.local');
insert into time_entries (org_id, employee_id, clock_in_at, clock_out_at, break_minutes, recorded_by_email) values
  (:'demo', 'b0000000-0000-4000-8000-000000187001', (current_date - 40 + time '09:00') at time zone 'UTC', (current_date - 40 + time '19:00') at time zone 'UTC', 0, 'seed@test.local'),
  (:'demo', 'b0000000-0000-4000-8000-000000187001', (current_date - 39 + time '20:00') at time zone 'UTC', (current_date - 38 + time '02:00') at time zone 'UTC', 60, 'seed@test.local'),
  (:'demo', 'b0000000-0000-4000-8000-000000187001', (current_date - 37 + time '09:00') at time zone 'UTC', (current_date - 37 + time '13:00') at time zone 'UTC', 0, 'seed@test.local');
insert into public_holidays (org_id, name, holiday_on) values (:'demo', 'T-187 holiday', current_date - 37);
delete from payroll_hour_rules where org_id = :'demo';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── the split ─────────────────────────────────────────────────────';
select t.expect_value(
  'select (public.build_payroll_run(' || quote_literal(:'demo') || '::uuid, current_date - 41, current_date - 36) is not null)::text',
  'a run is built over the three days', 'true');
select t.expect_value($$select hours || ' = ' || ordinary_hours || ' + ' || overtime_hours || ' + ' || holiday_hours
                          from payroll_lines where employee_id = 'b0000000-0000-4000-8000-000000187001'$$,
  'ordinary, overtime and holiday add up to the hours', '19.000 = 13.000 + 2.000 + 4.000');
select t.expect_value($$select night_hours::text from payroll_lines where employee_id = 'b0000000-0000-4000-8000-000000187001'$$,
  'night is the hours in the window, the break spread over the punch', '3.333');
select t.expect_value($$select ordinary_hours || '/' || overtime_hours || '/' || night_hours || '/' || holiday_hours
                          from payroll_export_lines l join employees e on e.employee_number = l.employee_number
                         where e.id = 'b0000000-0000-4000-8000-000000187001'$$,
  'and the export carries all four', '13.000/2.000/3.333/4.000');

select '── the venue sets its own rules ──────────────────────────────────';
select t.expect_rows($$insert into payroll_hour_rules (org_id, overtime_after_hours, night_starts, night_ends, updated_by_email)
    values ((select id from organizations where name = 'Demo Kitchen'), 9, '23:00', '05:00', 'someone@else')$$,
  'somebody with Pay access sets overtime after nine hours and night from 23:00', 1);
select t.expect_value($$select updated_by_email from payroll_hour_rules where org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'stamped with their own name, not the one sent', 'owner@test.local');
select t.expect_value($$select overtime_hours || '/' || night_hours from payroll_hours_daily
                         where employee_id = 'b0000000-0000-4000-8000-000000187001' and on_date in (current_date - 40, current_date - 39)
                         order by on_date limit 1$$,
  'and the day of ten hours now has one hour over', '1.000/0.000');
select t.expect_value($$select night_hours::text from payroll_hours_daily
                         where employee_id = 'b0000000-0000-4000-8000-000000187001' and on_date = current_date - 39$$,
  'and the late shift three night hours of six, worth 3 x 5/6', '2.500');
select t.expect_value($$select (select overtime_hours from payroll_lines where employee_id = 'b0000000-0000-4000-8000-000000187001')::text$$,
  'a run already built keeps the split it was built with', '2.000');

select '── who may ───────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_rows($$update payroll_hour_rules set overtime_after_hours = 12$$,
  'somebody without Pay access changes nothing', 0);
select t.expect_value($$select count(*)::text from payroll_hours_daily where employee_id = 'b0000000-0000-4000-8000-000000187001'$$,
  'and sees nobody''s hours split', '0');

select '── the night window crosses midnight in the venue''s own zone ─────';
select t.expect_value($$select round(public.night_hours_between('2026-01-01 18:00Z', '2026-01-01 23:00Z', 'Asia/Dubai', '22:00', '06:00'), 3)::text$$,
  'six to eleven UTC is ten to three in Dubai: five night hours', '5.000');
select t.expect_value($$select round(public.night_hours_between('2026-01-02 03:00Z', '2026-01-02 09:00Z', 'UTC', '22:00', '06:00'), 3)::text$$,
  'a punch starting at three is in the previous evening''s window', '3.000');
rollback;
