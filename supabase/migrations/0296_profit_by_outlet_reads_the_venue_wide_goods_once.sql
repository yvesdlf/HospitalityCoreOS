-- ---------------------------------------------------------------------------
-- Profit by outlet reads the venue-wide goods cost once, not once a row
-- ---------------------------------------------------------------------------
-- unit_profit_daily's "goods nobody attributed to an outlet" column was a
-- scalar subquery over cost_of_goods_daily, run for every outlet and day.
-- That view aggregates stock_movements and checks INVENTORY access per
-- movement, and since 0287 it also turns each movement's time into the
-- venue's day. So the whole movement table was scanned, and every row
-- checked, once for each row of the report: 63 times for a month at the
-- demo venue, about 0.65 of the query's 1.3 seconds.
--
-- In CI the reports page asks for twenty reports at once, and this one sat
-- open for more than five seconds. The keyboard suite's drill-through test
-- then found the page still saying "Loading…" (PR 113's CI, 22 Dec).
--
-- The figure is the same, computed once per venue and day in a CTE and
-- joined. Nothing else in the body changes; it is the live definition with
-- that one column moved.
-- ---------------------------------------------------------------------------

create or replace view public.unit_profit_daily with (security_invoker=true) as
 WITH days AS (
         SELECT DISTINCT daily_takings.business_unit_id,
            daily_takings.on_date
           FROM daily_takings
        UNION
         SELECT DISTINCT labour_cost_daily.business_unit_id,
            labour_cost_daily.on_date
           FROM labour_cost_daily
        UNION
         SELECT DISTINCT cost_of_goods_daily.business_unit_id,
            cost_of_goods_daily.on_date
           FROM cost_of_goods_daily
          WHERE (cost_of_goods_daily.business_unit_id IS NOT NULL)
        ), revenue AS (
         SELECT daily_takings.business_unit_id,
            daily_takings.on_date,
            sum(daily_takings.gross_amount) AS gross,
            sum(daily_takings.net_amount) AS net,
            sum(daily_takings.covers) AS covers
           FROM daily_takings
          GROUP BY daily_takings.business_unit_id, daily_takings.on_date
        ), labour AS (
         SELECT labour_cost_daily.business_unit_id,
            labour_cost_daily.on_date,
            sum(labour_cost_daily.cost) AS cost,
            sum(labour_cost_daily.hours) AS hours
           FROM labour_cost_daily
          GROUP BY labour_cost_daily.business_unit_id, labour_cost_daily.on_date
        ), goods AS (
         SELECT cost_of_goods_daily.business_unit_id,
            cost_of_goods_daily.on_date,
            sum(cost_of_goods_daily.total_cost) AS cost,
            sum(cost_of_goods_daily.wasted_cost) AS waste
           FROM cost_of_goods_daily
          WHERE (cost_of_goods_daily.business_unit_id IS NOT NULL)
          GROUP BY cost_of_goods_daily.business_unit_id, cost_of_goods_daily.on_date
        ), unattributed AS (
         SELECT cost_of_goods_daily.org_id,
            cost_of_goods_daily.on_date,
            (sum(cost_of_goods_daily.total_cost))::numeric(18,5) AS cost
           FROM cost_of_goods_daily
          WHERE (cost_of_goods_daily.business_unit_id IS NULL)
          GROUP BY cost_of_goods_daily.org_id, cost_of_goods_daily.on_date
        )
 SELECT b.org_id,
    b.id AS business_unit_id,
    b.code AS unit_code,
    b.name AS unit_name,
    d.on_date,
    r.gross AS revenue_gross,
    r.net AS revenue_net,
    r.covers,
    l.hours AS labour_hours,
    l.cost AS labour_cost,
    g.cost AS goods_cost,
    g.waste AS waste_cost,
    (((COALESCE(r.net, (0)::numeric) - COALESCE(l.cost, (0)::numeric)) - COALESCE(g.cost, (0)::numeric)))::numeric(18,5) AS gross_profit,
        CASE
            WHEN (COALESCE(r.net, (0)::numeric) > (0)::numeric) THEN round((((100)::numeric * ((COALESCE(r.net, (0)::numeric) - COALESCE(l.cost, (0)::numeric)) - COALESCE(g.cost, (0)::numeric))) / r.net), 2)
            ELSE NULL::numeric
        END AS gross_profit_percent,
    ua.cost AS unattributed_goods_cost
   FROM (((((days d
     JOIN business_units b ON ((b.id = d.business_unit_id)))
     LEFT JOIN revenue r ON (((r.business_unit_id = b.id) AND (r.on_date = d.on_date))))
     LEFT JOIN labour l ON (((l.business_unit_id = b.id) AND (l.on_date = d.on_date))))
     LEFT JOIN goods g ON (((g.business_unit_id = b.id) AND (g.on_date = d.on_date))))
     LEFT JOIN unattributed ua ON (((ua.org_id = b.org_id) AND (ua.on_date = d.on_date))))
  WHERE can_read_section('PAY'::text, b.org_id, NULL::uuid);
