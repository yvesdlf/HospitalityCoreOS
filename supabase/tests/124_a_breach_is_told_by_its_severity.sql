-- ---------------------------------------------------------------------------
-- HAC-006: a breach is graded, and who is told depends on the grade (0188, 0189)
-- ---------------------------------------------------------------------------
-- Before 0188 a failed HACCP check told nobody: the record sat in the list
-- until somebody opened it. The spec: critical, high, medium and low route
-- differently, and a critical one reaches the duty manager through quiet
-- hours.
--
--   chef@   CHEF, every section WRITE (fixtures)
--   owner@  OWNER of Demo Kitchen
--   form 1.1 is not a CCP (MEDIUM by default); 3.7 is (CRITICAL by default)
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-124', true);
delete from notifications where kind in ('HACCP_CRITICAL', 'HACCP_BREACH');

select '── the defaults ──────────────────────────────────────────────────';

select t.expect_value($$select string_agg(severity::text || '>' || coalesce(audience_role::text, 'nobody'), ' ' order by severity)
                          from haccp_alert_routes where org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a venue starts with critical and high to managers, medium to chefs, low on the record only',
  'LOW>nobody MEDIUM>CHEF HIGH>ADMIN CRITICAL>ADMIN');
select t.expect_value($$select string_agg(code || '=' || breach_severity::text, ' ' order by code) from haccp_forms
                          where code in ('1.1', '3.7') and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a CCP form starts critical, any other medium', '1.1=MEDIUM 3.7=CRITICAL');
select t.expect_value($$select always_deliver::text from notification_kind_rules
                          where kind = 'HACCP_CRITICAL' and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a critical breach ignores preferences and quiet hours', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── a breach is graded from its form and told ─────────────────────';

insert into haccp_records (form_id, covers_date, values, breach, breach_detail, corrective_action)
select id, current_date, '{}'::jsonb, true, 'T-124 walk-in at 9 °C', 'T-124 moved stock'
  from haccp_forms where code = '3.7' and org_id = (select id from organizations where name = 'Demo Kitchen');
insert into haccp_records (form_id, covers_date, values, breach, breach_detail, corrective_action, severity)
select id, current_date, '{}'::jsonb, true, 'T-124 not cleaned', 'T-124 cleaned at 3', 'LOW'
  from haccp_forms where code = '1.1' and org_id = (select id from organizations where name = 'Demo Kitchen');
-- Nobody ticked breach here: the limits catch it (decide_haccp_breach), and
-- the grade has to follow what they decided, not what was sent.
insert into haccp_records (form_id, covers_date, values, breach, corrective_action)
select id, current_date, '{"Bar fridge":"9"}'::jsonb, false, 'T-124 bar fridge emptied'
  from haccp_forms where code = '3.7' and org_id = (select id from organizations where name = 'Demo Kitchen');
insert into haccp_records (form_id, covers_date, values, breach)
select id, current_date, '{}'::jsonb, false
  from haccp_forms where code = '1.1' and org_id = (select id from organizations where name = 'Demo Kitchen');

reset role;
select t.expect_value($$select string_agg(coalesce(severity::text, 'none'), ' ' order by breach_detail nulls last)
                          from haccp_records where breach_detail like 'T-124%' or breach_detail like 'Bar fridge read 9%'
                             or (not breach and covers_date = current_date and completed_by_email = 'chef@test.local')$$,
  'graded from the form, whatever the recorder sent, a breach the limits caught too, and a pass has no grade',
  'CRITICAL MEDIUM CRITICAL none');
select t.expect_value($$select string_agg(kind::text || '>' || audience_role::text, ' ' order by kind::text) from notifications
                          where kind in ('HACCP_CRITICAL', 'HACCP_BREACH')$$,
  'the critical ones to the managers, the medium one to the chefs, the pass to nobody',
  'HACCP_BREACH>CHEF HACCP_CRITICAL>ADMIN HACCP_CRITICAL>ADMIN');
select t.expect_value($$select subject from notifications where kind = 'HACCP_CRITICAL' and subject like '%walk-in%'$$,
  'the notice says what failed and where', 'Critical breach: Temperature Monitoring — T-124 walk-in at 9 °C');
set local role authenticated;

select t.expect_refused($$update haccp_records set severity = 'LOW' where breach_detail = 'T-124 walk-in at 9 °C'$$,
  'the grade of a breach is not lowered afterwards', 'cannot be changed');

select '── a low breach is on the record and tells nobody ────────────────';

reset role;
update haccp_forms set breach_severity = 'LOW'
 where code = '1.1' and org_id = (select id from organizations where name = 'Demo Kitchen');
set local role authenticated;
insert into haccp_records (form_id, covers_date, values, breach, breach_detail, corrective_action)
select id, current_date, '{}'::jsonb, true, 'T-124 low', 'T-124 fixed'
  from haccp_forms where code = '1.1' and org_id = (select id from organizations where name = 'Demo Kitchen');
reset role;
select t.expect_value($$select (select severity::text from haccp_records where breach_detail = 'T-124 low') || ' ' || count(*)
                          from notifications where kind in ('HACCP_CRITICAL', 'HACCP_BREACH')$$,
  'graded low, and still three notices', 'LOW 3');
set local role authenticated;

select '── a cooling batch that fails is critical ────────────────────────';

insert into cooling_logs (id, org_id, product_description, start_temperature_c, started_at) values
  ('b0000000-0000-4000-8000-000000124001', (select id from organizations where name = 'Demo Kitchen'), 'T-Stock 124', 85, now() - interval '7 hours');
update cooling_logs set finished_at = now(), corrective_action = 'T-124 discarded'
 where id = 'b0000000-0000-4000-8000-000000124001';
reset role;
select t.expect_value($$select count(*)::text || ' ' || bool_and(subject like 'Critical breach: cooling T-Stock 124 — No two-hour reading was taken by %')::text
                          from notifications where kind = 'HACCP_CRITICAL' and entity_id = 'b0000000-0000-4000-8000-000000124001'$$,
  'a cooling breach reaches the managers as critical, saying what was missed', '1 true');
set local role authenticated;

select '── a stage that passes unread is told while the batch is open ───';

insert into cooling_logs (id, org_id, product_description, start_temperature_c, started_at) values
  ('b0000000-0000-4000-8000-000000124002', (select id from organizations where name = 'Demo Kitchen'), 'T-Rice 124', 80, now() - interval '3 hours');
reset role;
select t.expect_value($$select chase_overdue_cooling()::text$$, 'the sweep finds the open batch past its two-hour reading', '1');
select t.expect_value($$select chase_overdue_cooling()::text$$, 'a second sweep says nothing new', '0');
select t.expect_value($$select count(*)::text from notifications where kind = 'HACCP_CRITICAL'
                          and entity_id = 'b0000000-0000-4000-8000-000000124002'
                          and subject like 'Critical breach: cooling T-Rice 124 — the two-hour reading was due at %'$$,
  'and the managers were told once, as critical', '1');
set local role authenticated;
select t.expect_refused($$select chase_overdue_cooling()$$,
  'the sweep is the timer''s, not anybody''s to run', 'permission denied');

select '── critical reaches somebody who muted everything ────────────────';

reset role;
insert into notification_preferences (org_id, user_id, kind, channel_kind, enabled)
values ((select id from organizations where name = 'Demo Kitchen'), 'a0000000-0000-0000-0000-000000000001', null, null, false);
select t.expect_value($$select wants_notification(o.id, 'a0000000-0000-0000-0000-000000000001', 'HACCP_CRITICAL', 'EMAIL')::text || ' ' ||
                               wants_notification(o.id, 'a0000000-0000-0000-0000-000000000001', 'HACCP_BREACH', 'EMAIL')::text
                          from organizations o where o.name = 'Demo Kitchen'$$,
  'the owner muted everything: a critical breach still reaches them, a lesser one does not', 'true false');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── who may change the routing ────────────────────────────────────';

select t.expect_rows($$update haccp_alert_routes set audience_role = 'CHEF' where severity = 'HIGH'$$,
  'chef@ is not an admin: nothing changes', 0);
reset role;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_rows($$update haccp_alert_routes set audience_role = null where severity = 'MEDIUM'$$,
  'the owner may make medium a record-only grade', 1);
select t.expect_refused($$update haccp_alert_routes set audience_role = null where severity = 'CRITICAL'$$,
  'but a critical breach always tells somebody', 'critical');

select '── the notices are filed with hygiene ────────────────────────────';

select t.expect_value($$select notification_section('HACCP_CRITICAL') || ' ' || notification_section('HACCP_BREACH')$$,
  'read by who reads hygiene', 'HYGIENE HYGIENE');

rollback;
