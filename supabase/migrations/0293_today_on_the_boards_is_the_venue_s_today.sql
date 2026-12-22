-- ---------------------------------------------------------------------------
-- Today on the boards is the venue's today
-- ---------------------------------------------------------------------------
-- 0082 already sets each API request's session to the venue's time zone (the
-- db_pre_request hook, apply_venue_timezone). So for one person at one
-- venue, CURRENT_DATE in these views was already the venue's day. Two
-- callers still got the wrong day:
--   - Anything without a request: the scheduler runs in UTC, and so does any
--     job or notice built from these views outside an API call. In Bali
--     before 08:00 they read yesterday's board, sheet and overview.
--   - A person at more than one venue: the hook picks one venue's zone for
--     the whole request (auth_default_org_id). The other venue's rows were
--     read on that venue's clock.
-- So each view now names the day of the row's own venue: venue_today(org)
-- for "today", org_timezone(org) where a shift's start is turned into a day
-- (housekeeping_workload, unit_overview, housekeeping_productivity). For a
-- single-venue API call the answer is the same as before. The views covered
-- are housekeeping_board, my_rooms, rooms_to_inspect, housekeeping_workload,
-- housekeeping_replenishment, calibration_due, maintenance_due,
-- employee_task_board, unit_overview and venue_overview.
--
-- The cost is one stable definer call per row. These are boards of rooms,
-- plans and tasks, in the tens or hundreds per venue.
--
-- Each body is the live definition with only these expressions replaced.
-- Left alone: the supplier scorecard's 30-day windows (a day's edge at most);
-- the chase_* scheduler functions, which must move together with their
-- "already chased" marks; the reference stems, whose sequence lookups move
-- with them; and the reports. A scheduled report (0155) is rendered for a
-- period already worked out on the venue's calendar, in a UTC session; the
-- only session date inside it is profit_trend's is_open flag, a one-day edge
-- on the last period, left as it is.
-- ---------------------------------------------------------------------------

create or replace view public.housekeeping_board with (security_invoker=true) as
 SELECT r.id AS room_id,
    r.org_id,
    r.room_number,
    r.floor,
    r.state,
    r.state_changed_at,
    r.occupancy,
    r.occupancy_set_at,
    r.out_of_service_reason,
    rt.code AS room_type,
    rt.name AS room_type_name,
    l.id AS location_id,
    l.name AS location_name,
    t.id AS task_id,
    t.kind AS task_kind,
    t.status AS task_status,
    t.standard_minutes,
    t.actual_minutes,
    ((e.first_name || ' '::text) || e.last_name) AS attendant,
    ( SELECT count(*) AS count
           FROM work_orders w
          WHERE ((w.location_id = r.location_id) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_open,
    ( SELECT count(*) AS count
           FROM work_orders w
          WHERE ((w.location_id = r.location_id) AND (w.priority = ANY (ARRAY['EMERGENCY'::work_order_priority, 'HIGH'::work_order_priority])) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_blocking
   FROM ((((rooms r
     JOIN locations l ON ((l.id = r.location_id)))
     LEFT JOIN room_types rt ON ((rt.id = r.room_type_id)))
     LEFT JOIN housekeeping_tasks t ON (((t.room_id = r.id) AND (t.task_date = public.venue_today(r.org_id)) AND (t.status <> ALL (ARRAY['CANCELLED'::housekeeping_task_status, 'REJECTED'::housekeeping_task_status])))))
     LEFT JOIN employees e ON ((e.id = t.assigned_to)))
  WHERE (r.org_id IN ( SELECT auth_org_ids() AS auth_org_ids));

create or replace view public.my_rooms as
 SELECT t.id AS task_id,
    t.kind,
    t.status,
    t.standard_minutes,
    t.started_at,
    t.finished_at,
    r.id AS room_id,
    r.room_number,
    r.floor,
    r.state AS room_state
   FROM (housekeeping_tasks t
     LEFT JOIN rooms r ON ((r.id = t.room_id)))
  WHERE ((t.assigned_to = auth_employee_id()) AND (t.task_date = public.venue_today(t.org_id)));

create or replace view public.rooms_to_inspect as
 SELECT t.id AS task_id,
    t.kind,
    t.finished_at,
    r.room_number,
    r.floor,
    e.first_name AS cleaned_by
   FROM ((housekeeping_tasks t
     LEFT JOIN rooms r ON ((r.id = t.room_id)))
     LEFT JOIN employees e ON ((e.id = t.assigned_to)))
  WHERE ((t.org_id = auth_employee_org()) AND (t.task_date = public.venue_today(t.org_id)) AND (t.status = 'DONE'::housekeeping_task_status) AND (t.assigned_to IS DISTINCT FROM auth_employee_id()));

create or replace view public.housekeeping_workload with (security_invoker=true) as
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
          WHERE ((s.employee_id = e.id) AND (s.status = 'PUBLISHED'::shift_status) AND (((s.starts_at AT TIME ZONE public.org_timezone(s.org_id)))::date = d.task_date))) AS minutes_rostered
   FROM ((employees e
     CROSS JOIN LATERAL ( SELECT public.venue_today(e.org_id) AS task_date) d)
     LEFT JOIN housekeeping_tasks t ON (((t.assigned_to = e.id) AND (t.task_date = d.task_date))))
  WHERE ((e.employment_status = ANY (ARRAY['PROBATION'::employment_status, 'ACTIVE'::employment_status, 'NOTICE'::employment_status])) AND (e.org_id IN ( SELECT auth_org_ids() AS auth_org_ids)))
  GROUP BY e.org_id, e.id, e.first_name, e.last_name, d.task_date;

create or replace view public.housekeeping_replenishment with (security_invoker=true) as
 SELECT c.org_id,
    c.product_id,
    p.name AS product_name,
    p.stock_unit AS unit,
    sum(c.quantity_per_room) AS needed_today,
    COALESCE(( SELECT sum(m.quantity) AS sum
           FROM stock_movements m
          WHERE (m.product_id = c.product_id)), (0)::numeric) AS on_hand,
    (COALESCE(( SELECT sum(m.quantity) AS sum
           FROM stock_movements m
          WHERE (m.product_id = c.product_id)), (0)::numeric) - sum(c.quantity_per_room)) AS after_today
   FROM (((housekeeping_consumables c
     JOIN products p ON ((p.id = c.product_id)))
     JOIN housekeeping_tasks t ON (((t.task_date = public.venue_today(t.org_id)) AND (t.kind = c.kind) AND (t.status <> ALL (ARRAY['CANCELLED'::housekeeping_task_status, 'REJECTED'::housekeeping_task_status])))))
     JOIN rooms r ON (((r.id = t.room_id) AND (r.room_type_id = c.room_type_id))))
  WHERE (c.active AND (c.org_id IN ( SELECT auth_org_ids() AS auth_org_ids)))
  GROUP BY c.org_id, c.product_id, p.name, p.stock_unit;

create or replace view public.calibration_due with (security_invoker=true) as
 SELECT p.asset_id,
    p.org_id,
    a.code,
    a.name,
    p.interval_days,
    p.tolerance,
    p.unit,
    p.method,
    l.checked_on AS last_checked_on,
    l.passed AS last_passed,
    l.incident_id AS last_incident_id,
        CASE
            WHEN (l.checked_on IS NULL) THEN public.venue_today(p.org_id)
            ELSE (l.checked_on + p.interval_days)
        END AS due_on,
        CASE
            WHEN (l.checked_on IS NULL) THEN 'NEVER'::text
            WHEN (NOT l.passed) THEN 'FAILED'::text
            WHEN ((l.checked_on + p.interval_days) < public.venue_today(p.org_id)) THEN 'OVERDUE'::text
            WHEN ((l.checked_on + p.interval_days) <= (public.venue_today(p.org_id) + 7)) THEN 'DUE_SOON'::text
            ELSE 'OK'::text
        END AS status
   FROM ((calibration_plans p
     JOIN assets a ON (((a.id = p.asset_id) AND (a.status <> 'DISPOSED'::asset_status))))
     LEFT JOIN LATERAL ( SELECT c.checked_on,
            c.passed,
            c.incident_id
           FROM calibrations c
          WHERE (c.asset_id = p.asset_id)
          ORDER BY c.checked_on DESC, c.created_at DESC
         LIMIT 1) l ON (true));

create or replace view public.maintenance_due with (security_invoker=true) as
 SELECT p.id AS plan_id,
    p.org_id,
    p.code,
    p.title,
    p.interval_days,
    p.estimated_minutes,
    p.statutory,
    p.criticality,
    p.asset_id,
    a.name AS asset_name,
    a.code AS asset_code,
    COALESCE(p.location_id, a.location_id) AS location_id,
    l.name AS location_name,
    p.last_completed_on,
    (COALESCE(p.last_completed_on, (public.venue_today(p.org_id) - p.interval_days)) + p.interval_days) AS due_on,
    (public.venue_today(p.org_id) - (COALESCE(p.last_completed_on, (public.venue_today(p.org_id) - p.interval_days)) + p.interval_days)) AS days_overdue,
    (EXISTS ( SELECT 1
           FROM work_orders w
          WHERE ((w.plan_id = p.id) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status]))))) AS job_open
   FROM ((maintenance_plans p
     LEFT JOIN assets a ON ((a.id = p.asset_id)))
     LEFT JOIN locations l ON ((l.id = COALESCE(p.location_id, a.location_id))))
  WHERE (p.active AND (p.org_id IN ( SELECT auth_org_ids() AS auth_org_ids)));

create or replace view public.employee_task_board with (security_invoker=true) as
 SELECT t.id,
    t.org_id,
    t.employee_id,
    t.kind,
    t.category,
    t.title,
    t.detail,
    t.due_on,
    t.blocks_completion,
    t.sort_order,
    ((e.first_name || ' '::text) || e.last_name) AS employee_name,
    e.employment_status,
    (t.due_on - public.venue_today(t.org_id)) AS days_until_due
   FROM (employee_tasks t
     JOIN employees e ON ((e.id = t.employee_id)))
  WHERE ((t.completed_at IS NULL) AND (t.org_id IN ( SELECT auth_org_ids() AS auth_org_ids)));

create or replace view public.unit_overview with (security_invoker=true) as
 SELECT org_id,
    id AS business_unit_id,
    code AS unit_code,
    name AS unit_name,
    parent_id,
    public.venue_today(b.org_id) AS on_date,
    can_read_section('REVENUE'::text, org_id, id) AS may_see_money,
    can_read_section('PAY'::text, org_id, NULL::uuid) AS may_see_pay,
    ( SELECT sum(t.gross_amount) AS sum
           FROM daily_takings t
          WHERE ((t.business_unit_id = b.id) AND (t.on_date = public.venue_today(b.org_id)) AND can_read_section('REVENUE'::text, b.org_id, b.id))) AS revenue_today,
    ( SELECT sum(t.covers) AS sum
           FROM daily_takings t
          WHERE ((t.business_unit_id = b.id) AND (t.on_date = public.venue_today(b.org_id)) AND can_read_section('REVENUE'::text, b.org_id, b.id))) AS covers_today,
    ( SELECT p.gross_profit
           FROM unit_profit_daily p
          WHERE ((p.business_unit_id = b.id) AND (p.on_date = public.venue_today(b.org_id)))) AS profit_today,
    ( SELECT p.labour_cost
           FROM unit_profit_daily p
          WHERE ((p.business_unit_id = b.id) AND (p.on_date = public.venue_today(b.org_id)))) AS labour_today,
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
          WHERE ((s.business_unit_id = b.id) AND (((s.starts_at AT TIME ZONE public.org_timezone(s.org_id)))::date = public.venue_today(b.org_id)) AND (s.status = 'PUBLISHED'::shift_status))) AS shifts_today,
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

create or replace view public.venue_overview with (security_invoker=true) as
 SELECT id AS org_id,
    name AS venue_name,
    public.venue_today(o.id) AS on_date,
    can_read_section('REVENUE'::text, id, NULL::uuid) AS may_see_money,
    can_read_section('PAY'::text, id, NULL::uuid) AS may_see_pay,
    ( SELECT sum(t.gross_amount) AS sum
           FROM daily_takings t
          WHERE ((t.org_id = o.id) AND (t.on_date = public.venue_today(o.id)) AND can_read_section('REVENUE'::text, o.id, NULL::uuid))) AS revenue_today,
    ( SELECT sum(p.gross_profit) AS sum
           FROM unit_profit_daily p
          WHERE ((p.org_id = o.id) AND (p.on_date = public.venue_today(o.id)))) AS profit_today,
    ( SELECT count(*) AS count
           FROM requests r
          WHERE ((r.org_id = o.id) AND (r.status = 'NEW'::request_status))) AS requests_unanswered,
    ( SELECT count(*) AS count
           FROM requests r
          WHERE ((r.org_id = o.id) AND (r.status = 'NEW'::request_status) AND (r.respond_by IS NOT NULL) AND (now() > r.respond_by))) AS requests_overdue,
    ( SELECT count(*) AS count
           FROM work_orders w
          WHERE ((w.org_id = o.id) AND (w.priority = 'EMERGENCY'::work_order_priority) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_emergency,
    ( SELECT count(*) AS count
           FROM handovers h
          WHERE ((h.org_id = o.id) AND (h.status = 'PUBLISHED'::handover_status) AND (h.acknowledged_at IS NULL))) AS handovers_unread,
    ( SELECT count(*) AS count
           FROM message_deliveries d
          WHERE ((d.org_id = o.id) AND (d.status = 'PENDING'::text))) AS messages_waiting
   FROM organizations o
  WHERE (id IN ( SELECT auth_org_ids() AS auth_org_ids));

CREATE OR REPLACE FUNCTION public.housekeeping_productivity(p_from date, p_to date)
 RETURNS TABLE(employee_id uuid, name text, days integer, rooms_finished integer, rooms_rejected integer, minutes_rostered integer, minutes_worked integer, rooms_per_hour numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
                        and (s.starts_at at time zone public.org_timezone(s.org_id))::date = w.task_date), 0) as rostered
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
$function$;
