-- ---------------------------------------------------------------------------
-- LOG-002: the daily log (0199)
-- ---------------------------------------------------------------------------
-- Submitted is locked; sales reach only people who may see sales; covers are
-- corrected with a reason, never overwritten; the stamps are the database's.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
\set log '''b0000000-0000-4000-8000-000000133001'''
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── a draft, and what the client may not say ─────────────────────';

insert into daily_logs (id, org_id, on_date, status, submitted_at, submitted_by_email, version, started_by_email)
values (:log, :'demo', date '2030-01-15', 'SUBMITTED', now(), 'someone@else', 9, 'someone@else');
select t.expect_value($$select status || ':' || coalesce(submitted_by_email, '-') || ':' || version || ':' || started_by_email
                         from daily_logs where id = 'b0000000-0000-4000-8000-000000133001'$$,
  'a log is born a draft, at version 1, started by whoever is signed in, whatever was sent',
  'DRAFT:-:1:chef@test.local');
select t.expect_refused($$insert into daily_logs (org_id, on_date) values ((select id from organizations where name = 'Demo Kitchen'), date '2030-01-15')$$,
  'one log a day for the venue', 'duplicate key');

insert into daily_log_periods (log_id, org_id, service, person_in_charge_name) values (:log, gen_random_uuid(), 'Dinner', 'Ana (agency)');
select t.expect_value($$select (org_id = (select id from organizations where name = 'Demo Kitchen'))::text from daily_log_periods
                         where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'an entry takes the log''s venue, not the one it was sent with', 'true');
select t.expect_refused($$insert into daily_log_periods (log_id, service) values ('b0000000-0000-4000-8000-000000133001', 'Lunch')$$,
  'a service has somebody in charge', 'someone_in_charge');
select t.expect_refused($$insert into daily_log_notes (log_id, business_unit_id, body)
  values ('b0000000-0000-4000-8000-000000133001', gen_random_uuid(), 'x')$$,
  'a note belongs to one of this venue''s departments', 'not this venue');
insert into daily_log_notes (log_id, body, written_by_email) values (:log, 'Walk-in alarm at 21:40, reset', 'someone@else');
select t.expect_value($$select written_by_email from daily_log_notes where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'a note is signed by whoever wrote it', 'chef@test.local');

select '── covers: corrected with a reason, both numbers kept ───────────';

select t.expect_refused($$insert into daily_log_data_pulls (log_id, kind, source, payload, override_value)
  values ('b0000000-0000-4000-8000-000000133001', 'COVERS', 'daily_takings', '{"covers": 80}', 95)$$,
  'an override without a reason is refused', 'override_has_a_reason');
insert into daily_log_data_pulls (log_id, kind, source, payload, override_value, override_reason, taken_at)
values (:log, 'COVERS', 'daily_takings', '{"covers": 80}', 95, 'A walk-in party of 15 went through the bar till', '2000-01-01');
select t.expect_value($$select (payload ->> 'covers') || '→' || override_value::int || ':' || (taken_at > now() - interval '1 hour')
                         from daily_log_data_pulls where log_id = 'b0000000-0000-4000-8000-000000133001' and kind = 'COVERS'$$,
  'the pulled number and the override both stay, stamped now rather than when the client said', '80→95:true');
select t.expect_refused($$update daily_log_data_pulls set payload = '{"covers": 1}' where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'a pull is not edited', 'permission denied');
insert into daily_log_data_pulls (log_id, kind, source, payload) values (:log, 'SALES', 'daily_takings', '{"gross": "12500000"}');

select '── sales reach only people who may see sales ───────────────────';

reset role;
select t.act_as_nobody();
delete from member_access where user_id = 'a0000000-0000-0000-0000-000000000002' and org_id = :'demo' and section_code = 'REVENUE';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_value($$select string_agg(kind::text, ',' order by kind) from daily_log_data_pulls
                         where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'without Revenue the sales pull is not sent at all, covers are', 'COVERS');
select t.expect_refused($$insert into daily_log_data_pulls (log_id, kind, source, payload)
  values ('b0000000-0000-4000-8000-000000133001', 'SALES', 'manual', '{"gross": "1"}')$$,
  'and a sales figure cannot be written by somebody who could not read it back', 'row-level security');

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_value($$select count(*)::text from daily_logs where id = 'b0000000-0000-4000-8000-000000133001'$$,
  'without the daily log section, there is no log', '0');
select t.expect_value($$select count(*)::text from daily_log_notes where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'nor its notes', '0');

select '── submitted is locked ──────────────────────────────────────────';

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_refused($$insert into daily_log_addenda (log_id, body) values ('b0000000-0000-4000-8000-000000133001', 'early')$$,
  'a draft takes no addenda: it is edited', 'addenda follow a submitted log');
select t.expect_rows($$update daily_logs set status = 'SUBMITTED', submitted_by_email = 'someone@else' where id = 'b0000000-0000-4000-8000-000000133001'$$,
  'the log is submitted', 1);
select t.expect_value($$select status || ':' || submitted_by_email || ':' || (submitted_at is not null) from daily_logs
                         where id = 'b0000000-0000-4000-8000-000000133001'$$,
  'by whoever submitted it, at the database''s time', 'SUBMITTED:chef@test.local:true');
select t.expect_refused($$update daily_logs set summary = 'rewritten' where id = 'b0000000-0000-4000-8000-000000133001'$$,
  'a submitted log cannot be edited', 'locked');
select t.expect_refused($$update daily_logs set status = 'DRAFT' where id = 'b0000000-0000-4000-8000-000000133001'$$,
  'nor reopened', 'locked');
select t.expect_refused($$update daily_log_notes set body = 'quietly better' where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'nor its notes', 'locked');
select t.expect_refused($$delete from daily_log_periods where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'nor its periods', 'locked');
select t.expect_refused($$insert into daily_log_links (log_id, note) values ('b0000000-0000-4000-8000-000000133001', 'late')$$,
  'nor added to', 'locked');
select t.expect_refused($$insert into daily_log_data_pulls (log_id, kind, source, payload) values ('b0000000-0000-4000-8000-000000133001', 'WEATHER', 'manual', '{}')$$,
  'nor re-pulled', 'locked');
select t.expect_refused($$delete from daily_logs where id = 'b0000000-0000-4000-8000-000000133001'$$,
  'nor deleted', 'is kept');

insert into daily_log_addenda (log_id, body, written_by_email, created_at)
values (:log, 'Covers were 97: two walk-ins seated late', 'someone@else', '2000-01-01');
select t.expect_value($$select written_by_email || ':' || (created_at > now() - interval '1 hour') from daily_log_addenda
                         where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'a correction is an addendum, with its author and time', 'chef@test.local:true');
select t.expect_refused($$update daily_log_addenda set body = 'x' where log_id = 'b0000000-0000-4000-8000-000000133001'$$,
  'and an addendum is not edited either', 'permission denied');

rollback;
