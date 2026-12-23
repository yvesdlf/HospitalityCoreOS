-- ---------------------------------------------------------------------------
-- 0307 (INS-008): any report on the catalogue can be scheduled by somebody
-- who can read its section, and arrives as a CSV of what they may see
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update assets set name = '=HYPERLINK("http://x")' where code = 'T-CH' and org_id = :'demo';

select '── the catalogue and the table agree ──────────────────────────────';
select t.expect_value($$select string_agg(report_key, ',' order by report_key) from report_catalogue()$$,
  'every catalogue report may be stored as a schedule, and nothing else',
  (select string_agg(k, ',' order by k) from (select unnest(regexp_matches(pg_get_constraintdef(oid), '''([a-z_]+)''', 'g')) k
     from pg_constraint where conname = 'report_schedules_report_key_check') x));
select t.expect_value($$select count(*)::text from report_catalogue() c
   where c.fn is not null and to_regprocedure('public.' || c.fn || '(date, date)') is null$$,
  'every catalogue report''s function exists and takes a period', '0');

select '── who may schedule what ──────────────────────────────────────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$insert into report_schedules (org_id, report_key, cadence, at_hour)
    values ((select id from organizations where name = 'Demo Kitchen'), 'maintenance', 'DAILY', 7)$$,
  'somebody who cannot read Maintenance cannot schedule its report', 'row-level security');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.fixture($$insert into report_schedules (id, org_id, report_key, cadence, at_hour)
    values ('b0000000-0000-4000-8000-000000220001', (select id from organizations where name = 'Demo Kitchen'), 'maintenance', 'DAILY', 7)$$);
select t.expect_value($$select count(*)::text from report_schedules where id = 'b0000000-0000-4000-8000-000000220001'$$,
  'somebody who can, can', '1');

select '── what the CSV holds ─────────────────────────────────────────────';
select t.expect_value($$select (csv like '%"Maintenance by asset"%' and csv like '%"Asset Code"%' and csv like '%T-CH%')::text
   from render_report_csv('maintenance', (select id from organizations where name = 'Demo Kitchen'), venue_today((select id from organizations where name = 'Demo Kitchen')) - 30, venue_today((select id from organizations where name = 'Demo Kitchen')))$$,
  'the report''s title, its columns by name, and its rows', 'true');
select t.expect_value($$select (csv like '%Asset Id%')::text
   from render_report_csv('maintenance', (select id from organizations where name = 'Demo Kitchen'), '2026-01-01', '2026-01-31')$$,
  'ids are left out', 'false');
select t.expect_value($$select (csv like '%"''=HYPERLINK(""http://x"")"%')::text
   from render_report_csv('maintenance', (select id from organizations where name = 'Demo Kitchen'), '2026-01-01', '2026-01-31')$$,
  'a cell that would run as a spreadsheet formula is made plain text', 'true');
select t.expect_refused($$select render_report_csv('maintenance', gen_random_uuid(), '2026-01-01', '2026-01-31')$$,
  'not for a venue the caller is not in', 'not a member');

select '── the venue a report reads ───────────────────────────────────────';
select set_config('hcos.report_org', gen_random_uuid()::text, true);
select t.expect_value($$select (auth_default_org_id() = (select id from organizations where name = 'Demo Kitchen'))::text$$,
  'a venue the caller is not in is ignored', 'true');
select set_config('hcos.report_org', '', true);

select '── on the timer ───────────────────────────────────────────────────';
select t.act_as_nobody();
reset role;
update report_schedules set next_run_at = now() - interval '1 minute' where id = 'b0000000-0000-4000-8000-000000220001';
select run_due_report_schedules();
select t.expect_value($$select status || ' ' || (csv like '%T-CH%') from report_runs where schedule_id = 'b0000000-0000-4000-8000-000000220001'$$,
  'the schedule runs as its maker and keeps the CSV', 'RENDERED true');
select t.expect_value($$select subject like 'Maintenance by asset, %' from notifications n
   join report_runs r on r.id = n.entity_id where r.schedule_id = 'b0000000-0000-4000-8000-000000220001'$$,
  'and announces it by its title', 'true');

rollback;
