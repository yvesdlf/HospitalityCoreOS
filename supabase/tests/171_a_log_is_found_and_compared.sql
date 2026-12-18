-- ---------------------------------------------------------------------------
-- LOG-008: daily log history and search (0247)
-- ---------------------------------------------------------------------------
--   chef@   every section
--   staff@  Daily log read, no Revenue
--   nobody@ nothing
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'DAILY_LOG' and business_unit_id is null;

-- Two Mondays. The later one had its covers corrected from 80 to 97.
insert into daily_logs (id, org_id, on_date, summary) values
  ('b0000000-0000-4000-8000-000000171001', :'demo', '1998-03-02', 'Busy lunch, sold 50% of the specials by one'),
  ('b0000000-0000-4000-8000-000000171002', :'demo', '1998-02-23', repeat('Quiet. ', 30) || 'The walk-in alarm went off at nine. ' || repeat('Nothing else. ', 30));
insert into daily_log_notes (org_id, log_id, body) values
  (:'demo', 'b0000000-0000-4000-8000-000000171001', 'Baked 500 rolls');
insert into daily_log_data_pulls (org_id, log_id, kind, source, payload, override_value, override_reason, taken_at) values
  (:'demo', 'b0000000-0000-4000-8000-000000171001', 'COVERS', 'daily_takings', '{"covers": 60}', null, null, '1998-03-02 20:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000171001', 'COVERS', 'daily_takings', '{"covers": 80}', 97, 'a party paid on one bill', '1998-03-02 23:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000171001', 'SALES', 'daily_takings', '{"net": "4200.50000"}', null, null, '1998-03-02 23:00+00'),
  (:'demo', 'b0000000-0000-4000-8000-000000171002', 'COVERS', 'daily_takings', '{"covers": null}', null, null, '1998-02-23 23:00+00');

set local role authenticated;

select '── history ───────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select string_agg(concat_ws(' ', on_date, coalesce(trim_scale(covers)::text, 'unknown'), coalesce(trim_scale(net_sales)::text, 'hidden'), note_count), ' | ' order by on_date)
    from daily_log_history((select id from organizations where name = 'Demo Kitchen'), '1998-02-01', '1998-03-31')$$,
  'the newest pull, with its correction; unknown covers stay unknown', '1998-02-23 unknown hidden 0 | 1998-03-02 97 4200.5 1');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(concat_ws(' ', on_date, coalesce(trim_scale(covers)::text, 'unknown'), coalesce(trim_scale(net_sales)::text, 'hidden')), ' | ' order by on_date)
    from daily_log_history((select id from organizations where name = 'Demo Kitchen'), '1998-02-01', '1998-03-31')$$,
  'a reader without Revenue gets the log and the covers, but not the sales', '1998-02-23 unknown hidden | 1998-03-02 97 hidden');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from daily_log_history((select id from organizations where name = 'Demo Kitchen'), '1998-02-01', '1998-03-31')$$,
  'somebody without the daily log gets nothing', '0');
select t.expect_value($$select count(*)::text from daily_log_search((select id from organizations where name = 'Demo Kitchen'), 'lunch')$$,
  'nor finds anything in it', '0');

select '── search ────────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(on_date || ' ' || found_in, ', ') from daily_log_search((select id from organizations where name = 'Demo Kitchen'), '50%')$$,
  'a percent sign is a percent sign, not "anything": the 500 rolls are not a match', '1998-03-02 Summary');
select t.expect_value($$select string_agg(on_date || ' ' || found_in, ', ') from daily_log_search((select id from organizations where name = 'Demo Kitchen'), 'ROLLS')$$,
  'notes are searched, whatever the case', '1998-03-02 Note');
select t.expect_value($$select concat_ws(' ', left(excerpt, 1), right(excerpt, 1), excerpt like '%Quiet. The walk-in alarm went off at nine. Nothing%', length(excerpt) <= 135)
    from daily_log_search((select id from organizations where name = 'Demo Kitchen'), 'walk-in alarm')$$,
  'a long entry is shown around the match, cut at both ends and marked where it was cut', '… … t t');
select t.expect_value($$select count(*)::text from daily_log_search((select id from organizations where name = 'Demo Kitchen'), ' a ')$$,
  'one letter is not a search', '0');

rollback;
