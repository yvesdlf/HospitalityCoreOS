-- ---------------------------------------------------------------------------
-- HAC-005: a cooling stage nobody read in time is a breach (0185)
-- ---------------------------------------------------------------------------
-- 0100 judged each reading against the clock, so a late or warm reading
-- breached. A reading that never came breached nothing: a batch started
-- seven hours ago with no six-hour reading could be finished clean, which
-- is the failure an inspector looks for first.
-- Limits are the seeded defaults: 21 °C in 2 h, 5 °C by 6 h.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-122', true);
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

insert into cooling_logs (id, org_id, product_description, start_temperature_c, started_at, started_by_email) values
  ('b0000000-0000-4000-8000-000000122001', :'demo', 'T-Stock missed',  85, now() - interval '7 hours', 'someone@else'),
  ('b0000000-0000-4000-8000-000000122002', :'demo', 'T-Rice early',    80, now() - interval '1 hour', null),
  ('b0000000-0000-4000-8000-000000122003', :'demo', 'T-Ragu clean',    82, now() - interval '6 hours', null);
insert into cooling_readings (cooling_log_id, stage, temperature_c, read_at, read_by_email) values
  ('b0000000-0000-4000-8000-000000122001', 'TWO_HOUR', 18, now() - interval '5 hours 30 minutes', 'someone@else'),
  ('b0000000-0000-4000-8000-000000122003', 'TWO_HOUR', 19, now() - interval '4 hours 10 minutes', null),
  ('b0000000-0000-4000-8000-000000122003', 'SIX_HOUR',  4, now() - interval '20 minutes', null);

select '── who started it and who read it are the signed-in person ──────';

select t.expect_value($$select started_by_email || ' ' || (select string_agg(distinct read_by_email, ',') from cooling_readings
                          where cooling_log_id = 'b0000000-0000-4000-8000-000000122001')
                          from cooling_logs where id = 'b0000000-0000-4000-8000-000000122001'$$,
  'whatever name was sent', 'chef@test.local chef@test.local');

select '── what is due, and what is overdue ──────────────────────────────';

select t.expect_value($$select next_stage::text || ' ' || overdue::text || ' ' || breach::text
                          from cooling_status where cooling_log_id = 'b0000000-0000-4000-8000-000000122001'$$,
  'the batch with no six-hour reading is overdue, and a breach though nobody recorded one', 'SIX_HOUR true true');
select t.expect_value($$select next_stage::text || ' ' || overdue::text || ' ' ||
                               (next_due_at between now() + interval '55 minutes' and now() + interval '65 minutes')::text
                          from cooling_status where cooling_log_id = 'b0000000-0000-4000-8000-000000122002'$$,
  'the batch an hour in has its two-hour reading due in an hour', 'TWO_HOUR false true');
select t.expect_value($$select coalesce(next_stage::text, 'none') || ' ' || breach::text
                          from cooling_status where cooling_log_id = 'b0000000-0000-4000-8000-000000122003'$$,
  'the batch that made both stages has nothing due and no breach', 'none false');

select '── a missed stage cannot be finished clean ───────────────────────';

select t.expect_refused($$update cooling_logs set finished_at = now() where id = 'b0000000-0000-4000-8000-000000122001'$$,
  'finishing the missed batch without saying what was done is refused', 'must record what was done');
select t.expect_rows($$update cooling_logs set finished_at = now(), corrective_action = 'T-122 discarded'
   where id = 'b0000000-0000-4000-8000-000000122001'$$,
  'with a corrective action it finishes', 1);
reset role;
select t.expect_value($$select breach::text || ' ' || (breach_detail like '%No six-hour reading%')::text
                          from cooling_logs where id = 'b0000000-0000-4000-8000-000000122001'$$,
  'as a breach, saying which reading never came', 'true true');
set local role authenticated;

select t.expect_refused($$update cooling_logs set finished_at = now() where id = 'b0000000-0000-4000-8000-000000122002'$$,
  'a batch finished before it reached the final limit is a breach too', 'must record what was done');
select t.expect_rows($$update cooling_logs set finished_at = now() where id = 'b0000000-0000-4000-8000-000000122003'$$,
  'the batch that made both stages finishes with nothing to explain', 1);
select t.expect_value($$select breach::text from cooling_logs where id = 'b0000000-0000-4000-8000-000000122003'$$,
  'and is not a breach', 'false');

rollback;
