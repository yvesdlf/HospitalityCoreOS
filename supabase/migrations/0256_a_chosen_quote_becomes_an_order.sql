-- ---------------------------------------------------------------------------
-- PUR-006: the quotes awarded on a request become draft orders
-- ---------------------------------------------------------------------------
-- 0032 let a buyer ask several suppliers, compare and award per line, and
-- left rfq_awards.purchase_order_id "filled in when the award becomes a
-- real order". Nothing filled it in. This does: one draft order per
-- awarded supplier, at the quoted price, numbered by the database.
--
-- Security invoker: the orders are inserted as the caller, so Purchasing
-- write, the unit checks and every purchase-order trigger apply exactly as
-- they do to an order typed by hand. The orders are DRAFT, so they still go
-- through approval before anything is sent.
--
-- Tax is the rate given, or the venue's default rate when none is, per line
-- as the requisition route starts; the draft can be corrected before approval.
-- ---------------------------------------------------------------------------

create or replace function public.order_rfq_awards(p_rfq uuid, p_tax_percent numeric default null)
returns setof uuid
language plpgsql
set search_path = ''
as $$
declare
  r record;
  s record;
  po uuid;
  rate numeric;
begin
  select * into r from public.rfqs where id = p_rfq;
  if not found then
    raise exception 'no such request for quotes' using errcode = '42501';
  end if;
  if not exists (select 1 from public.rfq_awards a where a.rfq_id = p_rfq and a.purchase_order_id is null) then
    raise exception 'nothing awarded on this request is waiting to be ordered' using errcode = '23514';
  end if;

  rate := coalesce(p_tax_percent,
                   (select t.percent from public.tax_rates t where t.org_id = r.org_id and t.is_default limit 1), 0);

  for s in select distinct a.supplier_id from public.rfq_awards a
            where a.rfq_id = p_rfq and a.purchase_order_id is null order by 1 loop
    insert into public.purchase_orders (org_id, reference, supplier_id, status, expected_on,
                                        created_by, created_by_email, notes)
    values (r.org_id, '', s.supplier_id, 'DRAFT', r.needed_by, auth.uid(),
            nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''),
            'From quote request ' || coalesce(r.reference, r.title))
    returning id into po;

    insert into public.purchase_order_lines (org_id, purchase_order_id, product_id, description, quantity,
                                             unit, entered_price, entered_incl_tax, tax_percent, line_number)
    select l.org_id, po, l.product_id, l.description, l.quantity, l.unit, q.unit_price, false,
           rate, row_number() over (order by l.line_number)
      from public.rfq_awards a
      join public.rfq_lines l on l.id = a.rfq_line_id
      join public.rfq_quotes q on q.rfq_line_id = l.id and q.supplier_id = a.supplier_id
     where a.rfq_id = p_rfq and a.supplier_id = s.supplier_id and a.purchase_order_id is null;

    update public.rfq_awards a set purchase_order_id = po
     where a.rfq_id = p_rfq and a.supplier_id = s.supplier_id and a.purchase_order_id is null;
    return next po;
  end loop;
end $$;
grant execute on function public.order_rfq_awards(uuid, numeric) to authenticated;

-- An award is ordered once, only to an order from the supplier awarded, and
-- once ordered it is neither changed nor withdrawn: the order points back at it.
create or replace function public.rfq_award_order_is_fixed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.purchase_order_id is not null then
      raise exception 'an ordered award cannot be withdrawn; cancel the order instead' using errcode = '23514';
    end if;
    return old;
  end if;
  if old.purchase_order_id is not null and new.purchase_order_id is distinct from old.purchase_order_id then
    raise exception 'this award has already been ordered' using errcode = '23514';
  end if;
  if new.purchase_order_id is not null and not exists (
       select 1 from public.purchase_orders o
        where o.id = new.purchase_order_id and o.supplier_id = new.supplier_id and o.org_id = new.org_id) then
    raise exception 'an award is ordered from the supplier it was awarded to' using errcode = '23514';
  end if;
  if old.purchase_order_id is not null and (new.supplier_id, new.quote_id, new.rfq_line_id)
       is distinct from (old.supplier_id, old.quote_id, old.rfq_line_id) then
    raise exception 'an ordered award cannot be changed' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.rfq_award_order_is_fixed() from public, anon, authenticated;
create trigger rfq_awards_order_fixed before update or delete on public.rfq_awards
  for each row execute function public.rfq_award_order_is_fixed();
