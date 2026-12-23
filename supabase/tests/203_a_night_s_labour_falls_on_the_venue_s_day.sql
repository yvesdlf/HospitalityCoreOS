-- ---------------------------------------------------------------------------
-- 0287: labour, overtime and cost of goods on the venue's day, east of UTC
-- ---------------------------------------------------------------------------
-- One person in Bali (UTC+8) works 06:00-12:00 and 13:00-17:00 local on one
-- day: 10 hours, 2 of them overtime. The first punch starts at 22:00 UTC the
-- day before. And a waste movement at 07:00 local.
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.pay_read', 'on', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
update organizations set timezone = 'Asia/Makassar' where id = :'demo';
insert into employees (id, org_id, employee_number, first_name, last_name, started_on)
values ('b0000000-0000-4000-8000-000000203001', :'demo', 'T-203', 'Early', 'Bird', current_date - 400);
insert into pay_rates (org_id, employee_id, basis, amount, effective_from, set_by_email)
values (:'demo', 'b0000000-0000-4000-8000-000000203001', 'HOURLY', 100, current_date - 400, 'gm@test.local');
insert into time_entries (org_id, employee_id, clock_in_at, clock_out_at, break_minutes, recorded_by_email) values
  (:'demo', 'b0000000-0000-4000-8000-000000203001', (current_date - 30 + time '06:00') at time zone 'Asia/Makassar', (current_date - 30 + time '12:00') at time zone 'Asia/Makassar', 0, 'seed@test.local'),
  (:'demo', 'b0000000-0000-4000-8000-000000203001', (current_date - 30 + time '13:00') at time zone 'Asia/Makassar', (current_date - 30 + time '17:00') at time zone 'Asia/Makassar', 0, 'seed@test.local');
delete from payroll_hour_rules where org_id = :'demo';
set local session_replication_role = replica;
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, occurred_at)
select :'demo', (select id from products where org_id = :'demo' limit 1), 'WASTE', -2, 'kg', 5,
       (current_date - 30 + time '07:00') at time zone 'Asia/Makassar';
set local session_replication_role = origin;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select t.expect_value($$select string_agg(on_date::text || ' ' || hours, ', ') from labour_cost_daily
   where employee_id = 'b0000000-0000-4000-8000-000000203001'$$,
  'both shifts are one day''s labour, on the venue''s date',
  (current_date - 30)::text || ' 10.000');

select t.expect_value($$select string_agg(on_date::text || ' ' || ordinary_hours || '+' || overtime_hours, ', ') from payroll_hours_daily
   where employee_id = 'b0000000-0000-4000-8000-000000203001'$$,
  'and ten hours in the venue''s day carry two of overtime',
  (current_date - 30)::text || ' 8.000+2.000');

select t.expect_value($$select string_agg(on_date::text || ' ' || wasted_cost, ', ') from cost_of_goods_daily
   where on_date between current_date - 32 and current_date - 28 and wasted_cost > 0$$,
  'a waste logged at 07:00 is that morning''s cost of goods',
  (current_date - 30)::text || ' 10.00000');

select t.expect_value($$select org_timezone((select id from organizations where name = 'Demo Kitchen'))$$,
  'a member reads the venue''s time zone', 'Asia/Makassar');

-- A reader the organisations table hides still gets the venue's day, not a
-- null that drops the row: the time zone helper is definer rights.
select t.act_as('a0000000-0000-0000-0000-000000000099', 'outsider@test.local');
select t.expect_value($$select org_timezone((select id from organizations where name = 'Demo Kitchen' union select null limit 1))$$,
  'and an unknown venue reads as UTC rather than nothing', 'UTC');

rollback;
