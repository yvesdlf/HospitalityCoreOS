-- ---------------------------------------------------------------------------
-- SUP-004: the cheapest supplier is one that still supplies
-- ---------------------------------------------------------------------------
-- product_supplier_options ranked every link by unit price, active or not
-- (0046, carried into 0166). A supplier switched off because it stopped
-- delivering kept its old, low price, ranked first, and the product panel
-- then told the buyer the preferred supplier was dearer than one they can no
-- longer order from. Found writing the SUP-004 test, which set up exactly
-- that and got the inactive supplier at rank 1.
--
-- Now only active links are ranked; an inactive one has no rank. The view's
-- columns and their types are unchanged, so nothing reading it moves.
-- ---------------------------------------------------------------------------

create or replace view public.product_supplier_options with (security_invoker = true) as
select ps.id,
       ps.org_id,
       ps.product_id,
       p.name as product_name,
       ps.supplier_id,
       s.name as supplier_name,
       ps.supplier_sku,
       ps.pack_qty,
       ps.pack_unit,
       pc.pack_price,
       pc.price_per_unit,
       pc.price_updated_on,
       ps.lead_time_days,
       ps.minimum_order_qty,
       ps.is_preferred,
       ps.active,
       ps.note,
       case when ps.active then
         rank() over (partition by ps.product_id, ps.active order by pc.price_per_unit)
       end as price_rank,
       count(*) filter (where ps.active) over (partition by ps.product_id) as supplier_count
  from public.product_suppliers ps
  join public.products p on p.id = ps.product_id
  join public.suppliers s on s.id = ps.supplier_id
  left join public.product_supplier_costs pc on pc.product_supplier_id = ps.id
 where ps.org_id in (select public.auth_org_ids());
