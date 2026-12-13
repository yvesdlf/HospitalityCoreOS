-- ---------------------------------------------------------------------------
-- AST-005: calibration is scheduled, recorded, and a failure is an incident
-- ---------------------------------------------------------------------------
-- A temperature probe that reads two degrees warm passes food that is not
-- safe and fails food that is; every HACCP reading taken with it since its
-- last good check is in doubt. Nothing scheduled the check, nothing recorded
-- it, and a failed one was a note on paper.
--
--   calibration_plans  one per asset: how often, the tolerance, the method.
--                      Defaults are the UK Food Standards Agency's Safer Food
--                      Better Business probe check: ice water reads -1 to
--                      +1 °C, boiling water 99 to 101 °C, so a tolerance of
--                      1 °C, monthly.
--   calibrations       the ledger. Select and insert only (a result is not
--                      edited; a re-check is a new row). Pass or fail is a
--                      generated column from the readings and the tolerance
--                      copied from the plan at the time, so nobody records a
--                      pass for a reading outside it.
--   calibration_due    per planned asset: last check, next due, and
--                      OVERDUE / DUE_SOON (7 days) / OK / NEVER / FAILED
--                      (the latest check failed: it stays failed until a
--                      check passes, however recent).
-- A failed check raises a SERIOUS incident, which tells the administrators
-- (incidents_announce). The incident is the database's, not the person's:
-- a technician with maintenance access but none to hygiene still records
-- the failure, and the failure is still raised, so the guard on incidents is
-- stepped past for that insert alone, as 0155 does for a scheduled report.
-- ---------------------------------------------------------------------------

create type public.calibration_method as enum ('ICE_POINT', 'BOILING_POINT', 'REFERENCE_PROBE', 'EXTERNAL');

create table public.calibration_plans (
  asset_id       uuid primary key references public.assets(id) on delete cascade,
  org_id         uuid not null references public.organizations(id) on delete cascade,
  interval_days  integer not null default 30 check (interval_days between 1 and 1095),
  tolerance      numeric(6,2) not null default 1.0 check (tolerance > 0),
  unit           text not null default '°C',
  method         public.calibration_method not null default 'ICE_POINT',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.calibrations (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  asset_id         uuid not null references public.assets(id) on delete cascade,
  checked_on       date not null default current_date,
  method           public.calibration_method not null,
  reference_value  numeric(8,2) not null,
  reading          numeric(8,2) not null,
  tolerance        numeric(6,2) not null check (tolerance > 0),
  unit             text not null default '°C',
  passed           boolean generated always as (abs(reading - reference_value) <= tolerance) stored,
  note             text,
  checked_by_email text,
  incident_id      uuid references public.incidents(id),
  -- clock_timestamp, not now(): a failure and its re-check on the same day
  -- in one transaction still have an order, and the latest decides.
  created_at       timestamptz not null default clock_timestamp(),
  constraint calibrations_not_in_the_future check (checked_on <= current_date + 1)
);
create index calibrations_asset_idx on public.calibrations (asset_id, checked_on desc, created_at desc);

-- Org from the asset, never from the caller: a plan or check on another
-- venue's asset is refused rather than filed under the caller's venue.
create or replace function public.calibration_takes_the_assets_venue()
returns trigger language plpgsql security definer set search_path to '' as $$
declare a_org uuid;
begin
  select org_id into a_org from public.assets where id = new.asset_id;
  if a_org is null then
    raise exception 'that asset does not exist';
  end if;
  if new.org_id is not null and new.org_id <> a_org then
    raise exception 'the asset belongs to another venue';
  end if;
  new.org_id := a_org;
  if tg_table_name = 'calibrations' then
    if tg_op = 'INSERT' and auth.uid() is not null then
      new.checked_by_email := auth.jwt() ->> 'email';
    end if;
    -- The tolerance is the plan's, not the form's: widening it to make a
    -- reading pass is exactly what the record is there to stop.
    select p.tolerance, p.unit into new.tolerance, new.unit
      from public.calibration_plans p where p.asset_id = new.asset_id;
    if new.tolerance is null then
      raise exception 'this asset has no calibration plan'
        using hint = 'Set how often and to what tolerance it is checked first.';
    end if;
    new.incident_id := null;   -- only the failure trigger links one
  else
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger calibration_plans_a_venue before insert or update on public.calibration_plans
  for each row execute function public.calibration_takes_the_assets_venue();
create trigger calibrations_a_venue before insert on public.calibrations
  for each row execute function public.calibration_takes_the_assets_venue();
create trigger calibration_plans_section_guard before insert or update or delete on public.calibration_plans
  for each row execute function public.require_section_write('MAINTENANCE');
create trigger calibrations_section_guard before insert on public.calibrations
  for each row execute function public.require_section_write('MAINTENANCE');

insert into public.section_read_rules (table_name, section_code)
values ('calibration_plans', 'MAINTENANCE'), ('calibrations', 'MAINTENANCE')
on conflict (table_name) do update set section_code = 'MAINTENANCE', shared_because = null;

alter table public.calibration_plans enable row level security;
alter table public.calibrations enable row level security;
create policy calibration_plans_read on public.calibration_plans for select
  using (can_read_section('MAINTENANCE', org_id));
create policy calibration_plans_insert on public.calibration_plans for insert
  with check (auth_can_write(org_id));
create policy calibration_plans_update on public.calibration_plans for update
  using (auth_can_write(org_id)) with check (auth_can_write(org_id));
create policy calibration_plans_delete on public.calibration_plans for delete
  using (auth_can_write(org_id));
create policy calibrations_read on public.calibrations for select
  using (can_read_section('MAINTENANCE', org_id));
create policy calibrations_insert on public.calibrations for insert
  with check (auth_can_write(org_id));
revoke update, delete, truncate on public.calibrations from anon, authenticated;
grant select, insert on public.calibrations to authenticated;
grant select, insert, update, delete on public.calibration_plans to authenticated;

create or replace function public.raise_calibration_failure()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  a record;
  claims text := current_setting('request.jwt.claims', true);
  inc uuid;
begin
  if new.passed then
    return new;
  end if;
  select name, code, location_id into a from public.assets where id = new.asset_id;

  perform set_config('request.jwt.claims', '', true);
  insert into public.incidents (org_id, location_id, kind, severity, summary, detail, reported_by_email)
  values (new.org_id, a.location_id, 'OTHER', 'SERIOUS',
          format('Calibration failed: %s (%s)', a.name, a.code),
          format('Read %s %s against %s %s on %s, outside the %s %s tolerance. Take it out of use until it is '
                 'replaced or passes a re-check, and review the readings taken with it since its last pass.',
                 new.reading, new.unit, new.reference_value, new.unit, new.checked_on, new.tolerance, new.unit),
          new.checked_by_email)
  returning id into inc;
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);

  update public.calibrations set incident_id = inc where id = new.id;
  return new;
exception when others then
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  raise;
end $$;
create trigger calibrations_failure_is_an_incident after insert on public.calibrations
  for each row execute function public.raise_calibration_failure();

create or replace view public.calibration_due with (security_invoker = true) as
select p.asset_id, p.org_id, a.code, a.name, p.interval_days, p.tolerance, p.unit, p.method,
       l.checked_on as last_checked_on, l.passed as last_passed, l.incident_id as last_incident_id,
       case when l.checked_on is null then current_date
            else l.checked_on + p.interval_days end as due_on,
       case when l.checked_on is null then 'NEVER'
            when not l.passed then 'FAILED'
            when l.checked_on + p.interval_days < current_date then 'OVERDUE'
            when l.checked_on + p.interval_days <= current_date + 7 then 'DUE_SOON'
            else 'OK' end as status
  from public.calibration_plans p
  join public.assets a on a.id = p.asset_id and a.status <> 'DISPOSED'
  left join lateral (
    select c.checked_on, c.passed, c.incident_id from public.calibrations c
     where c.asset_id = p.asset_id order by c.checked_on desc, c.created_at desc limit 1
  ) l on true;
grant select on public.calibration_due to authenticated;
