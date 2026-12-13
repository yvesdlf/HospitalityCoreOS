-- ---------------------------------------------------------------------------
-- LOG-004: the day's figures pulled into the log (0200)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
\set log '''b0000000-0000-4000-8000-000000134001'''
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

insert into daily_logs (id, org_id, on_date) values (:log, :'demo', date '1999-02-01');

select '── a day with no takings is unknown, not empty ──────────────────';

select public.pull_daily_log_figures(:log);
select t.expect_value($$select coalesce(payload ->> 'covers', 'unknown') || ':' || (payload ->> 'takings_rows')
                         from daily_log_data_pulls where log_id = 'b0000000-0000-4000-8000-000000134001' and kind = 'COVERS'$$,
  'no takings recorded reads as unknown covers, never as nobody came', 'unknown:0');
select t.expect_value($$select coalesce(payload ->> 'gross', 'unknown') from daily_log_data_pulls
                         where log_id = 'b0000000-0000-4000-8000-000000134001' and kind = 'SALES'$$,
  'and unknown sales', 'unknown');

select '── the figures, from the takings ───────────────────────────────';

insert into daily_takings (org_id, business_unit_id, channel_id, on_date, gross_amount, commission_amount, covers)
select :'demo', b.id, c.id, date '1999-02-01', v.gross, v.comm, v.covers
  from (values (1, 1500000.50::numeric, null::numeric, 40), (2, 800000::numeric, 120000::numeric, 22)) v(n, gross, comm, covers)
  join lateral (select id from business_units where org_id = (select id from organizations where name = 'Demo Kitchen') order by code limit 1) b on true
  join lateral (select id from revenue_channels where org_id = (select id from organizations where name = 'Demo Kitchen') order by code offset v.n - 1 limit 1) c on true;

select public.pull_daily_log_figures(:log);
select t.expect_value($$select payload ->> 'covers' from daily_log_data_pulls
                         where log_id = 'b0000000-0000-4000-8000-000000134001' and kind = 'COVERS' order by taken_at desc limit 1$$,
  'covers are the day''s takings added up', '62');
select t.expect_value($$select (payload ->> 'gross') || '/' || (payload ->> 'net') || ':' || source from daily_log_data_pulls
                         where log_id = 'b0000000-0000-4000-8000-000000134001' and kind = 'SALES' order by taken_at desc limit 1$$,
  'sales gross and net to the cent, and where they came from', '2300000.50000/2180000.50000:daily_takings');
select t.expect_value($$select count(*)::text from daily_log_data_pulls where log_id = 'b0000000-0000-4000-8000-000000134001'$$,
  'a second pull sits beside the first rather than replacing it', '4');

select '── without Revenue: covers, and no sales row at all ─────────────';

reset role;
select t.act_as_nobody();
delete from member_access where user_id = 'a0000000-0000-0000-0000-000000000002' and org_id = :'demo' and section_code = 'REVENUE';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_value($$select array_to_string(public.pull_daily_log_figures('b0000000-0000-4000-8000-000000134001'), ',')$$,
  'a manager without Revenue still pulls covers, and no sales', 'COVERS');
reset role;
select t.act_as_nobody();
select t.expect_value($$select count(*)::text from daily_log_data_pulls where log_id = 'b0000000-0000-4000-8000-000000134001' and kind = 'SALES'$$,
  'nothing for sales was written on their behalf', '2');

select '── who may pull, and when ──────────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_refused($$select public.pull_daily_log_figures('b0000000-0000-4000-8000-000000134001')$$,
  'somebody without the log cannot pull into it, or learn that it exists', 'no such log');

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
update daily_logs set status = 'SUBMITTED' where id = :log;
select t.expect_refused($$select public.pull_daily_log_figures('b0000000-0000-4000-8000-000000134001')$$,
  'a submitted log is not re-pulled', 'locked');

rollback;
