-- ---------------------------------------------------------------------------
-- 0289/0290: leave on the venue's day; a blank date is the venue's today
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t4 from employees where employee_number = 'T-4' and org_id = :'demo' \gset
select set_config('t.t4', :'t4', false);

-- Leave, Bali (UTC+8): T-4 is on leave for day D only. A 06:00 shift on D
-- starts at 22:00 UTC on D-1; a 06:00 shift on D+1 starts at 22:00 UTC on D.
update organizations set timezone = 'Asia/Makassar' where id = :'demo';
select (current_date + 20) as d \gset
select set_config('t.d', :'d', false);
delete from shifts where employee_id = :'t4';
-- Inserted in replica mode: the leave approval chain is tested elsewhere,
-- and only the rota's reading of an approved day is in question here.
set local session_replication_role = replica;
insert into leave_requests (org_id, employee_id, leave_type_id, starts_on, ends_on, status, days)
values (:'demo', :'t4', (select id from leave_types where org_id = :'demo' limit 1), :'d', :'d', 'APPROVED', 1);
set local session_replication_role = origin;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$insert into shifts (org_id, employee_id, starts_at, ends_at, break_minutes, status)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t4')::uuid,
            (current_setting('t.d')::date + time '06:00') at time zone 'Asia/Makassar',
            (current_setting('t.d')::date + time '12:00') at time zone 'Asia/Makassar', 0, 'PUBLISHED')$$,
  'an early shift on the day of leave is refused', 'on approved leave');
select t.expect_ok($$insert into shifts (org_id, employee_id, starts_at, ends_at, break_minutes, status)
    values ((select id from organizations where name = 'Demo Kitchen'), current_setting('t.t4')::uuid,
            (current_setting('t.d')::date + 1 + time '06:00') at time zone 'Asia/Makassar',
            (current_setting('t.d')::date + 1 + time '12:00') at time zone 'Asia/Makassar', 0, 'PUBLISHED')$$,
  'and an early shift the morning after leave is allowed');
reset role;

-- A blank date. Pick a zone whose date differs from UTC's at the moment
-- the suite runs: UTC+14 from 10:00 UTC, UTC-11 before 11:00 UTC.
select case when extract(hour from now() at time zone 'UTC') >= 10 then 'Pacific/Kiritimati' else 'Pacific/Pago_Pago' end as tz \gset
update organizations set timezone = :'tz' where id = :'demo';
select set_config('t.tz', :'tz', false);
select t.expect_value($$select ((now() at time zone current_setting('t.tz'))::date <> (now() at time zone 'UTC')::date)::text$$,
  'the test zone''s today differs from UTC''s right now', 'true');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
insert into lost_property (org_id, description) values (:'demo', 'T-206 umbrella');
select t.expect_value($$select (found_on = (now() at time zone current_setting('t.tz'))::date)::text
   from lost_property where description = 'T-206 umbrella'$$,
  'an item found with no date given is dated the venue''s today', 'true');
insert into lost_property (org_id, description, found_on) values (:'demo', 'T-206 scarf', date '2026-01-02');
select t.expect_value($$select found_on::text from lost_property where description = 'T-206 scarf'$$,
  'a date that was given is kept', '2026-01-02');
reset role;

select t.expect_value($$select count(*)::text from information_schema.columns
   where table_schema = 'public' and column_default ilike '%current_date%'$$,
  'no column on a venue''s table defaults to the session''s date', '0');

rollback;
