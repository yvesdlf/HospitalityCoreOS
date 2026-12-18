-- ---------------------------------------------------------------------------
-- Venue alerts on the critical control points, adjustable (0275)
-- ---------------------------------------------------------------------------
--   chef@   every section WRITE
--   staff@  given Hygiene WRITE here; no Pay
--   nobody@ no access
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-195', true);
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'HYGIENE' and business_unit_id is null;

-- 3 Mar 1998: two critical checks due (cooking 3.1 twice), one done and in
-- breach; a non-critical check (1.1) missed, which must not count.
insert into haccp_tasks (org_id, form_id, covers_date, period_end, due_at, shift_name)
select :'demo', f.id, date '1998-03-03', date '1998-03-04', timestamptz '1998-03-03 12:00+00', s
  from haccp_forms f cross join unnest(array['T195-AM', 'T195-PM']) s where f.org_id = :'demo' and f.code = '3.1';
insert into haccp_tasks (org_id, form_id, covers_date, period_end, due_at)
select :'demo', f.id, date '1998-03-03', date '1998-03-04', timestamptz '1998-03-03 12:00+00'
  from haccp_forms f where f.org_id = :'demo' and f.code = '1.1';
insert into haccp_records (org_id, form_id, covers_date, values, breach, breach_detail, corrective_action, completed_by_email)
select :'demo', f.id, date '1998-03-03', '{"Core temperature": 60}'::jsonb, true, 'T-195 60 °C', 'cooked on', 'chef@test.local'
  from haccp_forms f where f.org_id = :'demo' and f.code = '3.1';
-- The record completes the first open task for its form (link_haccp_tasks).

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── every venue starts with three ────────────────────────────────';
select t.expect_value($$select string_agg(metric || ' ' || comparator || ' ' || trim_scale(threshold), ', ' order by metric)
    from metric_alert_rules where created_by is null and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'any breach, any missed check, compliance below 95 %',
  'CCP_BREACHES ABOVE 0, CCP_CHECKS_MISSED ABOVE 0, CCP_COMPLIANCE_PERCENT BELOW 95');

select '── they count only the critical controls ────────────────────────';
select t.expect_value($$select concat_ws(' ', metric_value(org, null, 'CCP_BREACHES', '1998-03-03'),
                                        metric_value(org, null, 'CCP_CHECKS_MISSED', '1998-03-03'),
                                        metric_value(org, null, 'CCP_COMPLIANCE_PERCENT', '1998-03-03'),
                                        coalesce(metric_value(org, null, 'CCP_COMPLIANCE_PERCENT', '1998-03-04')::text, 'none'))
    from (select id as org from organizations where name = 'Demo Kitchen') o$$,
  'one breach, one missed, 50 % done; the missed non-critical check is not counted, and a day with none due is no figure',
  '1 1 50.0 none');

select '── Hygiene write adjusts them, without Pay ──────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$update metric_alert_rules set threshold = 90 where created_by is null and metric = 'CCP_COMPLIANCE_PERCENT'$$,
  'somebody with Hygiene write moves the venue threshold', 1);
select t.expect_value($$select count(*)::text from field_changes where table_name = 'metric_alert_rules' and field_name = 'threshold'
    and action = 'UPDATE' and changed_by_email = 'staff@test.local'$$,
  'and who changed it, when, is kept', '1');
select t.expect_refused($$update metric_alert_rules set metric = 'CCP_BREACHES' where created_by is null and metric = 'CCP_COMPLIANCE_PERCENT'$$,
  'a venue rule keeps its figure', 'keeps its figure');
select t.expect_refused($$insert into metric_alert_rules (org_id, metric, comparator, threshold)
    values ((select id from organizations where name = 'Demo Kitchen'), 'LABOUR_PERCENT', 'ABOVE', 30)$$,
  'Hygiene does not open the Pay figures', 'row-level security');
select t.expect_ok($$insert into metric_alert_rules (org_id, metric, comparator, threshold)
    values ((select id from organizations where name = 'Demo Kitchen'), 'CCP_BREACHES', 'ABOVE', 2)$$,
  'but a personal rule on a critical control is fine');
select t.expect_refused($$insert into metric_alert_rules (org_id, metric, comparator, threshold, created_by, created_by_email)
    values ((select id from organizations where name = 'Demo Kitchen'), 'CCP_BREACHES', 'ABOVE', 5, null, null)$$,
  'a person cannot make a venue rule over the API', 'row-level security');
reset role;
set local session_replication_role = replica;
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'HYGIENE' and business_unit_id is null;
set local session_replication_role = origin;
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$update metric_alert_rules set enabled = false where created_by is null$$,
  'somebody who can only read Hygiene sees them but cannot switch them off', 0);

select '── a crossing tells everybody who reads Hygiene ─────────────────';
reset role;
update metric_alert_rules set enabled = false where org_id = :'demo' and created_by is not null;
select t.act_as_nobody();
select t.expect_value($$select public.evaluate_metric_alerts(now(), '1998-03-03')::text$$,
  'breach, missed check and 50 % below 90 % all cross', '3');
select t.expect_value($$select count(*)::text || ' ' || bool_and(audience_user_id is null)::text || ' ' ||
      max(body) filter (where subject like 'Critical limit breaches%')
    from notifications where kind = 'CCP_ALERT'$$,
  'three notices, to no one person, saying it is the venue''s threshold',
  '3 true Critical limit breaches for the venue on Tuesday 03 Mar 1998 was 1, above the venue''s threshold of 0.');
select t.expect_value($$select public.evaluate_metric_alerts(now(), '1998-03-03')::text$$,
  'and once per rule per day', '0');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from notifications where kind = 'CCP_ALERT'$$,
  'Hygiene sees them', '3');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from notifications where kind = 'CCP_ALERT'$$,
  'somebody without it does not', '0');

rollback;
