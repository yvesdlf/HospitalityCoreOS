-- ---------------------------------------------------------------------------
-- The rest of the days that were UTC's: reports, prep labels, the rota's
-- leave check, housekeeping assignment, sales consumption
-- ---------------------------------------------------------------------------
-- Continues 0286 to 0288. Each object below turned an instant into a date in
-- UTC where the day means the venue's day. For a venue east of UTC, the
-- morning before 00:00 UTC fell on the day before:
--   - prep_label / prep_shelf_life: a prep made at 07:00 in Bali was labelled
--     as made yesterday, and its use-by fell a day early. A use-by is a
--     legal statement (1169/2011), so a day early is a wrong label even if it
--     errs safe. The label expired at midnight UTC, which is 08:00 local.
--   - enforce_housekeeping_assignment: refused to give rooms to an attendant
--     whose shift starts before 08:00 local, as "not rostered today".
--   - enforce_shift_rules: compared a shift's UTC day with approved leave,
--     so an early shift on the first day of leave passed and one on the day
--     after leave was refused.
--   - post_sales_consumption: the period's usage was stamped at 23:59:59 UTC
--     on its last day, which is the next morning in Bali, so it landed in the
--     next period's cost of goods.
--   - production_usage_*, pour_variance and the requests, production,
--     maintenance, housekeeping and HR-case reports: the day a thing is
--     counted under, and the period filter.
-- import_pos_item_sales keeps its UTC check: it allows a business date up to
-- one day past UTC's today, which already covers every venue's tomorrow.
-- The 2003/88/EC rest checks in enforce_shift_rules compare instants and are
-- unchanged.
--
-- Each body below is the live definition with only the time zone replaced
-- (org_timezone, 0287). For a venue on UTC, nothing changes.
-- ---------------------------------------------------------------------------

create or replace view public.production_usage_actual with (security_invoker=true) as
 SELECT org_id,
    id AS movement_id,
    occurred_at,
    ((occurred_at AT TIME ZONE public.org_timezone(org_id)))::date AS used_on,
    product_id,
    unit,
    (- quantity) AS qty,
    unit_cost,
    lot_id,
    production_record_id
   FROM stock_movements m
  WHERE ((kind = 'USAGE'::stock_movement_kind) AND (org_id IN ( SELECT auth_org_ids() AS auth_org_ids)));

create or replace view public.production_usage_theoretical with (security_invoker=true) as
 WITH RECURSIVE expand AS (
         SELECT r.org_id,
            r.id AS production_record_id,
            r.occurred_at,
            r.sub_recipe_id,
            r.batches,
            r.recipe_changed_since,
            sl.product_id,
            sl.child_sub_recipe_id AS child,
            (COALESCE(sl.gross_qty, (0)::numeric) * r.batches) AS qty,
            sl.gross_unit AS unit,
            1 AS depth
           FROM (production_records_effective r
             JOIN sub_recipe_lines sl ON ((sl.sub_recipe_id = r.sub_recipe_id)))
        UNION ALL
         SELECT e.org_id,
            e.production_record_id,
            e.occurred_at,
            e.sub_recipe_id,
            e.batches,
            e.recipe_changed_since,
            sl.product_id,
            sl.child_sub_recipe_id,
            (COALESCE(sl.gross_qty, (0)::numeric) * (e.qty / NULLIF(s.batch_yield_qty, (0)::numeric))),
            sl.gross_unit,
            (e.depth + 1)
           FROM ((expand e
             JOIN sub_recipes s ON ((s.id = e.child)))
             JOIN sub_recipe_lines sl ON ((sl.sub_recipe_id = e.child)))
          WHERE ((e.child IS NOT NULL) AND (e.depth < 10) AND (s.batch_yield_qty IS NOT NULL) AND (s.batch_yield_qty <> (0)::numeric))
        )
 SELECT org_id,
    production_record_id,
    occurred_at,
    ((occurred_at AT TIME ZONE public.org_timezone(org_id)))::date AS used_on,
    sub_recipe_id,
    batches,
    recipe_changed_since,
    product_id,
    unit,
    (sum(qty))::numeric(18,5) AS qty,
    max(depth) AS deepest_level
   FROM expand
  WHERE ((product_id IS NOT NULL) AND (qty IS NOT NULL) AND (qty <> (0)::numeric))
  GROUP BY org_id, production_record_id, occurred_at, sub_recipe_id, batches, recipe_changed_since, product_id, unit;

create or replace view public.prep_label with (security_invoker=true) as
 SELECT r.org_id,
    r.id AS production_record_id,
    r.sub_recipe_id,
    s.name AS item_name,
    r.batches,
    r.quantity_made,
    r.unit,
    ((r.occurred_at AT TIME ZONE public.org_timezone(r.org_id)))::date AS made_on,
    r.produced_by_email AS made_by,
    r.note,
    (((r.occurred_at AT TIME ZONE public.org_timezone(r.org_id)))::date + COALESCE(s.shelf_life_days, (vp.value)::integer, 3)) AS use_by,
    'USE_BY'::expiry_kind AS expiry_kind,
    COALESCE(a.allergens, ARRAY[]::text[]) AS allergens,
    COALESCE(a.needs_review, false) AS allergens_need_review,
    COALESCE(a.unverified_products, ARRAY[]::text[]) AS unverified_products
   FROM (((production_records_effective r
     JOIN sub_recipes s ON ((s.id = r.sub_recipe_id)))
     LEFT JOIN venue_parameters vp ON (((vp.org_id = r.org_id) AND (vp.code = 'PREP_USE_BY_DAYS'::text))))
     LEFT JOIN LATERAL ( SELECT array_agg(DISTINCT al.al) FILTER (WHERE (al.al IS NOT NULL)) AS allergens,
            bool_or(p.allergens_need_review) AS needs_review,
            array_agg(DISTINCT p.name) FILTER (WHERE p.allergens_need_review) AS unverified_products
           FROM ((production_usage_theoretical t
             JOIN products p ON ((p.id = t.product_id)))
             LEFT JOIN LATERAL unnest(p.allergens) al(al) ON (true))
          WHERE (t.production_record_id = r.id)) a ON (true));

create or replace view public.prep_shelf_life with (security_invoker=true) as
 WITH life AS (
         SELECT l.org_id,
            l.production_record_id,
            l.sub_recipe_id,
            l.item_name,
            l.quantity_made,
            l.unit,
            r.occurred_at AS made_at,
            l.use_by,
            (((l.use_by + 1))::timestamp without time zone AT TIME ZONE public.org_timezone(l.org_id)) AS expires_at
           FROM (prep_label l
             JOIN production_records r ON ((r.id = l.production_record_id)))
        )
 SELECT org_id,
    production_record_id,
    sub_recipe_id,
    item_name,
    quantity_made,
    unit,
    made_at,
    use_by,
    expires_at,
    (made_at + ((expires_at - made_at) * (0.75)::double precision)) AS use_soon_from,
        CASE
            WHEN (now() >= expires_at) THEN 'EXPIRED'::text
            WHEN (now() >= (made_at + ((expires_at - made_at) * (0.75)::double precision))) THEN 'USE_SOON'::text
            ELSE 'FRESH'::text
        END AS state
   FROM life;

CREATE OR REPLACE FUNCTION public.enforce_housekeeping_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  emp record;
  rostered integer;
  already integer;
begin
  if new.assigned_to is null then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.assigned_to is not distinct from new.assigned_to
     and old.task_date is not distinct from new.task_date
     and old.standard_minutes is not distinct from new.standard_minutes
  then
    return new;
  end if;

  select e.first_name, e.last_name, e.employment_status
    into emp from public.employees e where e.id = new.assigned_to;
  if emp is null then
    raise exception 'employee not found';
  end if;

  if emp.employment_status not in ('PROBATION', 'ACTIVE', 'NOTICE') then
    raise exception '% % is % and cannot be given work',
      emp.first_name, emp.last_name, lower(emp.employment_status::text);
  end if;

  if exists (
    select 1 from public.leave_requests l
     where l.employee_id = new.assigned_to
       and l.status in ('APPROVED', 'TAKEN')
       and new.task_date between l.starts_on and l.ends_on
  ) then
    raise exception '% % is on approved leave on %',
      emp.first_name, emp.last_name, to_char(new.task_date, 'DD Mon');
  end if;

  -- Rostered working minutes that day, breaks taken out.
  select coalesce(sum(
           greatest(0,
             (extract(epoch from (s.ends_at - s.starts_at)) / 60)::integer
             - coalesce(s.break_minutes, 0))), 0)
    into rostered
    from public.shifts s
   where s.employee_id = new.assigned_to
     and s.status = 'PUBLISHED'
     and (s.starts_at at time zone public.org_timezone(s.org_id))::date = new.task_date;

  if rostered = 0 then
    raise exception '% % is not rostered on %',
      emp.first_name, emp.last_name, to_char(new.task_date, 'DD Mon')
      using hint = 'Publish a shift for them that day, or assign somebody who is on.';
  end if;

  select coalesce(sum(t.standard_minutes), 0) into already
    from public.housekeeping_tasks t
   where t.assigned_to = new.assigned_to
     and t.task_date = new.task_date
     and t.status not in ('CANCELLED', 'REJECTED')
     and (tg_op = 'INSERT' or t.id <> new.id);

  if already + new.standard_minutes > rostered then
    raise exception
      '% % is rostered % minutes on % and this sheet would need %',
      emp.first_name, emp.last_name, rostered,
      to_char(new.task_date, 'DD Mon'), already + new.standard_minutes
      using hint = 'Move a room to somebody else, or roster more hours.';
  end if;

  if new.assigned_at is null then
    new.assigned_at := now();
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_shift_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  required text[];
  missing text[];
  emp record;
  shift_day date;
begin
  if new.employee_id is null or new.status <> 'PUBLISHED' then
    return new;
  end if;

  select e.first_name, e.last_name, e.employment_status
    into emp
    from public.employees e where e.id = new.employee_id;

  if emp is null then
    raise exception 'employee not found';
  end if;

  if emp.employment_status not in ('PROBATION', 'ACTIVE', 'NOTICE') then
    raise exception '% % is % and cannot be rostered',
      emp.first_name, emp.last_name, lower(emp.employment_status::text);
  end if;

  -- Qualified for the role, on the day of the shift.
  select j.required_certifications into required
    from public.job_roles j where j.id = new.job_role_id;

  if required is not null and array_length(required, 1) > 0 then
    shift_day := (new.starts_at at time zone public.org_timezone(new.org_id))::date;
    select array_agg(r) into missing
      from unnest(required) as r
     where not exists (
       select 1 from public.employee_certifications c
        where c.employee_id = new.employee_id
          and c.kind = r
          and (c.expires_on is null or c.expires_on >= shift_day)
     );
    if missing is not null and array_length(missing, 1) > 0 then
      raise exception '% % is not currently certified for %: %',
        emp.first_name, emp.last_name,
        (select j.title from public.job_roles j where j.id = new.job_role_id),
        array_to_string(missing, ', ')
        using hint = 'Record a current certificate, or roster someone else.';
    end if;
  end if;

  -- Not on approved leave.
  if exists (
    select 1 from public.leave_requests l
     where l.employee_id = new.employee_id
       and l.status in ('APPROVED', 'TAKEN')
       and (new.starts_at at time zone public.org_timezone(new.org_id))::date between l.starts_on and l.ends_on
  ) then
    raise exception '% % is on approved leave that day', emp.first_name, emp.last_name;
  end if;

  if new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pour_variance(p_from date, p_to date)
 RETURNS TABLE(product_id uuid, product_name text, measure_size numeric, measures_sold numeric, expected_quantity numeric, actual_quantity numeric, variance_quantity numeric, variance_measures numeric, variance_cost numeric, comparable boolean, why_not text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with sold as (
    /*
     * `gross_qty`, not `nett_qty`. The gross figure is what leaves the bottle;
     * the nett is what reaches the glass after the allowance the recipe makes.
     * Setting a nett figure against the stock ledger would report every venue
     * as over-pouring by exactly its own allowance, every week, for ever.
     */
    select rl.product_id,
           sum(sl.units_sold * coalesce(rl.gross_qty, rl.nett_qty)) as expected_quantity
      from public.sales_lines sl
      join public.sales_periods sp on sp.id = sl.period_id
      join public.recipe_lines rl on rl.recipe_id = sl.recipe_id
     where sp.starts_on >= p_from and sp.ends_on <= p_to
       and rl.product_id is not null
     group by rl.product_id
  ),
  used as (
    select m.product_id, sum(-m.quantity) as actual_quantity
      from public.stock_movements m
     where m.kind in ('USAGE', 'WASTE')
       and m.quantity < 0
       and (m.occurred_at at time zone public.org_timezone(m.org_id))::date between p_from and p_to
     group by m.product_id
  )
  select
    c.product_id,
    c.product_name,
    c.measure_size,
    case when c.measure_size > 0 and s.expected_quantity is not null
         then round(s.expected_quantity / c.measure_size, 2) end as measures_sold,
    s.expected_quantity,
    u.actual_quantity,
    case when s.expected_quantity is not null and u.actual_quantity is not null
         then round(u.actual_quantity - s.expected_quantity, 5) end as variance_quantity,
    case when s.expected_quantity is not null and u.actual_quantity is not null
              and c.measure_size > 0
         then round((u.actual_quantity - s.expected_quantity) / c.measure_size, 2)
         end as variance_measures,
    case when s.expected_quantity is not null and u.actual_quantity is not null
              and c.cost_per_stock_unit is not null
         then round((u.actual_quantity - s.expected_quantity) * c.cost_per_stock_unit, 5)
         end as variance_cost,
    (s.expected_quantity is not null and u.actual_quantity is not null) as comparable,
    case
      when s.expected_quantity is null and u.actual_quantity is null
        then 'nothing sold and nothing poured in this period'
      when s.expected_quantity is null
        then 'stock went out and no sales were recorded against it'
      when u.actual_quantity is null
        then 'sales were recorded and nothing came off the shelf'
      when c.cost_per_stock_unit is null
        then 'the difference is known and has no price to put on it'
    end as why_not
  from public.pour_cost c
  left join sold s on s.product_id = c.product_id
  left join used u on u.product_id = c.product_id;
$function$;

CREATE OR REPLACE FUNCTION public.post_sales_consumption(p_period uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  per record;
  n integer := 0;
begin
  select * into per from public.sales_periods where id = p_period;
  if per is null then
    raise exception 'no such sales period';
  end if;
  if not public.can_write_section('INVENTORY', per.org_id) then
    raise exception 'you do not have edit access to INVENTORY' using errcode = '42501';
  end if;
  if per.consumption_posted_at is not null then
    raise exception 'this period has already been posted'
      using hint = 'Consumption is posted once. Correct it with a new movement.';
  end if;

  insert into public.stock_movements
    (org_id, product_id, kind, quantity, unit, reason, note,
     actor_id, actor_email, occurred_at)
  select per.org_id, u.product_id, 'USAGE',
         -sum(u.qty), u.unit,
         'sales',
         'Theoretical consumption, ' || coalesce(per.name, per.id::text),
         (select auth.uid()), auth.jwt() ->> 'email',
         (per.ends_on + time '23:59:59') at time zone public.org_timezone(per.org_id)
    from public.sales_usage_theoretical u
   where u.period_id = p_period
     and u.product_id is not null
     and u.qty is not null
     and u.qty <> 0
   group by u.product_id, u.unit;

  get diagnostics n = row_count;
  update public.sales_periods set consumption_posted_at = now() where id = p_period;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.requests_report(p_from date, p_to date)
 RETURNS TABLE(type_id uuid, type_code text, type_name text, unit_name text, respond_within_hours integer, raised integer, acknowledged integer, resolved integer, rejected integer, converted integer, answered_late integer, no_promise integer, still_open integer, overdue_now integer, never_acknowledged integer, avg_hours_to_acknowledge numeric, avg_hours_to_resolve numeric, oldest_open_days integer, concerns text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  org uuid := public.auth_default_org_id();
begin
  if p_from is null or p_to is null then
    raise exception 'a requests report needs a period'
      using hint = 'Both dates are required: the sheet is filed against them.';
  end if;
  if p_to < p_from then
    raise exception 'the period ends before it begins';
  end if;

  return query
  with r as (
    select q.request_type_id,
           q.status,
           q.respond_by,
           q.acknowledged_at,
           q.resolved_at,
           q.converted_id,
           q.created_at,
           (q.created_at at time zone public.org_timezone(q.org_id))::date as raised_on,
           (q.status not in ('RESOLVED', 'CLOSED', 'REJECTED')) as is_open
      from public.requests q
     where q.org_id = org
       and ((q.created_at at time zone public.org_timezone(q.org_id))::date between p_from and p_to
         -- Still open, whatever its age: the same rule as the maintenance
         -- report, and the same reason — an unanswered request from March is
         -- more this month's problem than March's.
         or q.status not in ('RESOLVED', 'CLOSED', 'REJECTED'))
  ),
  per_type as (
    select
      r.request_type_id as type_id,
      count(*) filter (where r.raised_on between p_from and p_to)::integer
        as raised,
      count(*) filter (where r.raised_on between p_from and p_to
                         and r.acknowledged_at is not null)::integer
        as acknowledged,
      count(*) filter (where r.raised_on between p_from and p_to
                         and r.resolved_at is not null)::integer
        as resolved,
      count(*) filter (where r.raised_on between p_from and p_to
                         and r.status = 'REJECTED')::integer
        as rejected,
      count(*) filter (where r.raised_on between p_from and p_to
                         and r.converted_id is not null)::integer
        as converted,
      /*
       * Answered, but after the promise had passed. History: it cannot
       * change and nobody can act on it now.
       */
      count(*) filter (where r.raised_on between p_from and p_to
                         and r.respond_by is not null
                         and r.acknowledged_at is not null
                         and r.acknowledged_at > r.respond_by)::integer
        as answered_late,
      count(*) filter (where r.raised_on between p_from and p_to
                         and r.respond_by is null)::integer
        as no_promise,
      count(*) filter (where r.is_open)::integer as still_open,
      /*
       * As of today, and the only figure here anybody can still do something
       * about. Deliberately not folded into `answered_late`: one is a
       * post-mortem and the other is a list of people still waiting.
       */
      count(*) filter (where r.is_open
                         and r.acknowledged_at is null
                         and r.respond_by is not null
                         and r.respond_by < now())::integer
        as overdue_now,
      count(*) filter (where r.is_open and r.acknowledged_at is null)::integer
        as never_acknowledged,
      /*
       * From `created_at`, not from midnight of the day it was raised.
       *
       * The first version measured against `raised_on::timestamp`, which is
       * the start of that day — so every request raised in the afternoon
       * carried eleven or twelve invented hours, and a two-hour promise
       * showed an average answer time of sixteen hours while only two of
       * thirteen were actually late. The two figures contradicted each other
       * on the same row, which is the only reason it was caught.
       */
      round(avg(extract(epoch from (r.acknowledged_at - r.created_at)) / 3600.0)
            filter (where r.raised_on between p_from and p_to
                      and r.acknowledged_at is not null), 1)
        as avg_ack,
      round(avg(extract(epoch from (r.resolved_at - r.created_at)) / 3600.0)
            filter (where r.raised_on between p_from and p_to
                      and r.resolved_at is not null), 1)
        as avg_res,
      max(current_date - r.raised_on) filter (where r.is_open)::integer
        as oldest_open
      from r
     group by r.request_type_id
  )
  select
    t.id, t.code, t.name, u.name, t.respond_within_hours,
    pt.raised, pt.acknowledged, pt.resolved, pt.rejected, pt.converted,
    pt.answered_late, pt.no_promise, pt.still_open, pt.overdue_now,
    pt.never_acknowledged, pt.avg_ack, pt.avg_res, pt.oldest_open,
    array_remove(array[
      case when pt.overdue_now > 0
           then pt.overdue_now || ' still waiting past the time somebody promised' end,
      case when pt.never_acknowledged - pt.overdue_now > 0
           then (pt.never_acknowledged - pt.overdue_now) ||
                ' open and not yet acknowledged' end,
      case when pt.answered_late > 0
           then pt.answered_late || ' of ' || pt.raised ||
                ' were answered after the promise had passed' end,
      /*
       * Not a data problem: a gap in the configuration. Said rather than
       * silently counted as on time, which is what a plain `respond_by <
       * now()` test does to a request that never had a `respond_by`.
       */
      case when t.respond_within_hours is null
           then 'this type promises no answer by any time, so nothing here can be late or chased' end,
      case when pt.rejected > 0
           then pt.rejected || ' rejected' end,
      case when coalesce(pt.oldest_open, 0) >= 14
           then 'something has been open ' || pt.oldest_open || ' days' end
    ], null)
    from public.request_types t
    join per_type pt on pt.type_id = t.id
    left join public.business_units u on u.id = t.to_unit_id
   where t.org_id = org
   order by pt.overdue_now desc, pt.answered_late desc, t.code;
end $function$;

CREATE OR REPLACE FUNCTION public.production_report(p_from date, p_to date)
 RETURNS TABLE(planned_for date, service text, plan_id uuid, dishes_planned integer, covers_planned numeric, preparations_made integer, batches_made numeric, quantity_made numeric, made_by text, corrections integer, first_made_at timestamp with time zone, last_made_at timestamp with time zone, concerns text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  org uuid := public.auth_default_org_id();
begin
  if p_from is null or p_to is null then
    raise exception 'a production report needs a period'
      using hint = 'Both dates are required: the sheet is filed against them.';
  end if;
  if p_to < p_from then
    raise exception 'the period ends before it begins';
  end if;

  return query
  with plans as (
    select pl.id, pl.planned_for, pl.service
      from public.production_plans pl
     where pl.org_id = org
       and pl.planned_for between p_from and p_to
  ),
  planned as (
    select l.plan_id,
           count(*)::integer                          as dishes,
           coalesce(sum(l.covers), 0)::numeric        as covers
      from public.production_plan_lines l
      join plans p on p.id = l.plan_id
     group by l.plan_id
  ),
  /*
   * The records that still count. `not exists` over the same table rather
   * than a join, so a record superseded twice — which the one-successor
   * index in 0060 forbids, but which a future migration could allow — still
   * drops out exactly once.
   */
  effective as (
    select r.id, r.plan_id, r.sub_recipe_id, r.batches, r.quantity_made,
           r.produced_by_email, r.corrects_id, r.occurred_at,
           (r.occurred_at at time zone public.org_timezone(r.org_id))::date as made_on
      from public.production_records r
     where r.org_id = org
       and not exists (
       select 1 from public.production_records c where c.corrects_id = r.id
     )
  ),
  -- Against the plan, whatever day the batch was worked.
  made_for_plan as (
    select e.plan_id,
           count(distinct e.sub_recipe_id)::integer       as preparations,
           coalesce(sum(e.batches), 0)                    as batches,
           coalesce(sum(e.quantity_made), 0)              as quantity,
           nullif(string_agg(distinct e.produced_by_email, ', '
                             order by e.produced_by_email), '') as people,
           count(*) filter (where e.corrects_id is not null)::integer
                                                          as corrections,
           min(e.occurred_at)                             as first_at,
           max(e.occurred_at)                             as last_at
      from effective e
     where e.plan_id is not null
     group by e.plan_id
  ),
  -- And the improvised half, which has only its own date to go on.
  made_loose as (
    select e.made_on,
           count(distinct e.sub_recipe_id)::integer       as preparations,
           coalesce(sum(e.batches), 0)                    as batches,
           coalesce(sum(e.quantity_made), 0)              as quantity,
           nullif(string_agg(distinct e.produced_by_email, ', '
                             order by e.produced_by_email), '') as people,
           count(*) filter (where e.corrects_id is not null)::integer
                                                          as corrections,
           min(e.occurred_at)                             as first_at,
           max(e.occurred_at)                             as last_at
      from effective e
     where e.plan_id is null
       and e.made_on between p_from and p_to
     group by e.made_on
  )
  -- Services that were planned, whether or not anything came of them.
  select p.planned_for,
         p.service::text,
         p.id,
         coalesce(pd.dishes, 0),
         coalesce(pd.covers, 0::numeric),
         coalesce(m.preparations, 0),
         coalesce(m.batches, 0),
         coalesce(m.quantity, 0),
         m.people,
         coalesce(m.corrections, 0),
         m.first_at,
         m.last_at,
         array_remove(array[
           case when coalesce(m.preparations, 0) = 0
                then 'planned, and nothing was made for it' end,
           case when coalesce(pd.dishes, 0) = 0
                then 'a plan with no dishes on it' end,
           case when coalesce(m.corrections, 0) > 0
                then m.corrections || ' batch' ||
                     case when m.corrections = 1 then '' else 'es' end ||
                     ' corrected after the fact' end
         ], null)
    from plans p
    left join planned       pd on pd.plan_id = p.id
    left join made_for_plan m  on m.plan_id  = p.id

  union all

  -- And production that answered to no plan at all.
  select m.made_on,
         null,
         null,
         0,
         0::numeric,
         m.preparations, m.batches, m.quantity, m.people, m.corrections,
         m.first_at, m.last_at,
         array_remove(array[
           'made with no plan behind it',
           case when m.corrections > 0
                then m.corrections || ' batch' ||
                     case when m.corrections = 1 then '' else 'es' end ||
                     ' corrected after the fact' end
         ], null)
    from made_loose m

  order by 1 desc, 2 nulls last;
end $function$;

CREATE OR REPLACE FUNCTION public.maintenance_report(p_from date, p_to date)
 RETURNS TABLE(asset_id uuid, asset_code text, asset_name text, category text, criticality text, asset_status text, location_name text, raised integer, completed integer, still_open integer, overdue integer, emergencies integer, reactive integer, planned integer, downtime_minutes integer, labour_minutes integer, avg_days_to_complete numeric, oldest_open_days integer, completed_not_verified integer, plans_active integer, plans_overdue integer, statutory_overdue integer, concerns text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  org uuid := public.auth_default_org_id();
begin
  if p_from is null or p_to is null then
    raise exception 'a maintenance report needs a period'
      using hint = 'Both dates are required: the sheet is filed against them.';
  end if;
  if p_to < p_from then
    raise exception 'the period ends before it begins';
  end if;

  return query
  with relevant as (
    select w.asset_id,
           w.priority,
           w.source,
           w.status,
           w.due_by,
           w.downtime_minutes,
           w.labour_minutes,
           (w.raised_at    at time zone public.org_timezone(w.org_id))::date as raised_on,
           (w.completed_at at time zone public.org_timezone(w.org_id))::date as completed_on,
           (w.status not in ('COMPLETED', 'VERIFIED', 'CANCELLED')) as is_open
      from public.work_orders w
     where w.org_id = org
       and ((w.raised_at at time zone public.org_timezone(w.org_id))::date between p_from and p_to
        or (w.completed_at at time zone public.org_timezone(w.org_id))::date between p_from and p_to
        -- Still open, whatever its age. A job raised in March and still open
        -- in November belongs on November's agenda more than on March's.
        or w.status not in ('COMPLETED', 'VERIFIED', 'CANCELLED'))
  ),
  per_asset as (
    select
      r.asset_id,
      count(*) filter (where r.raised_on between p_from and p_to)::integer
        as raised,
      count(*) filter (where r.completed_on between p_from and p_to)::integer
        as completed,
      count(*) filter (where r.is_open)::integer as still_open,
      count(*) filter (where r.is_open
                         and r.due_by is not null
                         and r.due_by < current_date)::integer as overdue,
      count(*) filter (where r.priority = 'EMERGENCY'
                         and r.raised_on between p_from and p_to)::integer
        as emergencies,
      count(*) filter (where r.source = 'REACTIVE'
                         and r.raised_on between p_from and p_to)::integer
        as reactive,
      count(*) filter (where r.source = 'PLANNED'
                         and r.raised_on between p_from and p_to)::integer
        as planned,
      /*
       * Downtime and labour are counted on completion, not on raising. An
       * open job's downtime is still accruing and is not a figure yet; adding
       * a half-finished one to the month's total would understate it and
       * nothing would ever correct it.
       */
      coalesce(sum(r.downtime_minutes)
               filter (where r.completed_on between p_from and p_to), 0)::integer
        as downtime,
      coalesce(sum(r.labour_minutes)
               filter (where r.completed_on between p_from and p_to), 0)::integer
        as labour,
      round(avg(r.completed_on - r.raised_on)
            filter (where r.completed_on between p_from and p_to), 1)
        as avg_days,
      max(current_date - r.raised_on) filter (where r.is_open)::integer
        as oldest_open,
      /*
       * COMPLETED and not VERIFIED: the work is done and nobody has checked
       * it. 0055 made verification a separate status for exactly this reason,
       * and a status nobody ever reaches is a control that does not exist.
       */
      count(*) filter (where r.status = 'COMPLETED'
                         and r.completed_on between p_from and p_to)::integer
        as not_verified
      from relevant r
     group by r.asset_id
  ),
  plan_state as (
    select
      p.asset_id,
      count(*)::integer as active,
      count(*) filter (
        where (coalesce(p.last_completed_on, current_date - p.interval_days)
               + p.interval_days) < current_date)::integer as overdue,
      count(*) filter (
        where p.statutory
          and (coalesce(p.last_completed_on, current_date - p.interval_days)
               + p.interval_days) < current_date)::integer as statutory_overdue
      from public.maintenance_plans p
     where p.org_id = org and p.active and p.asset_id is not null
     group by p.asset_id
  ),
  /*
   * Which assets are on the agenda.
   *
   * Not every asset. A chiller with no jobs, nothing overdue and in service
   * is not a line at a meeting, and listing four hundred of them would bury
   * the eleven that are. An absent asset therefore means "nothing to say",
   * not "no such asset" — which `maintenanceCaveats` states, because the two
   * are indistinguishable on the page otherwise.
   */
  subject as (
    select a.id, a.code, a.name, a.category,
           a.criticality::text as criticality,
           a.status::text as asset_status,
           l.name as location_name
      from public.assets a
      left join public.locations l on l.id = a.location_id
     where a.org_id = org
       and a.status <> 'DISPOSED'
       and (exists (select 1 from per_asset  x  where x.asset_id = a.id)
         or exists (select 1 from plan_state pl where pl.asset_id = a.id
                                                  and pl.overdue > 0)
         or a.status <> 'IN_SERVICE')
  )
  select
    s.id, s.code, s.name, s.category, s.criticality, s.asset_status,
    s.location_name,
    coalesce(pa.raised, 0),
    coalesce(pa.completed, 0),
    coalesce(pa.still_open, 0),
    coalesce(pa.overdue, 0),
    coalesce(pa.emergencies, 0),
    coalesce(pa.reactive, 0),
    coalesce(pa.planned, 0),
    coalesce(pa.downtime, 0),
    coalesce(pa.labour, 0),
    pa.avg_days,
    pa.oldest_open,
    coalesce(pa.not_verified, 0),
    coalesce(pl.active, 0),
    coalesce(pl.overdue, 0),
    coalesce(pl.statutory_overdue, 0),
    array_remove(array[
      case when coalesce(pl.statutory_overdue, 0) > 0
           then pl.statutory_overdue || ' statutory check' ||
                case when pl.statutory_overdue = 1 then ' is' else 's are' end ||
                ' overdue' end,
      case when coalesce(pl.overdue, 0) - coalesce(pl.statutory_overdue, 0) > 0
           then (pl.overdue - pl.statutory_overdue) || ' planned check' ||
                case when pl.overdue - pl.statutory_overdue = 1
                     then ' is' else 's are' end || ' overdue' end,
      case when s.asset_status = 'OUT_OF_SERVICE' then 'out of service' end,
      case when s.asset_status = 'DEGRADED' then 'running degraded' end,
      case when coalesce(pa.overdue, 0) > 0
           then pa.overdue || ' work order' ||
                case when pa.overdue = 1
                     then ' is past its due date'
                     else 's are past their due date' end end,
      case when coalesce(pa.not_verified, 0) > 0
           then pa.not_verified || ' completed and never verified' end,
      case when coalesce(pa.emergencies, 0) > 0
           then pa.emergencies || ' raised as an emergency' end,
      case when coalesce(pa.oldest_open, 0) >= 30
           then 'something has been open ' || pa.oldest_open || ' days' end,
      /*
       * The programme exists on paper and not in practice. Only said where
       * there is a plan to fail: an asset with no schedule is not failing to
       * follow one.
       */
      case when coalesce(pl.active, 0) > 0
            and coalesce(pa.planned, 0) = 0
            and coalesce(pa.reactive, 0) > 0
           then 'it has a maintenance plan, and every job this period was reactive' end
    ], null)
    from subject s
    left join per_asset  pa on pa.asset_id = s.id
    left join plan_state pl on pl.asset_id = s.id

  union all

  -- Work against no asset: the building itself, usually.
  select
    null, null, null, null, null, null, null,
    pa.raised, pa.completed, pa.still_open, pa.overdue, pa.emergencies,
    pa.reactive, pa.planned, pa.downtime, pa.labour, pa.avg_days,
    pa.oldest_open, pa.not_verified,
    0, 0, 0,
    array_remove(array[
      'raised against no asset',
      case when pa.overdue > 0
           then pa.overdue || ' work order' ||
                case when pa.overdue = 1
                     then ' is past its due date'
                     else 's are past their due date' end end,
      case when pa.not_verified > 0
           then pa.not_verified || ' completed and never verified' end,
      case when pa.emergencies > 0
           then pa.emergencies || ' raised as an emergency' end,
      case when coalesce(pa.oldest_open, 0) >= 30
           then 'something has been open ' || pa.oldest_open || ' days' end
    ], null)
    from per_asset pa
   where pa.asset_id is null

  -- Statutory first, then the rest by how much is open: the order a meeting
  -- would take them in.
  order by 22 desc, 21 desc, 10 desc, 3 nulls last;
end $function$;

CREATE OR REPLACE FUNCTION public.housekeeping_report(p_from date, p_to date)
 RETURNS TABLE(room_id uuid, room_number text, room_type text, floor text, room_state text, occupancy text, days_in_state integer, tasks integer, finished integer, unfinished integer, rejected integer, awaiting_inspection integer, inspections integer, inspections_failed integer, standard_minutes integer, actual_minutes integer, attendants integer, concerns text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  org uuid := public.auth_default_org_id();
begin
  if p_from is null or p_to is null then
    raise exception 'a housekeeping report needs a period'
      using hint = 'Both dates are required: the sheet is filed against them.';
  end if;
  if p_to < p_from then
    raise exception 'the period ends before it begins';
  end if;

  return query
  with task as (
    select t.id, t.room_id, t.status, t.assigned_to,
           t.standard_minutes, t.actual_minutes,
           (t.status in ('DONE', 'INSPECTED')) as is_finished
      from public.housekeeping_tasks t
     where t.org_id = org
       and t.task_date between p_from and p_to
  ),
  insp as (
    select i.task_id, i.passed
      from public.housekeeping_inspections i
      join task on task.id = i.task_id
     where i.org_id = org
  ),
  per_room as (
    select
      t.room_id,
      count(*)::integer as tasks,
      count(*) filter (where t.is_finished)::integer as finished,
      count(*) filter (where t.status in ('PENDING', 'IN_PROGRESS'))::integer
        as unfinished,
      count(*) filter (where t.status = 'REJECTED')::integer as rejected,
      count(*) filter (where t.status = 'DONE')::integer as awaiting,
      /*
       * Minutes over the tasks that recorded an actual — see the header. Not
       * over the finished ones: that would drop every rejected clean, which
       * is the work that cost the most and went the most wrong.
       */
      coalesce(sum(t.standard_minutes)
               filter (where t.actual_minutes is not null), 0)::integer
        as standard,
      coalesce(sum(t.actual_minutes)
               filter (where t.actual_minutes is not null), 0)::integer
        as actual,
      count(distinct t.assigned_to)::integer as attendants
      from task t
     group by t.room_id
  ),
  per_room_insp as (
    select t.room_id,
           count(*)::integer as inspections,
           count(*) filter (where not i.passed)::integer as failed
      from insp i
      join task t on t.id = i.task_id
     group by t.room_id
  )
  select
    r.id,
    r.room_number,
    rt.name,
    r.floor,
    r.state::text,
    r.occupancy::text,
    (current_date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date)::integer,
    coalesce(pr.tasks, 0), coalesce(pr.finished, 0),
    coalesce(pr.unfinished, 0), coalesce(pr.rejected, 0),
    coalesce(pr.awaiting, 0),
    coalesce(pi.inspections, 0),
    coalesce(pi.failed, 0),
    coalesce(pr.standard, 0), coalesce(pr.actual, 0),
    coalesce(pr.attendants, 0),
    array_remove(array[
      /*
        * Out of service, and for how long. The duration is the part that
        * matters: a room out for two days is maintenance, a room out for
        * five weeks is lost revenue nobody has escalated.
        */
      case when r.state = 'OUT_OF_SERVICE'
           then 'out of service '
             || (current_date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date)
             || ' days'
             || coalesce(' — ' || nullif(btrim(r.out_of_service_reason), ''), '')
           end,
      case when r.state = 'DIRTY'
            and (current_date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date) >= 2
           then 'dirty for '
             || (current_date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date)
             || ' days' end,
      case when coalesce(pi.failed, 0) > 0
           then pi.failed || ' inspection' ||
                case when pi.failed = 1 then '' else 's' end || ' failed' end,
      case when coalesce(pr.rejected, 0) > 0
           then 'sent back to be done again ' || pr.rejected ||
                case when coalesce(pr.rejected, 0) = 1 then ' time' else ' times' end end,
      case when coalesce(pr.awaiting, 0) > 0
           then pr.awaiting || ' clean' ||
                case when coalesce(pr.awaiting, 0) = 1 then '' else 's' end ||
                ' nobody has inspected' end,
      case when coalesce(pr.unfinished, 0) > 0
           then pr.unfinished || ' task' ||
                case when coalesce(pr.unfinished, 0) = 1 then '' else 's' end ||
                ' never finished' end,
      /*
       * A fifth over, and only where there is enough work behind it to mean
       * something. One villa that took twenty minutes longer is a villa; a
       * week of them is a standard time that is wrong or a room that is.
       */
      case when coalesce(pr.standard, 0) >= 60 and coalesce(pr.actual, 0) > pr.standard * 1.2
           then 'took ' ||
                round((pr.actual::numeric / pr.standard - 1) * 100) ||
                '% longer than the time allowed' end
    ], null)
    from public.rooms r
    left join public.room_types rt on rt.id = r.room_type_id
    left join per_room pr on pr.room_id = r.id
    left join per_room_insp pi on pi.room_id = r.id
   where r.org_id = org
     and (pr.room_id is not null or r.state = 'OUT_OF_SERVICE')

  union all

  -- Work against a place rather than a room: public areas, linen, corridors.
  select
    null, null, null, null, null, null, null,
    pr.tasks, pr.finished, pr.unfinished, pr.rejected, pr.awaiting,
    coalesce(pi.inspections, 0), coalesce(pi.failed, 0),
    pr.standard, pr.actual, pr.attendants,
    array_remove(array[
      'not a room — public areas and linen',
      /*
       * Public-area work is inspectable like any other task — 0056 puts no
       * room in the way of it — so a pile of it sitting in DONE means the
       * same here as it does upstairs. Without this the column reads seven
       * and nothing on the row says what seven is.
       */
      case when coalesce(pr.awaiting, 0) > 0
           then pr.awaiting || ' finished, none of them inspected' end,
      case when coalesce(pr.unfinished, 0) > 0
           then pr.unfinished || ' task' ||
                case when coalesce(pr.unfinished, 0) = 1 then '' else 's' end ||
                ' never finished' end,
      case when coalesce(pi.failed, 0) > 0
           then pi.failed || ' inspection' ||
                case when pi.failed = 1 then '' else 's' end || ' failed' end
    ], null)
    from per_room pr
    left join per_room_insp pi on pi.room_id is null
   where pr.room_id is null

  order by 14 desc, 11 desc, 2 nulls last;
end $function$;

CREATE OR REPLACE FUNCTION public.hr_cases_report(p_from date, p_to date)
 RETURNS TABLE(case_id uuid, reference text, kind text, status text, opened_on date, closed_on date, days_open integer, participants integer, last_changed_on date, has_outcome boolean, reader_sees_all boolean, concerns text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  org uuid := public.auth_default_org_id();
  sees_all boolean;
begin
  if p_from is null or p_to is null then
    raise exception 'an HR case report needs a period'
      using hint = 'Both dates are required: the sheet is filed against them.';
  end if;
  if p_to < p_from then
    raise exception 'the period ends before it begins';
  end if;

  /*
   * Worked out once, from the same rule `can_see_case` uses for its single
   * unconditional exception. Not re-derived per row: it is a fact about the
   * reader, not about the case, and a per-row version would invite somebody
   * to make it mean "I can see this one", which is already true of every row
   * in the result and therefore says nothing.
   */
  sees_all := exists (
    select 1 from public.organization_members m
     where m.organization_id = org
       and m.user_id = (select auth.uid())
       and m.role = 'OWNER'
  );

  return query
  with visible as (
    select c.id, c.reference, c.kind::text as kind, c.status::text as status,
           c.opened_on, c.closed_on,
           (coalesce(c.closed_on, current_date) - c.opened_on)::integer as days_open,
           (c.updated_at at time zone public.org_timezone(c.org_id))::date as last_changed_on,
           (coalesce(btrim(c.outcome), '') <> '') as has_outcome
      from public.hr_cases c
     where c.org_id = org
       and (c.opened_on between p_from and p_to
         or c.closed_on between p_from and p_to
         or c.status in ('OPEN', 'IN_PROGRESS', 'ESCALATED'))
  ),
  parts as (
    select p.case_id, count(*)::integer as n
      from public.hr_case_participants p
      join visible v on v.id = p.case_id
     group by p.case_id
  )
  select
    v.id, v.reference, v.kind, v.status, v.opened_on, v.closed_on,
    v.days_open,
    coalesce(p.n, 0),
    v.last_changed_on,
    v.has_outcome,
    sees_all,
    array_remove(array[
      /*
       * Closed without anybody writing down what was decided. The worst of
       * the lot: a grievance marked resolved with no outcome is a case the
       * venue cannot defend at a tribunal, and nothing else ever asks.
       */
      case when v.status in ('RESOLVED', 'WITHDRAWN') and not v.has_outcome
           then 'closed with no outcome recorded' end,
      case when v.status = 'ESCALATED'
           then 'escalated' end,
      /*
       * Thirty days. Not a legal limit — there is none that applies to every
       * kind here — but the point past which a conduct or grievance case
       * stops being handled and starts being endured.
       */
      case when v.closed_on is null and v.days_open >= 30
           then 'open ' || v.days_open || ' days' end,
      /*
       * From `updated_at`, which is all there is. It moves on any edit, so
       * this says "changed" rather than "worked on": a case somebody opened
       * and retitled is not a case somebody is handling, and this cannot
       * tell the two apart. It is still the only thing that distinguishes a
       * live case from one nobody has looked at since the spring.
       */
      case when v.closed_on is null
            and (current_date - v.last_changed_on) >= 14
           then 'nothing changed on it for '
                || (current_date - v.last_changed_on) || ' days' end,
      /*
       * A case with nobody but its author on it cannot be read by anybody
       * else except the owner, so it is invisible to the very people who
       * would pick it up if its author left.
       */
      case when coalesce(p.n, 0) <= 1 and v.closed_on is null
           then 'only one person can see it' end
    ], null)
    from visible v
    left join parts p on p.case_id = v.id
   order by (v.closed_on is null) desc, v.days_open desc, v.reference;
end $function$;
