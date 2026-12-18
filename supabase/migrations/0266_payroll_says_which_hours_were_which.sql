-- ---------------------------------------------------------------------------
-- PPL-007: a payroll line says which hours were ordinary, overtime, night or
-- on a public holiday
-- ---------------------------------------------------------------------------
-- The payroll file carried one figure for hours. A bureau paying overtime,
-- night or holiday premiums had to work the split out again from the punches,
-- which is the work the file exists to save, and the place two people come
-- to two different answers.
--
-- The split (decided on yves's behalf, DECISIONS 2026-12-18):
--
--   holiday   every hour of a punch that starts on one of the venue's
--             public_holidays, in the venue's own time zone.
--   overtime  on any other day, the hours past the venue's daily threshold
--             (8 unless the venue sets another).
--   ordinary  the rest, so ordinary + overtime + holiday = hours, always.
--   night     the hours inside the venue's night window (22:00 to 06:00
--             unless set), counted across all of the above. Night is a
--             premium on top of whichever bucket the hour is in, not a
--             fourth bucket, which is how a night allowance is usually paid.
--
-- Where a break was taken within the punch is not recorded, so a punch's
-- break is spread evenly over it: a night hour is worth
-- worked / (clock-out − clock-in) of an hour.
--
-- These are hour counts, not money. What each kind is paid is a matter of the
-- venue's contracts and its jurisdiction's law, and this file does not guess
-- at either; the rate and gross stay as they were.
--
-- The days are the days payroll already uses (labour_cost_daily, the UTC date
-- of clock-in), so the split always adds up to the hours on the same line.
--
-- The split is filled in by a trigger on payroll_lines rather than by
-- restating build_payroll_run, which tests 55 and 107 guard and which a sixth
-- full restatement would risk losing a line of.
-- ---------------------------------------------------------------------------

create table if not exists public.payroll_hour_rules (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  overtime_after_hours numeric(4,2) not null default 8
    check (overtime_after_hours > 0 and overtime_after_hours <= 24),
  night_starts time not null default '22:00',
  night_ends time not null default '06:00',
  updated_by_email text,
  updated_at timestamptz not null default now(),
  constraint night_is_a_window check (night_starts <> night_ends)
);
alter table public.payroll_hour_rules enable row level security;
create policy payroll_hour_rules_read on public.payroll_hour_rules for select to authenticated
  using (public.can_read_section('PAY', org_id));
create policy payroll_hour_rules_write on public.payroll_hour_rules for insert to authenticated
  with check (public.can_write_section('PAY', org_id));
create policy payroll_hour_rules_update on public.payroll_hour_rules for update to authenticated
  using (public.can_write_section('PAY', org_id)) with check (public.can_write_section('PAY', org_id));
grant select, insert, update on public.payroll_hour_rules to authenticated;
insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('payroll_hour_rules', 'PAY', null)
on conflict (table_name) do nothing;

-- Who changed the rules, from the session, and when.
create or replace function public.stamp_payroll_hour_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_by_email := coalesce(nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''), new.updated_by_email);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists payroll_hour_rules_stamp on public.payroll_hour_rules;
create trigger payroll_hour_rules_stamp before insert or update on public.payroll_hour_rules
  for each row execute function public.stamp_payroll_hour_rules();

/*
 * Hours of [p_in, p_out) inside the night window, in the venue's zone.
 * A window that wraps midnight (22:00 to 06:00) is a window from one evening
 * into the next morning; each evening the punch touches is tried, starting
 * the day before it began, since a punch at 02:00 sits in the previous
 * evening's window.
 */
create or replace function public.night_hours_between(
  p_in timestamptz, p_out timestamptz, p_tz text, p_starts time, p_ends time)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(
           greatest(extract(epoch from (least(p_out, w.to_at) - greatest(p_in, w.from_at))), 0)
         ) / 3600.0, 0)::numeric
    from generate_series(((p_in at time zone p_tz)::date - 1)::timestamp,
                         ((p_out at time zone p_tz)::date)::timestamp,
                         interval '1 day') as d(day)
    cross join lateral (
      select (d.day + p_starts) at time zone p_tz as from_at,
             (d.day + p_ends + case when p_ends <= p_starts then interval '1 day' else interval '0' end)
               at time zone p_tz as to_at
    ) w
   where p_out > p_in;
$$;

create or replace view public.payroll_hours_daily
with (security_invoker = true) as
  with rules as (
    select o.id as org_id, coalesce(o.timezone, 'UTC') as tz,
           coalesce(r.overtime_after_hours, 8) as ot_after,
           coalesce(r.night_starts, time '22:00') as n_from,
           coalesce(r.night_ends, time '06:00') as n_to
      from public.organizations o
      left join public.payroll_hour_rules r on r.org_id = o.id
  ),
  punches as (
    select t.org_id, t.employee_id,
           (t.clock_in_at at time zone 'UTC')::date as on_date,
           t.hours,
           exists (select 1 from public.public_holidays h
                    where h.org_id = t.org_id
                      and h.holiday_on = (t.clock_in_at at time zone ru.tz)::date) as on_holiday,
           case when t.clock_out_at > t.clock_in_at then
             public.night_hours_between(t.clock_in_at, t.clock_out_at, ru.tz, ru.n_from, ru.n_to)
               * t.hours / (extract(epoch from (t.clock_out_at - t.clock_in_at)) / 3600.0)
           else 0 end as night,
           ru.ot_after
      from public.time_entries_effective t
      join rules ru on ru.org_id = t.org_id
     where t.clock_out_at is not null
  ),
  days as (
    select org_id, employee_id, on_date, max(ot_after) as ot_after,
           sum(hours) as hours,
           coalesce(sum(hours) filter (where on_holiday), 0) as holiday,
           sum(night) as night
      from punches
     group by org_id, employee_id, on_date
  )
  select d.org_id, d.employee_id, d.on_date,
         round(d.hours, 3) as hours,
         round(d.hours - d.holiday - greatest(d.hours - d.holiday - d.ot_after, 0), 3) as ordinary_hours,
         round(greatest(d.hours - d.holiday - d.ot_after, 0), 3) as overtime_hours,
         round(d.holiday, 3) as holiday_hours,
         round(d.night, 3) as night_hours
    from days d
    join public.employees e on e.id = d.employee_id
   where public.can_read_section('PAY', d.org_id, e.business_unit_id);

grant select on public.payroll_hours_daily to authenticated;

alter table public.payroll_lines
  add column if not exists ordinary_hours numeric(10,3),
  add column if not exists overtime_hours numeric(10,3),
  add column if not exists night_hours numeric(10,3),
  add column if not exists holiday_hours numeric(10,3);

/*
 * Filled from the same days the line's hours came from. Whatever was sent is
 * overwritten: the split is the punches' to say, not the writer's.
 */
create or replace function public.split_payroll_line_hours()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  select coalesce(sum(h.ordinary_hours), 0) as o, coalesce(sum(h.overtime_hours), 0) as ot,
         coalesce(sum(h.night_hours), 0) as n, coalesce(sum(h.holiday_hours), 0) as hol
    into r
    from public.payroll_runs pr
    join public.payroll_hours_daily h
      on h.org_id = pr.org_id and h.employee_id = new.employee_id
     and h.on_date between pr.period_from and pr.period_to
   where pr.id = new.run_id;
  new.ordinary_hours := round(r.o, 3);
  new.overtime_hours := round(r.ot, 3);
  new.night_hours := round(r.n, 3);
  new.holiday_hours := round(r.hol, 3);
  return new;
end $$;
drop trigger if exists payroll_lines_split_hours on public.payroll_lines;
create trigger payroll_lines_split_hours before insert on public.payroll_lines
  for each row execute function public.split_payroll_line_hours();

-- Appended at the end, so the view keeps every column it had in its place.
-- `create or replace view` drops options it is not given: without the
-- security_invoker clause the view reads payroll_lines as its owner, past
-- RLS, and a member sees everybody's pay. The first draft did that, and test
-- 107 caught it.
create or replace view public.payroll_export_lines
with (security_invoker = true) as
  select l.org_id, l.run_id, r.period_from, r.period_to, r.status,
         l.employee_number, l.employee_name, l.business_unit_code, l.basis,
         l.days_worked, l.hours, l.rate, l.gross, l.open_punches, l.corrections_applied,
         l.ordinary_hours, l.overtime_hours, l.night_hours, l.holiday_hours
    from public.payroll_lines l
    join public.payroll_runs r on r.id = l.run_id;
