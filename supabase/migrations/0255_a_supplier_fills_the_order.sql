-- ---------------------------------------------------------------------------
-- SUP-005: the scorecard gains fill rate and price variance
-- ---------------------------------------------------------------------------
-- 0110 measured on time, rejection, price movement and invoices in
-- argument. Two things the ticket asks for were missing:
--
--   fill rate       of the order lines a supplier finished delivering, how
--                   many came in full. Counted by line, not by quantity:
--                   adding kilos of fish to boxes of lemons is not a number.
--   price variance  lines that were booked in at a price other than the
--                   order's (0219's purchase_order_line_receiving).
--
-- Only orders that are RECEIVED or CLOSED are scored. An order still being
-- delivered is short only because it is not finished, and scoring it would
-- punish whoever has the most open orders.
--
-- The scorecard view is restated in full to add columns at its end; test 51
-- guards everything it already said and test 177 the new parts.
-- ---------------------------------------------------------------------------

create or replace function public.seed_scorecard_fill(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.venue_parameters
    (org_id, code, name, description, value, unit, min_value, max_value)
  values
    (p_org, 'SCORECARD_FILL_PERCENT', 'Lines delivered in full',
     'Below this share of finished order lines arriving in full, fill rate is flagged.',
     95, '%', 0, 100)
  on conflict (org_id, code) do nothing;
end $$;
revoke all on function public.seed_scorecard_fill(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
select coalesce(max(ordinal), 0) + 1, 'seed_scorecard_fill',
       'Fill-rate threshold for the supplier scorecard (0255)'
  from public.organization_seeders
on conflict (function_name) do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_scorecard_fill(o.id);
  end loop;
end $$;

create or replace view public.supplier_fill_record
with (security_invoker = true) as
  with window_days as (
    select org_id,
           coalesce(max(value) filter (where code = 'SCORECARD_DAYS'), 180)::int as days
      from public.venue_parameters
     group by org_id
  ),
  finished as (
    select o.org_id, o.supplier_id, o.id
      from public.purchase_orders o
      join window_days w on w.org_id = o.org_id
     where o.status in ('RECEIVED', 'CLOSED')
       and exists (select 1 from public.goods_receipts r
                    where r.purchase_order_id = o.id and r.received_on >= current_date - w.days)
  )
  select f.org_id, f.supplier_id,
         count(*)                                           as lines_scored,
         count(*) filter (where l.accepted < l.ordered)     as lines_short,
         round(count(*) filter (where l.accepted >= l.ordered) * 100.0 / count(*), 1) as fill_percent,
         count(*) filter (where l.different_price is not null) as lines_at_another_price
    from finished f
    join public.purchase_order_line_receiving l on l.purchase_order_id = f.id
   group by f.org_id, f.supplier_id;
grant select on public.supplier_fill_record to authenticated;

create or replace view public.supplier_scorecard
with (security_invoker = true) as
  with thresholds as (
    select
      org_id,
      coalesce(max(value) filter (where code = 'SCORECARD_DAYS'), 180)::int as days,
      coalesce(max(value) filter (where code = 'SCORECARD_MIN_ORDERS'), 5)::int as min_orders,
      coalesce(max(value) filter (where code = 'SCORECARD_LATE_PERCENT'), 15) as late_limit,
      coalesce(max(value) filter (where code = 'SCORECARD_REJECT_PERCENT'), 3) as reject_limit,
      coalesce(max(value) filter (where code = 'SCORECARD_DISPUTE_PERCENT'), 10) as dispute_limit,
      coalesce(max(value) filter (where code = 'SCORECARD_FILL_PERCENT'), 95) as fill_limit
    from public.venue_parameters
    group by org_id
  ),
  /*
   * Price movement, over the same window. `supplier_price_history` already
   * computes each move against the one before it with `lag`, so this counts
   * rises rather than recomputing them — and recomputing them here would be
   * the second implementation that disagrees with the first.
   */
  prices as (
    select
      h.org_id,
      h.supplier_id,
      count(*) filter (where h.moved_percent is not null)  as price_changes,
      count(*) filter (where h.moved_percent > 0)          as price_rises,
      round(avg(h.moved_percent) filter (where h.moved_percent is not null), 1)
                                                           as average_move_percent
    from public.supplier_price_history h
    join thresholds t on t.org_id = h.org_id
   where h.valid_from >= current_date - t.days
   group by h.org_id, h.supplier_id
  )
  select
    s.org_id,
    s.id                      as supplier_id,
    s.name                    as supplier_name,
    t.days                    as window_days,

    d.deliveries_scored,
    d.late,
    d.late_percent,
    d.worst_days_late,
    (d.late_percent > t.late_limit)        as lateness_flagged,

    q.quantity_received,
    q.quantity_rejected,
    q.rejected_percent,
    (q.rejected_percent > t.reject_limit)  as quality_flagged,

    p.price_changes,
    p.price_rises,
    p.average_move_percent,

    w.invoices,
    w.in_argument,
    w.argued_percent,
    w.credit_notes,
    (w.argued_percent > t.dispute_limit)   as paperwork_flagged,

    /*
     * A count of flags raised, not a score. It sorts the list without
     * claiming the three concerns are commensurable.
     */
    (coalesce((d.late_percent > t.late_limit)::int, 0)
     + coalesce((q.rejected_percent > t.reject_limit)::int, 0)
     + coalesce((w.argued_percent > t.dispute_limit)::int, 0)
     + coalesce((f.fill_percent < t.fill_limit)::int, 0))  as concerns,

    /*
     * Said outright, because the alternative is a league table whose bottom
     * is whoever delivered least. A supplier late once out of one delivery
     * is 100% late, which is true and means nothing.
     */
    (coalesce(d.deliveries_scored, 0) < t.min_orders)      as thin_evidence,
    /* How much of the card could be filled in at all. */
    ((d.deliveries_scored is not null)::int
     + (q.rejected_percent is not null)::int
     + (w.invoices is not null)::int
     + (f.lines_scored is not null)::int)                  as components_measured,

    -- 0255, appended: a view's columns can only be added at the end.
    f.lines_scored                         as fill_lines_scored,
    f.lines_short,
    f.fill_percent,
    (f.fill_percent < t.fill_limit)        as fill_flagged,
    f.lines_at_another_price
  from public.suppliers s
  join thresholds t on t.org_id = s.org_id
  left join public.supplier_delivery_record d
    on d.supplier_id = s.id and d.org_id = s.org_id
  left join public.supplier_quality_record q
    on q.supplier_id = s.id and q.org_id = s.org_id
  left join public.supplier_paperwork_record w
    on w.supplier_id = s.id and w.org_id = s.org_id
  left join prices p
    on p.supplier_id = s.id and p.org_id = s.org_id
  left join public.supplier_fill_record f
    on f.supplier_id = s.id and f.org_id = s.org_id;

grant select on public.supplier_scorecard to authenticated;
