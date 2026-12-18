-- ---------------------------------------------------------------------------
-- INT-008: weather and events from a feed (0272)
-- ---------------------------------------------------------------------------
begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
\set wx b0000000-0000-4000-8000-000000193001
\set ics b0000000-0000-4000-8000-000000193002
\set log b0000000-0000-4000-8000-000000193003
\set log2 b0000000-0000-4000-8000-000000193004
-- staff@ runs the daily log and has no Administration: the person who will
-- press "Use the forecast".
set local session_replication_role = replica;
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'DAILY_LOG' and business_unit_id is null;
set local session_replication_role = origin;
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── settings checked where they are stored ───────────────────────';
select t.expect_refused($$insert into integration_connections (provider, name, settings)
                          values ('WEATHER_METNO', 'T193 nowhere', '{"lat": 95, "lon": 10}')$$,
  'a latitude off the globe is refused', 'latitude between');
select t.expect_refused($$insert into integration_connections (provider, name, settings)
                          values ('EVENTS_ICS', 'T193 plain', '{"url": "http://events.example.test/cal.ics"}')$$,
  'a calendar over plain http is refused', 'https address');
select t.expect_rows(format($$insert into integration_connections (id, provider, name, settings)
                        values (%L, 'WEATHER_METNO', 'T193 weather', '{"lat": 59.913868123, "lon": 10.752245}')$$, :'wx'),
  'a weather feed is added', 1);
select t.expect_value(format($$select settings->>'lat' from integration_connections where id = %L$$, :'wx'),
  'its coordinates are cut to four decimals, as the provider requires', '59.9138');
select t.expect_rows(format($$insert into integration_connections (id, provider, name, settings)
                        values (%L, 'EVENTS_ICS', 'T193 calendar', '{"url": "https://events.example.test/cal.ics"}')$$, :'ics'),
  'a calendar feed is added', 1);

select '── a forecast: the newest issue wins ─────────────────────────────';
select t.expect_value(format($$select public.record_weather_day(%L, date '1999-03-01', 4, 11, 2.5, 'rain', '1999-02-28 06:00+00')$$, :'wx'),
  'the first forecast for a day is added', 'ADDED');
select t.expect_value(format($$select public.record_weather_day(%L, date '1999-03-01', 5, 12, 0, 'clearsky_day', '1999-02-28 12:00+00')$$, :'wx'),
  'a newer issue replaces it', 'UPDATED');
select t.expect_value(format($$select public.record_weather_day(%L, date '1999-03-01', 1, 2, 9, 'snow', '1999-02-28 09:00+00')$$, :'wx'),
  'an older issue arriving late is kept out', 'KEPT');
select t.expect_value(format($$select symbol_code || ' ' || temp_max_c from weather_days where connection_id = %L$$, :'wx'),
  'so the day shows the newest forecast', 'clearsky_day 12.0');
select t.expect_refused(format($$select public.record_weather_day(%L, date '1999-03-02', 1, 2, 0, 'x', now())$$, :'ics'),
  'a calendar connection cannot write weather', 'not a weather feed');
select t.expect_refused($$insert into weather_days (org_id, connection_id, on_date, issued_at, provider, attribution)
                          select org_id, id, date '1999-03-05', now(), 'me', 'me' from integration_connections where name = 'T193 weather'$$,
  'nobody writes the table directly', 'permission denied');

select '── events: the feed''s rows, never a person''s ───────────────────';
insert into known_events (org_id, on_date, name, note) values (:'demo', date '1999-03-10', 'T193 typed by hand', 'ours');
select t.expect_value(format($$select public.record_feed_event(%L, 'uid-1', date '1999-03-10', 'T193 Marathon')$$, :'ics'), 'a new event is added', 'ADDED');
update known_events set covers_extra = 40 where external_uid = 'uid-1';
select t.expect_value(format($$select public.record_feed_event(%L, 'uid-1', date '1999-03-11', 'T193 City marathon')$$, :'ics'),
  'the feed moving it updates the same row', 'UPDATED');
select t.expect_value($$select on_date || ' ' || name || ' +' || covers_extra from known_events where external_uid = 'uid-1'$$,
  'name and day are the feed''s, the covers adjustment stays the person''s', '1999-03-11 T193 City marathon +40.00');
select t.expect_value(format($$select public.record_feed_event(%L, 'uid-1', date '1999-03-11', null, true)$$, :'ics'),
  'cancelled after somebody planned around it, it is flagged, not deleted', 'FLAGGED');
select t.expect_value(format($$select public.record_feed_event(%L, 'uid-1', date '1999-03-11', 'T193 City marathon')$$, :'ics'),
  'back in the calendar, it loses the flag', 'UPDATED');
select t.expect_value($$select name from known_events where external_uid = 'uid-1'$$,
  'and carries the feed''s name again', 'T193 City marathon');
select t.expect_value(format($$select public.record_feed_event(%L, 'uid-2', date '1999-03-12', 'T193 Fair')$$, :'ics'), 'another event', 'ADDED');
select t.expect_value(format($$select public.record_feed_event(%L, 'uid-2', date '1999-03-12', null, true)$$, :'ics'),
  'cancelled with nothing planned, it goes', 'REMOVED');
select t.expect_value($$select count(*)::text from known_events where name = 'T193 typed by hand' and note = 'ours'$$,
  'the hand-typed event on the same day is untouched', '1');

select '── what the calendar no longer has ──────────────────────────────';
select public.record_feed_event(:'ics', 'multi@1999-03-20', date '1999-03-20', 'T193 Expo');
select public.record_feed_event(:'ics', 'multi@1999-03-21', date '1999-03-21', 'T193 Expo');
select public.record_feed_event(:'ics', 'dropped', date '1999-03-25', 'T193 Quietly dropped');
select public.record_feed_event(:'ics', 'past', date '1999-03-02', 'T193 Long gone');
select t.expect_value(format($$select public.reconcile_feed_events(%L, array['uid-1', 'multi@1999-03-21', 'multi@1999-03-22'], date '1999-03-05')::text$$, :'ics'),
  'after a pull, future rows the feed no longer has, that nobody planned around, go', '{"flagged": 0, "removed": 2}');
select t.expect_value($$select string_agg(external_uid, ',' order by external_uid) from known_events where name like '%T193%' and external_uid is not null$$,
  'a moved multi-day event loses its old day; a dropped one goes; a past one stays', 'multi@1999-03-21,past,uid-1');
update known_events set covers_extra = 5 where external_uid = 'multi@1999-03-21';
select public.reconcile_feed_events(:'ics', array['uid-1'], date '1999-03-05');
select t.expect_value($$select name from known_events where external_uid = 'multi@1999-03-21'$$,
  'one somebody planned around is flagged rather than deleted', 'No longer in the calendar: T193 Expo');

select '── a feed moved elsewhere forgets its forecasts ─────────────────';
select public.record_weather_day(:'wx', date '1999-04-01', 1, 2, 0, 'fog', '1999-03-31 06:00+00');
update integration_connections set settings = settings || '{"lat": 25.2}' where id = :'wx';
select t.expect_value(format($$select count(*)::text from weather_days where connection_id = %L and on_date = date '1999-04-01'$$, :'wx'),
  'moving the coordinates clears the old place''s forecasts', '0');
update integration_connections set name = 'T193 weather renamed' where id = :'wx';
select public.record_weather_day(:'wx', date '1999-03-01', 5, 12, 0, 'clearsky_day', '1999-02-28 12:00+00');
update integration_connections set name = 'T193 weather' where id = :'wx';
select t.expect_value(format($$select count(*)::text from weather_days where connection_id = %L$$, :'wx'),
  'a rename does not', '1');

select '── the daily log takes the forecast, never over a typed one ─────';
insert into daily_logs (id, org_id, on_date) values (:'log', :'demo', date '1999-03-01');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value(format($$select public.pull_daily_log_weather(%L)::text$$, :'log'),
  'somebody who runs the daily log, without Administration, pulls the day''s forecast', 'true');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value(format($$select source || ' ' || (payload->>'forecast') || ' ' || (payload->>'high_c') from daily_log_data_pulls where log_id = %L and kind = 'WEATHER'$$, :'log'),
  'credited to its source and marked a forecast', 'MET Norway true 12.0');
insert into daily_logs (id, org_id, on_date) values (:'log2', :'demo', date '1999-03-01' + 400);
insert into daily_log_data_pulls (log_id, kind, source, payload) values (:'log2', 'WEATHER', 'manual', '{"conditions": "hail"}');
select t.expect_refused(format($$select public.pull_daily_log_weather(%L)$$, :'log2'),
  'where a person typed the weather, the feed does not replace it', 'typed in by a person');

select '── who may drive a feed ──────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused(format($$select public.record_weather_day(%L, date '1999-03-03', 1, 2, 0, 'x', now())$$, :'wx'),
  'somebody without Administration cannot write a forecast', 'only an administrator');
select t.expect_refused(format($$select public.record_feed_event(%L, 'uid-9', date '1999-03-03', 'Fake')$$, :'ics'),
  'nor an event', 'only an administrator');
select t.expect_refused(format($$select public.reconcile_feed_events(%L, array[]::text[], date '1999-01-01')$$, :'ics'),
  'nor clear a feed''s events', 'only an administrator');
select t.expect_value($$select count(*)::text from weather_days where on_date = date '1999-03-01'$$,
  'but anyone in the venue can read the weather', '1');
rollback;
