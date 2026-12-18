-- ---------------------------------------------------------------------------
-- HAC-008: HACCP compliance by period and place (0243)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as unit from business_units where org_id = :'demo' order by code limit 1 \gset

insert into haccp_forms (id, org_id, code, section, title, frequency, breach_severity, business_unit_id) values
  ('b0000000-0000-4000-8000-000000168001', :'demo', 'T168-A', 'T168', 'T-168 Fridge temps', 'DAILY', 'LOW', null),
  ('b0000000-0000-4000-8000-000000168002', :'demo', 'T168-B', 'T168', 'T-168 Bar cooler', 'DAILY', 'LOW', :'unit');

-- Week of Monday 6 Jan 2025, whole venue: four checks due.
--   6th done on time, 7th done late, 8th done on time with a breach, 9th missed.
-- One more in a far future week: not yet due. A task's period_end is the
-- day after: a record covers it when covers_date < period_end (0191).
insert into haccp_tasks (org_id, form_id, covers_date, period_end, due_at) values
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2025-01-06', '2025-01-07', '2025-01-06 12:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2025-01-07', '2025-01-08', '2025-01-07 12:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2025-01-08', '2025-01-09', '2025-01-08 12:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2025-01-09', '2025-01-10', '2025-01-09 12:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000168002', '2025-01-06', '2025-01-07', '2025-01-06 12:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2099-01-05', '2099-01-06', '2099-01-05 12:00+00');
insert into haccp_records (org_id, form_id, covers_date, completed_by_email, completed_at, breach, corrective_action) values
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2025-01-06', 'cook@test.local', '2025-01-06 09:00+00', false, null),
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2025-01-07', 'cook@test.local', '2025-01-07 15:00+00', false, null),
  (:'demo', 'b0000000-0000-4000-8000-000000168001', '2025-01-08', 'cook@test.local', '2025-01-08 08:00+00', true, 'Moved stock to the other fridge'),
  (:'demo', 'b0000000-0000-4000-8000-000000168002', '2025-01-06', 'bar@test.local', '2025-01-06 10:00+00', false, null);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── a week, by place ──────────────────────────────────────────────';
select t.expect_value($$select string_agg(concat_ws(' ', period_start, place = 'Whole venue', due, on_time, late, missed, not_yet, breaches, compliance_percent), ' | ' order by place = 'Whole venue')
    from haccp_compliance((select id from organizations where name = 'Demo Kitchen'), '2025-01-06', '2025-01-12', 'WEEK')
   where business_unit_id is null or business_unit_id = (select id from business_units where org_id = (select id from organizations where name = 'Demo Kitchen') order by code limit 1)$$,
  'on time, late, missed and breaches apart; late is not compliant; the unit apart from the venue',
  '2025-01-06 f 1 1 0 0 0 0 100.0 | 2025-01-06 t 4 2 1 1 0 1 50.0');

select '── what cannot yet be late is not counted ────────────────────────';
select t.expect_value($$select concat_ws(' ', due, not_yet, coalesce(compliance_percent::text, 'none'))
    from haccp_compliance((select id from organizations where name = 'Demo Kitchen'), '2099-01-01', '2099-01-31', 'MONTH')
   where business_unit_id is null$$,
  'a period with nothing yet due has no percentage, not 0 % and not 100 %', '0 1 none');

select '── by day ────────────────────────────────────────────────────────';
select t.expect_value($$select string_agg(compliance_percent::text, ' ' order by period_start)
    from haccp_compliance((select id from organizations where name = 'Demo Kitchen'), '2025-01-06', '2025-01-09', 'DAY')
   where business_unit_id is null$$,
  'each day on its own', '100.0 0.0 100.0 0.0');

select '── somebody without Hygiene ──────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from haccp_compliance((select id from organizations where name = 'Demo Kitchen'), '2025-01-06', '2025-01-12', 'WEEK')$$,
  'sees nothing at all, not a 0 % compliance', '0');

rollback;
