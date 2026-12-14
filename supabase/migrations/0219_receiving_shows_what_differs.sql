-- ---------------------------------------------------------------------------
-- PUR-003: receiving records condition and photographs, and shows variance
-- ---------------------------------------------------------------------------
-- Receiving already took quantities, rejections with a reason, the vehicle
-- temperature and lots. Two things were missing.
--
-- Photographs. A damaged pallet or a warm crate is a credit-note argument,
-- and the argument is won with a picture taken at the door. Goods receipts
-- become an attachment parent, guarded by PURCHASING like the receipt itself,
-- and kept two years, the same as a stock movement's.
--
-- Variance. What arrived against what was ordered, per order line: accepted,
-- rejected, still owed or over-delivered, and whether the price on the
-- delivery differs from the order. One view, so the receiving screen, the
-- order and the supplier scorecard read the same figures.
--
-- The attachment functions are restated with one more branch each. They are
-- CASE expressions with no registry to add a row to; test 149 checks that
-- every value of attachment_parent has a section, an organisation and a
-- visibility rule, so the next one added cannot be forgotten.
-- ---------------------------------------------------------------------------

create or replace function public.attachment_parent_section(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type
    when 'WORK_ORDER'     then 'MAINTENANCE'
    when 'HACCP_RECORD'   then 'HYGIENE'
    when 'STOCK_MOVEMENT' then 'INVENTORY'
    when 'REQUEST'        then 'REQUESTS'
    when 'GOODS_RECEIPT'  then 'PURCHASING'
  end;
$$;

create or replace function public.attachment_parent_org(p_type text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'WORK_ORDER'     then (select w.org_id from public.work_orders w where w.id = p_id)
    when 'HACCP_RECORD'   then (select h.org_id from public.haccp_records h where h.id = p_id)
    when 'STOCK_MOVEMENT' then (select m.org_id from public.stock_movements m where m.id = p_id)
    when 'REQUEST'        then (select r.org_id from public.requests r where r.id = p_id)
    when 'GOODS_RECEIPT'  then (select g.org_id from public.goods_receipts g where g.id = p_id)
  end;
$$;

create or replace function public.can_see_attachment(p_type text, p_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    case p_type
      when 'WORK_ORDER'     then exists (select 1 from public.work_orders w where w.id = p_id)
      when 'HACCP_RECORD'   then exists (select 1 from public.haccp_records h where h.id = p_id)
      when 'STOCK_MOVEMENT' then exists (select 1 from public.stock_movements m where m.id = p_id)
      when 'REQUEST'        then exists (select 1 from public.requests r where r.id = p_id)
      when 'GOODS_RECEIPT'  then exists (select 1 from public.goods_receipts g where g.id = p_id)
    end, false);
$$;

-- Retention: a seeder of its own, registered, rather than a rewrite of
-- seed_media_defaults (AGENTS.md: the fifth rewrite of a seeder dropped the
-- fourth's line).
create or replace function public.seed_receiving_media(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.attachment_retention (org_id, parent_type, kind, keep_days)
  values (p_org, 'GOODS_RECEIPT', 'IMAGE', 730),
         (p_org, 'GOODS_RECEIPT', 'VIDEO', 90)
  on conflict (org_id, parent_type, kind) do nothing;
end;
$$;

insert into public.organization_seeders (ordinal, function_name, note)
values (102, 'seed_receiving_media', 'Retention for delivery photographs. 0219.')
on conflict do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_receiving_media(o.id);
  end loop;
end $$;

/*
 * Per order line: what was ordered, what came, what was turned away, what is
 * still owed (negative when more came than was ordered), and the price the
 * deliveries were booked at against the order's.
 */
create or replace view public.purchase_order_line_receiving
with (security_invoker = true) as
select pol.org_id, pol.purchase_order_id, pol.id as purchase_order_line_id, pol.product_id, pol.description,
       pol.unit, pol.quantity as ordered,
       coalesce(sum(grl.quantity_received), 0)::numeric(18,5) as received,
       coalesce(sum(grl.quantity_rejected), 0)::numeric(18,5) as rejected,
       coalesce(sum(grl.quantity_received - grl.quantity_rejected), 0)::numeric(18,5) as accepted,
       (pol.quantity - coalesce(sum(grl.quantity_received - grl.quantity_rejected), 0))::numeric(18,5) as still_owed,
       pol.unit_price as ordered_price,
       max(grl.unit_price) filter (where grl.unit_price is distinct from pol.unit_price) as different_price,
       count(grl.id) as deliveries
  from public.purchase_order_lines pol
  left join public.goods_receipt_lines grl on grl.purchase_order_line_id = pol.id
 group by pol.id;
grant select on public.purchase_order_line_receiving to authenticated;

-- A seeder is for the organisation trigger, not for a browser (as 0123 did for the rest).
revoke execute on function public.seed_receiving_media(uuid) from public, anon, authenticated;
