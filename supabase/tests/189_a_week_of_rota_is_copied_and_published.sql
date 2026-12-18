-- ---------------------------------------------------------------------------
-- PPL-002: a week of rota is copied, published in one go, and the people on
-- it are told (0268)
-- ---------------------------------------------------------------------------
--   T-5 (staff@)  on the rota; reads their own notices through the portal
--   T-2           not certified as an electrician
--   chef@         People write
--   nobody@       nothing
-- ---------------------------------------------------------------------------
begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update organizations set timezone = 'UTC' where id = :'demo';
select (date_trunc('week', current_date + 70))::date as wk_a \gset
select id as t5 from employees where org_id = :'demo' and employee_number = 'T-5' \gset
select id as t2 from employees where org_id = :'demo' and employee_number = 'T-2' \gset
select id as t1 from employees where org_id = :'demo' and employee_number = 'T-1' \gset
select id as elec from job_roles where org_id = :'demo' and title = 'Test electrician' \gset
insert into shifts (org_id, employee_id, starts_at, ends_at, break_minutes, status, notes) values
  (:'demo', :'t5', (:'wk_a'::date + time '09:00') at time zone 'UTC', (:'wk_a'::date + time '17:00') at time zone 'UTC', 30, 'DRAFT', 'T-189 mon'),
  (:'demo', :'t5', (:'wk_a'::date + 1 + time '09:00') at time zone 'UTC', (:'wk_a'::date + 1 + time '17:00') at time zone 'UTC', 30, 'PUBLISHED', 'T-189 tue'),
  (:'demo', :'t5', (:'wk_a'::date + 2 + time '09:00') at time zone 'UTC', (:'wk_a'::date + 2 + time '17:00') at time zone 'UTC', 30, 'CANCELLED', 'T-189 wed');
insert into shifts (org_id, employee_id, job_role_id, starts_at, ends_at, break_minutes, status, notes) values
  (:'demo', :'t2', :'elec', (:'wk_a'::date + 14 + time '09:00') at time zone 'UTC', (:'wk_a'::date + 14 + time '17:00') at time zone 'UTC', 0, 'DRAFT', 'T-189 uncertified');
delete from notifications where employee_id = :'t5';
set local role authenticated;

select '── copying a week ────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value(format($$select copy_rota_week(%L, %L::date, %L::date + 7)::text$$, :'demo', :'wk_a', :'wk_a'),
  'a week is copied into the next, leaving the cancelled shift behind', '2');
select t.expect_value(format($$select string_agg(status || ' ' || to_char(starts_at at time zone 'UTC', 'Dy HH24:MI'), ', ' order by starts_at)
                               from shifts where notes like 'T-189%%' and starts_at >= (%L::date + 7)::timestamptz and starts_at < (%L::date + 14)::timestamptz$$, :'wk_a', :'wk_a'),
  'as drafts, at the same times a week on', 'DRAFT Mon 09:00, DRAFT Tue 09:00');
select t.expect_value(format($$select copy_rota_week(%L, %L::date, %L::date + 7)::text$$, :'demo', :'wk_a', :'wk_a'),
  'and running it again copies nothing twice', '0');
select t.expect_refused(format($$select copy_rota_week(%L, %L::date + 1, %L::date + 7)$$, :'demo', :'wk_a', :'wk_a'),
  'a week starts on a Monday', 'Monday');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from notifications where kind in ('SHIFT_PUBLISHED', 'SHIFT_WITHDRAWN')$$,
  'a draft tells nobody anything', '0');

select '── who may ───────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused(format($$select copy_rota_week(%L, %L::date, %L::date + 21)$$, :'demo', :'wk_a', :'wk_a'),
  'somebody without People write cannot copy a week', 'People write');
select t.expect_refused(format($$select publish_rota_week(%L, %L::date + 7)$$, :'demo', :'wk_a'),
  'nor publish one', 'People write');

select '── publishing a week ─────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value(format($$select publish_rota_week(%L, %L::date + 7)::text$$, :'demo', :'wk_a'),
  'the copied week is published in one go', '{"refused": [], "published": 2}');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text || ' ' || min(subject) from notifications where kind = 'SHIFT_PUBLISHED'$$,
  'and the person on it hears about each shift', '2 You are on the rota');

select '── one refusal does not hold up the week ─────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value(format($$select (r->>'published') || ' / ' || jsonb_array_length(r->'refused') || ' / ' || (r->'refused'->0->>'reason' like '%%not currently certified%%')
                               from publish_rota_week(%L, %L::date + 14) r$$, :'demo', :'wk_a'),
  'an uncertified electrician is refused with the reason, the rest go out', '0 / 1 / true');
select t.expect_value($$select status::text from shifts where notes = 'T-189 uncertified'$$,
  'and that shift stays a draft', 'DRAFT');

select '── a shift taken away is told too ────────────────────────────────';
select t.expect_rows(format($$update shifts set employee_id = %L where notes = 'T-189 tue' and starts_at < (%L::date + 7)::timestamptz$$, :'t1', :'wk_a'),
  'a published shift is given to somebody else', 1);
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from notifications where kind = 'SHIFT_WITHDRAWN'$$,
  'and the person who had it is told it is no longer theirs', '1');
rollback;
