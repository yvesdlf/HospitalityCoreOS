-- ---------------------------------------------------------------------------
-- INS-007: metric thresholds raise an alert to whoever set them (0245)
-- ---------------------------------------------------------------------------
--   chef@   every section, Pay included
--   staff@  no Pay
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as unit from business_units where org_id = :'demo' order by code limit 1 \gset
update metric_alert_rules set enabled = false where org_id = :'demo';

-- 1 Feb 1998: one outlet, 40 covers. 2 Feb 1998: nothing recorded.
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into daily_takings (org_id, business_unit_id, channel_id, on_date, gross_amount, covers)
select :'demo', :'unit', (select id from revenue_channels where org_id = :'demo' order by code limit 1), date '1998-02-01', 1000, 40;

set local role authenticated;

select '── who may set one ───────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$insert into metric_alert_rules (org_id, metric, comparator, threshold)
    values ((select id from organizations where name = 'Demo Kitchen'), 'COVERS', 'BELOW', 50)$$,
  'somebody who cannot read Pay cannot set a threshold on figures behind it', 'row-level security');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into metric_alert_rules (id, org_id, business_unit_id, metric, comparator, threshold) values
  ('b0000000-0000-4000-8000-000000169001', :'demo', :'unit', 'COVERS', 'BELOW', 50),
  ('b0000000-0000-4000-8000-000000169002', :'demo', null, 'COVERS', 'ABOVE', 100);

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_rows($$update metric_alert_rules set threshold = 0 where id = 'b0000000-0000-4000-8000-000000169001'$$,
  'another person cannot change somebody''s threshold', 0);

select '── a day is checked ──────────────────────────────────────────────';
reset role;
select t.act_as_nobody();
select t.expect_value($$select public.evaluate_metric_alerts(now(), '1998-02-01')::text$$,
  'one rule crossed, one did not', '1');
select t.expect_value($$select subject || ' / ' || body from notifications where kind = 'METRIC_ALERT'
    and entity_id = (select id from metric_alert_events where rule_id = 'b0000000-0000-4000-8000-000000169001')$$,
  'the notice says what, where, when, the figure and the threshold',
  'Covers below 50 on Sunday 01 Feb / Covers for ' || (select name from business_units where id = :'unit') || ' on Sunday 01 Feb 1998 was 40, below your threshold of 50.');
select t.expect_value($$select (audience_user_id = 'a0000000-0000-0000-0000-000000000002')::text from notifications where kind = 'METRIC_ALERT'
    and entity_id = (select id from metric_alert_events where rule_id = 'b0000000-0000-4000-8000-000000169001')$$,
  'and goes to the person who set it', 'true');
select t.expect_value($$select public.evaluate_metric_alerts(now(), '1998-02-01')::text$$,
  'checking the same day again raises nothing new', '0');
select t.expect_value($$select public.evaluate_metric_alerts(now(), '1998-02-02')::text$$,
  'a day with no figures raises nothing: no number is not a low number', '0');

select '── as its author, on the author''s rights ────────────────────────';
delete from metric_alert_events where rule_id = 'b0000000-0000-4000-8000-000000169001';
update member_access set level = 'NONE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000002' and section_code = 'PAY' and business_unit_id is null;
select t.expect_value($$select public.evaluate_metric_alerts(now(), '1998-02-01')::text$$,
  'an author who can no longer read Pay is not told the figures', '0');
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000002' and section_code = 'PAY' and business_unit_id is null;
update member_access set level = 'NONE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000002' and section_code = 'REVENUE' and business_unit_id is null;
select t.expect_value($$select public.evaluate_metric_alerts(now(), '1998-02-01')::text$$,
  'nor one who can read Pay but not the takings: the check runs under row security, as they would', '0');
select t.expect_value($$select current_user::text || ' ' || coalesce(nullif(current_setting('request.jwt.claims', true), ''), 'none')$$,
  'and the checker''s own identity is back afterwards', 'postgres none');

select '── an author who has left ────────────────────────────────────────';
delete from organization_members where organization_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000002';
select public.evaluate_metric_alerts(now(), '1998-02-01');
select t.expect_value($$select string_agg(enabled::text, ' ') from metric_alert_rules where id::text like 'b0000000-0000-4000-8000-00000016900%'$$,
  'has their rules switched off', 'false false');

rollback;
