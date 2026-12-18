-- ---------------------------------------------------------------------------
-- INT-008: weather and events come in from a feed, behind the adapter
-- interface, and a failed feed changes nothing a person typed
-- ---------------------------------------------------------------------------
-- Provider (decided on yves's behalf, DECISIONS.md 2026-12-18): MET Norway's
-- Locationforecast. Free including commercial use, under CC BY 4.0, so every
-- screen that shows it credits it. Open-Meteo's free tier is non-commercial
-- only and was not chosen; another provider is another adapter behind the
-- same interface (apps/web/src/engine/adapters/weather.ts).
--
-- Events: there is no free, licensed events feed to choose on anybody's
-- behalf. The adapter reads a calendar feed (iCalendar, the format every
-- city, venue and ticketing calendar exports) that the venue names, and
-- writes known_events (0107), which the forecast already reads.
--
--   weather_days   one row per connection per day: the latest forecast the
--                  provider issued for that day. A forecast, and labelled
--                  as one: it is what MET Norway expected, not what fell.
--                  Written only through record_weather_day, by the runner or
--                  an ADMIN writer; read by anyone in the venue (the weather
--                  is not a secret). Awaiting yves's sign-off.
--
-- Idempotency (0224's integration_items applies a key once): a weather item
-- is keyed on the day AND the provider's issue time, so a newer forecast is
-- a new key and is applied, and the same forecast fetched twice is not. An
-- older forecast arriving late never replaces a newer one.
--
-- known_events gains source_connection_id and external_uid. A row with no
-- source was typed by a person and the feed never touches it. A feed row's
-- name and date are the feed's; its covers adjustment and note are the
-- person's, and a re-pull keeps them. An event the feed cancels is deleted
-- only if nobody adjusted it; otherwise it stays, noted as cancelled, for
-- the person to decide.
--
-- The daily log: pull_daily_log_weather copies the day's forecast into the
-- log as a WEATHER pull, credited to its source. It is a separate function
-- rather than a line in pull_daily_log_figures, and it refuses where somebody
-- has already typed the weather: what a person recorded on the night is
-- never put behind a feed's number.
-- ---------------------------------------------------------------------------

alter table public.integration_connections drop constraint integration_connections_provider_check;
alter table public.integration_connections add constraint integration_connections_provider_check
  check (provider in ('TILL_FILE', 'SIMPHONY', 'TEST', 'WEATHER_METNO', 'EVENTS_ICS'));

/*
 * The settings a feed needs, checked where they are stored. Coordinates to
 * four decimals at most, because MET Norway refuses more (its terms); a
 * calendar address over https only, because the runner fetches it.
 */
create or replace function public.check_feed_settings()
returns trigger language plpgsql set search_path = '' as $$
declare lat numeric; lon numeric; u text;
begin
  if new.provider = 'WEATHER_METNO' then
    begin
      lat := (new.settings->>'lat')::numeric;
      lon := (new.settings->>'lon')::numeric;
    exception when others then
      raise exception 'a weather feed needs a latitude and longitude as numbers' using errcode = '22023';
    end;
    if lat is null or lon is null or lat not between -90 and 90 or lon not between -180 and 180 then
      raise exception 'a weather feed needs a latitude between -90 and 90 and a longitude between -180 and 180' using errcode = '22023';
    end if;
    new.settings := new.settings || jsonb_build_object('lat', trunc(lat, 4), 'lon', trunc(lon, 4));
  elsif new.provider = 'EVENTS_ICS' then
    u := new.settings->>'url';
    if u is null or u !~* '^https://[^/\s]+' then
      raise exception 'a calendar feed needs an https address' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

create trigger integration_connections_feed_settings
  before insert or update of provider, settings on public.integration_connections
  for each row execute function public.check_feed_settings();

-- ── Weather ─────────────────────────────────────────────────────────────────
-- (the forget-on-move trigger follows the table)

create table public.weather_days (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null references public.integration_connections(id) on delete cascade,
  on_date date not null,
  temp_min_c numeric(5,1),
  temp_max_c numeric(5,1),
  precipitation_mm numeric(6,1),
  symbol_code text,
  issued_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  -- The provider's Last-Modified, sent back as If-Modified-Since so an
  -- unchanged forecast is not downloaded again (MET Norway's terms).
  source_last_modified text,
  provider text not null,
  attribution text not null,
  -- Copied from the connection so the daily log can prefer a venue-wide
  -- feed without reading integration_connections, which only
  -- Administration may (0224). Found by running the pull as a duty manager.
  venue_wide boolean not null default true,
  unique (connection_id, on_date),
  check (temp_min_c is null or temp_max_c is null or temp_min_c <= temp_max_c),
  check (precipitation_mm is null or precipitation_mm >= 0)
);

alter table public.weather_days enable row level security;
create policy weather_days_read on public.weather_days for select to authenticated
  using (org_id in (select public.auth_org_ids()));
grant select on public.weather_days to authenticated;
grant select on public.weather_days to service_role;

create or replace function public.record_weather_day(
  p_connection uuid, p_on_date date, p_temp_min numeric, p_temp_max numeric,
  p_precipitation numeric, p_symbol text, p_issued_at timestamptz,
  p_last_modified text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  prior timestamptz;
begin
  select id, org_id, provider, active, business_unit_id into c from public.integration_connections where id = p_connection;
  if c is null or not public.integration_may_drive(c.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if c.provider <> 'WEATHER_METNO' then
    raise exception 'this connection is not a weather feed' using errcode = '22023';
  end if;
  if p_on_date is null or p_issued_at is null then
    raise exception 'a forecast needs its day and when it was issued' using errcode = '22023';
  end if;

  select issued_at into prior from public.weather_days where connection_id = p_connection and on_date = p_on_date;
  if prior is not null and prior >= p_issued_at then
    return 'KEPT';
  end if;

  insert into public.weather_days as w (org_id, connection_id, on_date, temp_min_c, temp_max_c,
      precipitation_mm, symbol_code, issued_at, source_last_modified, provider, attribution, venue_wide)
  values (c.org_id, p_connection, p_on_date, p_temp_min, p_temp_max, p_precipitation, p_symbol,
      p_issued_at, p_last_modified, 'MET Norway',
      'Weather forecast from MET Norway (api.met.no), CC BY 4.0', c.business_unit_id is null)
  on conflict (connection_id, on_date) do update
     set temp_min_c = excluded.temp_min_c, temp_max_c = excluded.temp_max_c,
         precipitation_mm = excluded.precipitation_mm, symbol_code = excluded.symbol_code,
         issued_at = excluded.issued_at, fetched_at = now(),
         source_last_modified = excluded.source_last_modified, venue_wide = excluded.venue_wide;
  return case when prior is null then 'ADDED' else 'UPDATED' end;
end $$;
revoke all on function public.record_weather_day(uuid, date, numeric, numeric, numeric, text, timestamptz, text) from public, anon;

/*
 * A feed moved to other coordinates forgets the forecasts it held. Otherwise
 * the old place's forecast would stand, and its Last-Modified would be sent
 * as If-Modified-Since for the new place, which could answer 304 and keep it.
 */
create or replace function public.forget_weather_on_move()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provider is distinct from old.provider
     or new.settings->'lat' is distinct from old.settings->'lat'
     or new.settings->'lon' is distinct from old.settings->'lon' then
    delete from public.weather_days where connection_id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.forget_weather_on_move() from public, anon, authenticated;
create trigger integration_connections_forget_weather
  after update of provider, settings on public.integration_connections
  for each row execute function public.forget_weather_on_move();
grant execute on function public.record_weather_day(uuid, date, numeric, numeric, numeric, text, timestamptz, text) to authenticated, service_role;

-- ── Events ──────────────────────────────────────────────────────────────────

alter table public.known_events
  add column source_connection_id uuid references public.integration_connections(id) on delete set null,
  add column external_uid text;
create unique index known_events_one_per_feed_uid
  on public.known_events (source_connection_id, external_uid) where source_connection_id is not null;

create or replace function public.record_feed_event(
  p_connection uuid, p_uid text, p_on_date date, p_name text, p_cancelled boolean default false)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  ev record;
begin
  select id, org_id, provider, business_unit_id into c from public.integration_connections where id = p_connection;
  if c is null or not public.integration_may_drive(c.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if c.provider <> 'EVENTS_ICS' then
    raise exception 'this connection is not a calendar feed' using errcode = '22023';
  end if;
  if coalesce(btrim(p_uid), '') = '' or p_on_date is null then
    raise exception 'a calendar event needs its identifier and its day' using errcode = '22023';
  end if;

  select * into ev from public.known_events
   where source_connection_id = p_connection and external_uid = p_uid;

  if p_cancelled then
    if ev.id is null then return 'IGNORED'; end if;
    if ev.covers_override is null and ev.covers_extra is null and ev.note is null then
      delete from public.known_events where id = ev.id;
      return 'REMOVED';
    end if;
    -- Somebody planned around it; the person decides, the feed only says so.
    update public.known_events set name = left('Cancelled in the calendar: ' || regexp_replace(ev.name, '^Cancelled in the calendar: ', ''), 200)
     where id = ev.id;
    return 'FLAGGED';
  end if;

  if coalesce(btrim(p_name), '') = '' then
    raise exception 'a calendar event needs a name' using errcode = '22023';
  end if;
  if ev.id is null then
    insert into public.known_events (org_id, business_unit_id, on_date, name, source_connection_id, external_uid)
    values (c.org_id, c.business_unit_id, p_on_date, left(btrim(p_name), 200), p_connection, p_uid);
    return 'ADDED';
  end if;
  -- Back in the calendar after a cancellation or after dropping out: the
  -- feed's own name replaces the flag.
  update public.known_events set on_date = p_on_date, name = left(btrim(p_name), 200)
   where id = ev.id;
  return 'UPDATED';
end $$;
revoke all on function public.record_feed_event(uuid, text, date, text, boolean) from public, anon;
grant execute on function public.record_feed_event(uuid, text, date, text, boolean) to authenticated, service_role;

/*
 * After a pull that worked: this feed's events from today on that the
 * calendar no longer has. Most calendars drop an event rather than mark it
 * cancelled, a multi-day event that moves leaves its old days behind, and
 * an event that grows from one day to several leaves its single-day row;
 * left in known_events, each would raise the forecast for a day nothing is
 * happening. The same rule as a cancellation: gone if nobody planned around
 * it, flagged if somebody did. Past days are left alone, because a rolling
 * feed drops them and they are history.
 */
create or replace function public.reconcile_feed_events(p_connection uuid, p_seen text[], p_today date)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  removed int;
  flagged int;
begin
  select id, org_id, provider into c from public.integration_connections where id = p_connection;
  if c is null or not public.integration_may_drive(c.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if c.provider <> 'EVENTS_ICS' then
    raise exception 'this connection is not a calendar feed' using errcode = '22023';
  end if;
  if p_seen is null or p_today is null then
    raise exception 'say what the calendar had and which day it is' using errcode = '22023';
  end if;

  with gone as (
    delete from public.known_events
     where source_connection_id = p_connection and on_date >= p_today
       and not (external_uid = any (p_seen))
       and covers_override is null and covers_extra is null and note is null
    returning 1)
  select count(*) into removed from gone;

  with marked as (
    update public.known_events
       set name = left('No longer in the calendar: ' || regexp_replace(name, '^(No longer in the calendar|Cancelled in the calendar): ', ''), 200)
     where source_connection_id = p_connection and on_date >= p_today
       and not (external_uid = any (p_seen))
       and name !~ '^No longer in the calendar: '
    returning 1)
  select count(*) into flagged from marked;

  return jsonb_build_object('removed', removed, 'flagged', flagged);
end $$;
revoke all on function public.reconcile_feed_events(uuid, text[], date) from public, anon;
grant execute on function public.reconcile_feed_events(uuid, text[], date) to authenticated, service_role;

-- ── The daily log ───────────────────────────────────────────────────────────

create or replace function public.pull_daily_log_weather(p_log uuid)
returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  lg record;
  w record;
begin
  select l.id, l.org_id, l.on_date into lg from public.daily_logs l where l.id = p_log;
  if lg.id is null then
    raise exception 'there is no such log' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.daily_log_data_pulls
              where log_id = p_log and kind = 'WEATHER' and source = 'manual') then
    raise exception 'the weather for this day was typed in by a person, and a feed does not replace it' using errcode = '22023';
  end if;

  -- A log is the whole venue's day (0199), so a venue-wide feed is
  -- preferred to one a department set up for itself.
  select w2.* into w from public.weather_days w2
   where w2.org_id = lg.org_id and w2.on_date = lg.on_date
   order by w2.venue_wide desc, w2.issued_at desc
   limit 1;
  if w.id is null then
    return false;
  end if;

  -- The insert is the caller's, so the daily log's own write rules and its
  -- lock on a submitted log apply exactly as they do to a typed entry.
  insert into public.daily_log_data_pulls (org_id, log_id, kind, source, payload)
  values (lg.org_id, p_log, 'WEATHER', w.provider,
          jsonb_build_object('conditions', w.symbol_code, 'high_c', w.temp_max_c, 'low_c', w.temp_min_c,
                             'precipitation_mm', w.precipitation_mm, 'issued_at', w.issued_at,
                             'forecast', true, 'attribution', w.attribution));
  return true;
end $$;
revoke all on function public.pull_daily_log_weather(uuid) from public, anon;
grant execute on function public.pull_daily_log_weather(uuid) to authenticated;

/*
 * The scheduled run places a forecast hour and an event time on the venue's
 * own day, so it reads the venue's time zone, and nothing else of the row.
 */
grant select (id, timezone) on public.organizations to service_role;
