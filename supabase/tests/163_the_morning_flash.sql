-- ---------------------------------------------------------------------------
-- INS-005 + LOG-009: the morning flash, with yesterday's log in it (0238)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
\set log '''b0000000-0000-4000-8000-000000163001'''
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

insert into daily_logs (id, org_id, on_date, summary) values (:log, :'demo', date '1999-03-02', 'T163 Quiet Tuesday.');
insert into daily_log_notes (log_id, body) values (:log, 'T163 fryer thermostat sticking');

select '── the log is in once submitted, not before ─────────────────────';
select t.expect_value($$select (flash_text((select id from organizations where name = 'Demo Kitchen'), '1999-03-02') like '%nobody submitted one for Tuesday 02 Mar%')::text$$,
  'a draft log is not sent: it says none was submitted', 'true');
update daily_logs set status = 'SUBMITTED' where id = :log;
select t.expect_value($$select (flash_text((select id from organizations where name = 'Demo Kitchen'), '1999-03-02') like '%Daily log%T163 fryer thermostat sticking%')::text$$,
  'a submitted log is in the flash', 'true');
select t.expect_value($$select split_part(flash_text((select id from organizations where name = 'Demo Kitchen'), '1999-03-02'), e'\n', 1) || ' / ' || split_part(flash_text((select id from organizations where name = 'Demo Kitchen'), '1999-03-02'), e'\n', 2)$$,
  'a day with no takings says so rather than showing zeros',
  'Morning flash, Tuesday 02 Mar 1999 / No takings recorded for the day.');

select '── what the reader may not read is not in it ────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select (flash_text((select id from organizations where name = 'Demo Kitchen'), '1999-03-02') like '%Daily log: not shown to you.%')::text
                          || ' ' || (flash_text((select id from organizations where name = 'Demo Kitchen'), '1999-03-02') like '%fryer%')::text$$,
  'somebody who cannot read the daily log gets the figures without it', 'true false');
select t.expect_refused($$select daily_log_digest('b0000000-0000-4000-8000-000000163001')$$,
  'and cannot call the digest directly', 'permission denied');

select '── scheduled, it runs as its author ─────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$insert into report_schedules (org_id, report_key, cadence, at_hour)
    values ((select id from organizations where name = 'Demo Kitchen'), 'sales', 'DAILY', 7)$$,
  -- 0307: the insert policy looks the key up in report_catalogue(), so an
  -- unknown key is refused there, before the check constraint is reached.
  'only the catalogue''s reports can be scheduled', 'row-level security');
select t.fixture($$insert into report_schedules (id, org_id, report_key, cadence, at_hour)
    values ('b0000000-0000-4000-8000-000000163002', (select id from organizations where name = 'Demo Kitchen'), 'flash', 'DAILY', 7)$$);
reset role;
select t.act_as_nobody();
update report_schedules set next_run_at = now() - interval '1 minute' where id = 'b0000000-0000-4000-8000-000000163002';
update report_schedules set next_run_at = now() + interval '1 day' where id <> 'b0000000-0000-4000-8000-000000163002';
select t.expect_value($$select public.run_due_report_schedules(now())::text$$, 'the flash runs', '1');
select t.expect_value($$
  select (n.subject like 'Morning flash, %')::text || ' '
      || (n.body like 'Morning flash, %' || to_char(r.period_to, 'FMDay DD Mon YYYY') || '%Daily log%Scheduled by chef@test.local%')::text || ' '
      || (r.csv like '"Morning flash"%Venue,"Demo Kitchen"%for "chef@test.local"%Outlet,Revenue (net)%')::text || ' '
      || (r.period_from = r.period_to)::text
    from report_runs r join notifications n on n.entity_id = r.id
   where r.schedule_id = 'b0000000-0000-4000-8000-000000163002'$$,
  'the notice carries the flash and the log, the CSV the outlets, for one day', 'true true true true');

select '── the other two reports are as they were ───────────────────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select (csv like '"Labour against revenue"%Outlet,Revenue (net),Covers,Hours%')::text
                          from public.render_report_csv('labour', (select id from organizations where name = 'Demo Kitchen'), '2026-01-01', '2026-01-02')$$,
  'labour still renders through the renamed renderer', 'true');

rollback;
