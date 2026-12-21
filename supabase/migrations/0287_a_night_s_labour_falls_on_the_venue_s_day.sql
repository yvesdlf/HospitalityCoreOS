-- ---------------------------------------------------------------------------
-- A night's labour, a day's overtime and a day's cost of goods fall on the
-- venue's day, not UTC's
-- ---------------------------------------------------------------------------
-- labour_cost_daily, payroll_hours_daily and cost_of_goods_daily put each
-- punch and each stock movement on its UTC date. For a venue in Bali
-- (UTC+8), everything before 08:00 local landed on the day before:
--   - payroll_hours_daily: daily overtime is hours past 8 in a day. A 06:00
--     to 12:00 shift and a 13:00 to 17:00 one on the same local day are 10
--     hours and 2 of overtime, but they were split across two UTC dates and
--     paid as no overtime. The public-holiday test in the same view already
--     read the venue's day (ru.tz), so a holiday and its overtime disagreed
--     about which day it was.
--   - labour_cost_daily and cost_of_goods_daily: profit per day (0073) and
--     the takings comparison (0065) put the morning's labour and usage
--     beside the wrong day's takings, which are entered on the venue's day.
-- Each view now reads the day in the venue's own time zone. That is the
-- organisation's setting (0082), not the session's, because payroll is also
-- built by the scheduler, which runs in UTC.
--
-- org_timezone is definer rights because these views are invoker rights, and
-- a reader who cannot see the organisations row would otherwise get a null
-- day and drop the punch. A time zone is not a secret (0082's reasoning).
--
-- For a venue on UTC, which is every fixture and the default, nothing changes.
-- Tests 13, 14, 20, 55, 57, 76, 79 and 187 are unchanged, and test 203 covers
-- a venue east of UTC.
-- ---------------------------------------------------------------------------

create or replace function public.org_timezone(p_org uuid)
returns text language sql stable security definer set search_path = ''
as $$ select coalesce((select o.timezone from public.organizations o where o.id = p_org), 'UTC') $$;
grant execute on function public.org_timezone(uuid) to authenticated, service_role;

create or replace view public.payroll_hours_daily with (security_invoker = true) as
 WITH rules AS (
         SELECT o.id AS org_id,
            COALESCE(o.timezone, 'UTC'::text) AS tz,
            COALESCE(r.overtime_after_hours, (8)::numeric) AS ot_after,
            COALESCE(r.night_starts, '22:00:00'::time without time zone) AS n_from,
            COALESCE(r.night_ends, '06:00:00'::time without time zone) AS n_to
           FROM (organizations o
             LEFT JOIN payroll_hour_rules r ON ((r.org_id = o.id)))
        ), punches AS (
         SELECT t.org_id,
            t.employee_id,
            ((t.clock_in_at AT TIME ZONE ru.tz))::date AS on_date,
            t.hours,
            (EXISTS ( SELECT 1
                   FROM public_holidays h
                  WHERE ((h.org_id = t.org_id) AND (h.holiday_on = ((t.clock_in_at AT TIME ZONE ru.tz))::date)))) AS on_holiday,
                CASE
                    WHEN (t.clock_out_at > t.clock_in_at) THEN ((night_hours_between(t.clock_in_at, t.clock_out_at, ru.tz, ru.n_from, ru.n_to) * t.hours) / (EXTRACT(epoch FROM (t.clock_out_at - t.clock_in_at)) / 3600.0))
                    ELSE (0)::numeric
                END AS night,
            ru.ot_after
           FROM (time_entries_effective t
             JOIN rules ru ON ((ru.org_id = t.org_id)))
          WHERE (t.clock_out_at IS NOT NULL)
        ), days AS (
         SELECT punches.org_id,
            punches.employee_id,
            punches.on_date,
            max(punches.ot_after) AS ot_after,
            sum(punches.hours) AS hours,
            COALESCE(sum(punches.hours) FILTER (WHERE punches.on_holiday), (0)::numeric) AS holiday,
            sum(punches.night) AS night
           FROM punches
          GROUP BY punches.org_id, punches.employee_id, punches.on_date
        )
 SELECT d.org_id,
    d.employee_id,
    d.on_date,
    round(d.hours, 3) AS hours,
    round(((d.hours - d.holiday) - GREATEST(((d.hours - d.holiday) - d.ot_after), (0)::numeric)), 3) AS ordinary_hours,
    round(GREATEST(((d.hours - d.holiday) - d.ot_after), (0)::numeric), 3) AS overtime_hours,
    round(d.holiday, 3) AS holiday_hours,
    round(d.night, 3) AS night_hours
   FROM (days d
     JOIN employees e ON ((e.id = d.employee_id)))
  WHERE can_read_section('PAY'::text, d.org_id, e.business_unit_id);

create or replace view public.labour_cost_daily with (security_invoker = true) as
 WITH worked AS (
         SELECT t.org_id,
            t.employee_id,
            ((t.clock_in_at AT TIME ZONE public.org_timezone(t.org_id)))::date AS on_date,
            sum(t.hours) AS hours,
            count(*) FILTER (WHERE t.still_open) AS open_punches,
            bool_or(t.corrected) AS any_corrected
           FROM time_entries_effective t
          GROUP BY t.org_id, t.employee_id, (((t.clock_in_at AT TIME ZONE public.org_timezone(t.org_id)))::date)
        )
 SELECT w.org_id,
    w.employee_id,
    e.business_unit_id,
    w.on_date,
    round(w.hours, 3) AS hours,
    r.basis,
    r.amount AS rate,
        CASE r.basis
            WHEN 'HOURLY'::pay_basis THEN round((w.hours * r.amount), 2)
            WHEN 'MONTHLY'::pay_basis THEN round((r.amount / EXTRACT(day FROM (date_trunc('month'::text, (w.on_date)::timestamp with time zone) + '1 mon -1 days'::interval))), 2)
            ELSE NULL::numeric
        END AS cost,
    w.open_punches,
    w.any_corrected AS hours_were_corrected
   FROM ((worked w
     JOIN employees e ON ((e.id = w.employee_id)))
     LEFT JOIN LATERAL pay_rate_on(w.employee_id, w.on_date) r(basis, amount) ON (true))
  WHERE can_read_section('PAY'::text, w.org_id, e.business_unit_id);

create or replace view public.cost_of_goods_daily with (security_invoker = true) as
 SELECT org_id,
    business_unit_id,
    ((occurred_at AT TIME ZONE public.org_timezone(org_id)))::date AS on_date,
    (round(sum(((- quantity) * COALESCE(unit_cost, (0)::numeric))) FILTER (WHERE (kind = 'USAGE'::stock_movement_kind)), 5))::numeric(18,5) AS used_cost,
    (round(sum(((- quantity) * COALESCE(unit_cost, (0)::numeric))) FILTER (WHERE (kind = 'WASTE'::stock_movement_kind)), 5))::numeric(18,5) AS wasted_cost,
    (round(sum(((- quantity) * COALESCE(unit_cost, (0)::numeric))), 5))::numeric(18,5) AS total_cost,
    count(*) FILTER (WHERE (unit_cost IS NULL)) AS movements_with_no_cost
   FROM stock_movements m
  WHERE ((kind = ANY (ARRAY['USAGE'::stock_movement_kind, 'WASTE'::stock_movement_kind])) AND (quantity < (0)::numeric))
  GROUP BY org_id, business_unit_id, (((occurred_at AT TIME ZONE public.org_timezone(org_id)))::date);
