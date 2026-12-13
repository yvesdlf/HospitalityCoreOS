-- ---------------------------------------------------------------------------
-- HAC-002: tasks from each sheet's frequency and the venue's shifts, and a
-- missed one stays visible (0191)
-- ---------------------------------------------------------------------------
-- Dates are fixed in the past (Wednesday 4 March 2026) so every task is
-- already due and the counts do not depend on the day the suite runs.
--   chef@    CHEF, every section WRITE (fixtures)
--   nobody@  CHEF, every section NONE
-- Demo Kitchen's sheets: PER_SHIFT 5, DAILY 5, WEEKLY 2, MONTHLY 3,
-- QUARTERLY 2, ANNUAL 2, AS_NEEDED 5.
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-126', true);
update organizations set timezone = 'UTC' where name = 'Demo Kitchen';
-- The hourly job writes the live database's tasks for today, and this
-- year's annual sheets cover 4 March too: start from none, or the counts
-- depend on whether the job has run since the database was built.
delete from haccp_tasks where org_id = (select id from organizations where name = 'Demo Kitchen');

select t.expect_value($$select string_agg(name || ' ' || to_char(starts_at, 'HH24:MI') || '-' || to_char(ends_at, 'HH24:MI'), ', ' order by starts_at)
                          from haccp_shifts where org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a venue starts with a morning and an evening shift', 'Morning 06:00-15:00, Evening 15:00-23:00');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── a day''s tasks come from frequency and shifts ─────────────────';

select t.expect_value($$select generate_haccp_tasks((select id from organizations where name = 'Demo Kitchen'), '2026-03-04')::text$$,
  'per-shift sheets twice, daily once, and one each for the week, month, quarter and year it falls in', '24');
select t.expect_value($$select generate_haccp_tasks((select id from organizations where name = 'Demo Kitchen'), '2026-03-04')::text$$,
  'generating the same day again adds nothing', '0');
select t.expect_value($$select to_char(due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') from haccp_tasks t join haccp_forms f on f.id = t.form_id
                          where f.code = '3.7' and t.covers_date = '2026-03-04' and t.shift_name = 'Evening'
                            and t.org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a per-shift task is due at the end of its shift', '2026-03-04 23:00');
select t.expect_value($$select t.covers_date::text || ' ' || to_char(due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') from haccp_tasks t join haccp_forms f on f.id = t.form_id
                          where f.code = '1.1' and t.org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a weekly task covers Monday to Sunday and is due when the week ends', '2026-03-02 2026-03-09 00:00');

select '── a record completes its task ──────────────────────────────────';

insert into haccp_records (form_id, covers_date, shift, values, breach)
select id, '2026-03-04', 'evening', '{"Walk-in chiller":"3"}'::jsonb, false
  from haccp_forms where code = '3.7' and org_id = (select id from organizations where name = 'Demo Kitchen');
insert into haccp_records (form_id, covers_date, values, breach)
select id, '2026-03-04', '{}'::jsonb, false
  from haccp_forms where code = '2.3' and org_id = (select id from organizations where name = 'Demo Kitchen');
insert into haccp_records (form_id, covers_date, values, breach)
select id, '2026-03-06', '{}'::jsonb, false
  from haccp_forms where code = '1.1' and org_id = (select id from organizations where name = 'Demo Kitchen');

select t.expect_value($$select string_agg(f.code || ' ' || coalesce(s.shift_name, '-') || ' ' || s.status || case when s.late then ' late' else '' end, ', ' order by f.code, s.due_at)
                          from haccp_task_status s join haccp_forms f on f.id = s.form_id
                          where f.code in ('3.7', '2.3', '1.1') and s.org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'the evening check is done (late: recorded today), the morning one is missed, and the daily and weekly ones are done',
  '1.1 - DONE late, 2.3 - DONE late, 3.7 Morning MISSED, 3.7 Evening DONE late');
select t.expect_value($$select count(*)::text from haccp_task_status where status = 'MISSED' and covers_date >= '2026-03-01'
                          and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'everything else from that week and month is missed, and stays listed', '17');

select '── a missed task cannot be made to disappear ─────────────────────';

select t.expect_refused($$delete from haccp_tasks where shift_name = 'Morning'$$,
  'a task is not deleted', 'permission denied');
select t.expect_refused($$update haccp_tasks set due_at = now() + interval '1 day' where shift_name = 'Morning'$$,
  'nor moved', 'permission denied');

select '── an overnight shift is due the next morning ────────────────────';

insert into haccp_shifts (org_id, name, starts_at, ends_at)
values ((select id from organizations where name = 'Demo Kitchen'), 'Night', '22:00', '06:00');
select t.expect_value($$select generate_haccp_tasks((select id from organizations where name = 'Demo Kitchen'), '2026-03-05')::text$$,
  'the next day has three shifts of per-shift sheets and the daily ones; the week''s are already there', '20');
select t.expect_value($$select to_char(due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') from haccp_tasks t join haccp_forms f on f.id = t.form_id
                          where f.code = '3.7' and t.covers_date = '2026-03-05' and t.shift_name = 'Night'
                            and t.org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'the night shift''s check is due at six the next morning', '2026-03-06 06:00');
select t.expect_refused($$insert into haccp_shifts (org_id, name, starts_at, ends_at)
  values ((select id from organizations where name = 'Demo Kitchen'), 'T-none', '10:00', '10:00')$$,
  'a shift that ends when it starts is refused', 'haccp_shifts_has_length');

select '── who may ───────────────────────────────────────────────────────';

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_value($$select count(*)::text from haccp_tasks$$, 'somebody with no hygiene access reads no tasks', '0');
select t.expect_refused($$select generate_haccp_tasks((select id from organizations where name = 'Demo Kitchen'), '2026-03-06')$$,
  'nor generates them', 'hygiene');
select t.expect_refused($$insert into haccp_shifts (org_id, name, starts_at, ends_at)
  values ((select id from organizations where name = 'Demo Kitchen'), 'T-sneaked', '01:00', '02:00')$$,
  'nor adds a shift', 'HYGIENE');

rollback;
