-- ---------------------------------------------------------------------------
-- HSK-002/005: rostered time on the venue's day, and rooms per attendant hour
-- ---------------------------------------------------------------------------
-- 1. housekeeping_workload and unit_overview compared a shift's UTC date with
--    current_date. Since 0082, current_date is the venue's date. In Bali
--    (UTC+8) a 06:00 shift starts at 22:00 UTC the day before, so a morning
--    attendant showed 0 minutes rostered and the auto-assignment (which only
--    gives work to people with rostered time) had nobody to give rooms to.
--    The overview's "shifts today" missed every shift before 08:00. Both now
--    read the shift's day in the session's time zone, the venue's (0082).
--
--    The same explicit UTC cast is in about twenty other views and functions:
--    labour, payroll hours, cost of goods, production, the reports, the rota
--    rules. Each needs its own judgement. Some compare instants, where UTC is
--    harmless, and pay is not changed in passing. They are listed in
--    docs/PROGRESS.md as a gap, not fixed here.
--
-- 2. housekeeping_productivity(from, to): rooms finished per attendant hour,
--    the hotel KPI the spec asks for.
--    - Rooms are finished tasks (DONE or INSPECTED) with a room.
--    - Hours are the published rota (minus breaks) on the days the attendant
--      had housekeeping work, so a person who also waits tables is not
--      charged for their restaurant shifts.
--    - A day with rooms and no rostered time gives no rate rather than
--      infinity. A blank is not a zero (AGENTS §10).
--    - Invoker rights: it reads only what the caller's own policies show.
-- ---------------------------------------------------------------------------

create or replace view public.housekeeping_workload with (security_invoker = true) as
 SELECT e.org_id,
    e.id AS employee_id,
    ((e.first_name || ' '::text) || e.last_name) AS name,
    d.task_date,
    COALESCE(sum(t.standard_minutes) FILTER (WHERE (t.status <> ALL (ARRAY['CANCELLED'::housekeeping_task_status, 'REJECTED'::housekeeping_task_status]))), (0)::bigint) AS minutes_assigned,
    COALESCE(sum(t.actual_minutes), (0)::bigint) AS minutes_worked,
    count(t.id) FILTER (WHERE (t.status <> ALL (ARRAY['CANCELLED'::housekeeping_task_status, 'REJECTED'::housekeeping_task_status]))) AS rooms_assigned,
    count(t.id) FILTER (WHERE (t.status = ANY (ARRAY['DONE'::housekeeping_task_status, 'INSPECTED'::housekeeping_task_status]))) AS rooms_finished,
    ( SELECT COALESCE(sum(GREATEST(0, (((EXTRACT(epoch FROM (s.ends_at - s.starts_at)) / (60)::numeric))::integer - COALESCE(s.break_minutes, 0)))), (0)::bigint) AS "coalesce"
           FROM shifts s
          WHERE ((s.employee_id = e.id) AND (s.status = 'PUBLISHED'::shift_status) AND ((s.starts_at)::date = d.task_date))) AS minutes_rostered
   FROM ((employees e
     CROSS JOIN ( SELECT CURRENT_DATE AS task_date) d)
     LEFT JOIN housekeeping_tasks t ON (((t.assigned_to = e.id) AND (t.task_date = d.task_date))))
  WHERE ((e.employment_status = ANY (ARRAY['PROBATION'::employment_status, 'ACTIVE'::employment_status, 'NOTICE'::employment_status])) AND (e.org_id IN ( SELECT auth_org_ids() AS auth_org_ids)))
  GROUP BY e.org_id, e.id, e.first_name, e.last_name, d.task_date;

create or replace view public.unit_overview with (security_invoker = true) as
 SELECT org_id,
    id AS business_unit_id,
    code AS unit_code,
    name AS unit_name,
    parent_id,
    CURRENT_DATE AS on_date,
    can_read_section('REVENUE'::text, org_id, id) AS may_see_money,
    can_read_section('PAY'::text, org_id, NULL::uuid) AS may_see_pay,
    ( SELECT sum(t.gross_amount) AS sum
           FROM daily_takings t
          WHERE ((t.business_unit_id = b.id) AND (t.on_date = CURRENT_DATE) AND can_read_section('REVENUE'::text, b.org_id, b.id))) AS revenue_today,
    ( SELECT sum(t.covers) AS sum
           FROM daily_takings t
          WHERE ((t.business_unit_id = b.id) AND (t.on_date = CURRENT_DATE) AND can_read_section('REVENUE'::text, b.org_id, b.id))) AS covers_today,
    ( SELECT p.gross_profit
           FROM unit_profit_daily p
          WHERE ((p.business_unit_id = b.id) AND (p.on_date = CURRENT_DATE))) AS profit_today,
    ( SELECT p.labour_cost
           FROM unit_profit_daily p
          WHERE ((p.business_unit_id = b.id) AND (p.on_date = CURRENT_DATE))) AS labour_today,
    ( SELECT l.unanswered_count
           FROM request_load l
          WHERE (l.business_unit_id = b.id)) AS requests_unanswered,
    ( SELECT l.overdue_count
           FROM request_load l
          WHERE (l.business_unit_id = b.id)) AS requests_overdue,
    ( SELECT count(*) AS count
           FROM hygiene_by_unit h
          WHERE ((h.business_unit_id = b.id) AND (h.breaches_nobody_was_told_about > 0))) AS hygiene_breaches_untold,
    ( SELECT count(*) AS count
           FROM shifts s
          WHERE ((s.business_unit_id = b.id) AND ((s.starts_at)::date = CURRENT_DATE) AND (s.status = 'PUBLISHED'::shift_status))) AS shifts_today,
    ( SELECT (h.status)::text AS status
           FROM handovers h
          WHERE (h.business_unit_id = b.id)
          ORDER BY h.on_date DESC, h.published_at DESC NULLS LAST
         LIMIT 1) AS last_handover_status,
    ( SELECT h.on_date
           FROM handovers h
          WHERE (h.business_unit_id = b.id)
          ORDER BY h.on_date DESC, h.published_at DESC NULLS LAST
         LIMIT 1) AS last_handover_on,
    ( SELECT count(*) AS count
           FROM work_orders w
          WHERE ((w.business_unit_id = b.id) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_open,
    ( SELECT count(*) AS count
           FROM work_orders w
          WHERE ((w.business_unit_id = b.id) AND (w.priority = 'EMERGENCY'::work_order_priority) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_emergency
   FROM business_units b
  WHERE (active AND (org_id IN ( SELECT auth_org_ids() AS auth_org_ids)));

create or replace function public.housekeeping_productivity(p_from date, p_to date)
returns table (
  employee_id uuid,
  name text,
  days integer,
  rooms_finished integer,
  rooms_rejected integer,
  minutes_rostered integer,
  minutes_worked integer,
  rooms_per_hour numeric
)
language sql stable security invoker
set search_path = ''
as $$
  with work as (
    select t.assigned_to as employee_id, t.task_date,
           count(*) filter (where t.room_id is not null and t.status in ('DONE', 'INSPECTED')) as finished,
           count(*) filter (where t.status = 'REJECTED') as rejected,
           coalesce(sum(t.actual_minutes), 0) as worked
      from public.housekeeping_tasks t
     where t.assigned_to is not null
       and t.task_date between p_from and p_to
       and t.status <> 'CANCELLED'
     group by t.assigned_to, t.task_date
  ), rota as (
    select w.employee_id, w.task_date,
           coalesce((select sum(greatest(0, (extract(epoch from (s.ends_at - s.starts_at)) / 60)::integer
                                         - coalesce(s.break_minutes, 0)))
                       from public.shifts s
                      where s.employee_id = w.employee_id and s.status = 'PUBLISHED'
                        and s.starts_at::date = w.task_date), 0) as rostered
      from work w
  )
  select e.id, e.first_name || ' ' || e.last_name,
         count(*)::integer,
         sum(w.finished)::integer,
         sum(w.rejected)::integer,
         sum(r.rostered)::integer,
         sum(w.worked)::integer,
         case when sum(r.rostered) > 0
              then round(sum(w.finished) / (sum(r.rostered) / 60.0), 2) end
    from work w
    join rota r on r.employee_id = w.employee_id and r.task_date = w.task_date
    join public.employees e on e.id = w.employee_id
   group by e.id, e.first_name, e.last_name
   order by e.first_name, e.last_name;
$$;

grant execute on function public.housekeeping_productivity(date, date) to authenticated;
