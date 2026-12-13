-- ---------------------------------------------------------------------------
-- LOG-007: a submitted day's log is shared, in the app and by email (0202)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
\set log '''b0000000-0000-4000-8000-000000135001'''
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

insert into daily_logs (id, org_id, on_date, summary) values (:log, :'demo', date '1999-03-01', 'Busy lunch, quiet dinner.');
insert into daily_log_periods (log_id, service, person_in_charge_name) values (:log, 'Lunch', 'Sam Duty');
insert into daily_log_notes (log_id, body) values (:log, 'Walk-in door seal torn');
insert into daily_log_notes (log_id, business_unit_id, body)
select :log, id, 'Bar ran out of limes' from business_units where org_id = :'demo' order by code limit 1;
insert into daily_log_data_pulls (log_id, kind, source, payload, override_value, override_reason)
values (:log, 'COVERS', 'daily_takings', '{"covers": 80}', 97, 'A party paid through the bar');
insert into daily_log_data_pulls (log_id, kind, source, payload)
values (:log, 'SALES', 'daily_takings', '{"gross": "4321.00000", "net": "4000.00000"}');

reset role;
select t.act_as_nobody();
-- An email channel switched on, with the address the venue gave it (0031, 0033).
insert into message_channels (org_id, kind, name, enabled, config)
values (:'demo', 'EMAIL', 'Email', true, '{"default_recipient": "managers@demo.test"}')
on conflict (org_id, kind) do update set enabled = true, kinds = '{}', config = excluded.config;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── a draft is not shared ───────────────────────────────────────';

select t.expect_refused($$select public.share_daily_log('b0000000-0000-4000-8000-000000135001')$$,
  'a draft cannot be shared: what is sent must not change afterwards', 'once it is submitted');

update daily_logs set status = 'SUBMITTED' where id = :log;

select '── shared: one notice, the digest in its body ───────────────────';

select public.share_daily_log(:log, 'Engineer needed for the walk-in.');
reset role;
select t.act_as_nobody();
select t.expect_value($$select count(*)::text || ':' || min(subject) from notifications
                         where kind = 'DAILY_LOG_SHARED' and entity_id = 'b0000000-0000-4000-8000-000000135001'$$,
  'sharing raises one notice about this log', '1:Daily log, Monday 01 Mar 1999');
select t.expect_value($$select (body like 'Engineer needed for the walk-in.' || E'\n' || '(chef@test.local)%')::text
                         from notifications where kind = 'DAILY_LOG_SHARED' and entity_id = 'b0000000-0000-4000-8000-000000135001'$$,
  'the sharer''s note comes first, signed', 'true');
select t.expect_value($$select concat_ws('|',
                           body like '%In charge: Lunch, Sam Duty%',
                           body like '%Covers: 97 (the takings said 80: A party paid through the bar).%',
                           body like '%Summary: Busy lunch, quiet dinner.%',
                           body like '%- Walk-in door seal torn%')
                         from notifications where kind = 'DAILY_LOG_SHARED' and entity_id = 'b0000000-0000-4000-8000-000000135001'$$,
  'the digest says who was in charge, both covers figures, the summary and venue-wide notes', 't|t|t|t');
select t.expect_value($$select concat_ws('|', body like '%4321%', body like '%limes%', body like '%1 more note for single outlets%')
                         from notifications where kind = 'DAILY_LOG_SHARED' and entity_id = 'b0000000-0000-4000-8000-000000135001'$$,
  'no sales figure and no single outlet''s note leave the log; it says one more note is there', 'f|f|t');
select t.expect_value($$select d.status || ':' || d.destination from message_deliveries d
                           join notifications n on n.id = d.notification_id
                         where n.kind = 'DAILY_LOG_SHARED' and n.entity_id = 'b0000000-0000-4000-8000-000000135001' and d.kind = 'EMAIL'$$,
  'the digest is queued to the venue''s email address', 'PENDING:managers@demo.test');

-- People is where an unregistered kind falls back to (0187), so a reader of
-- People without the log is the one a missing registry row would let in.
delete from member_access where user_id = 'a0000000-0000-0000-0000-000000000003' and org_id = :'demo' and section_code = 'PEOPLE';
insert into member_access (user_id, org_id, section_code, level)
values ('a0000000-0000-0000-0000-000000000003', :'demo', 'PEOPLE', 'READ');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_value($$select count(*)::text from notifications where kind = 'DAILY_LOG_SHARED'
                         and entity_id = 'b0000000-0000-4000-8000-000000135001'$$,
  'somebody without the daily log does not see the notice in the app', '0');
reset role;
select t.act_as_nobody();

select '── who may share ───────────────────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_refused($$select public.share_daily_log('b0000000-0000-4000-8000-000000135001')$$,
  'somebody without the log cannot share it, or learn that it exists', 'no such log');
select t.expect_refused($$select public.daily_log_digest('b0000000-0000-4000-8000-000000135001')$$,
  'the digest, which reads past row security, cannot be called directly', 'permission denied');

reset role;
select t.act_as_nobody();
update member_access set level = 'READ' where user_id = 'a0000000-0000-0000-0000-000000000002' and org_id = :'demo' and section_code = 'DAILY_LOG';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_refused($$select public.share_daily_log('b0000000-0000-4000-8000-000000135001')$$,
  'a reader of the log cannot share it', 'needs write access');

rollback;
