-- ---------------------------------------------------------------------------
-- INV-007: what the stock was worth at the end of a given day
-- ---------------------------------------------------------------------------
-- Quantity on hand at the moment is the sum of the ledger's movements up to
-- it, so the ledger answers "as of" without any snapshot table: movements are
-- never edited (a correction is a new movement), so the figure for a past
-- date does not drift when somebody fixes something today, which a snapshot
-- copied from the live balance would hide.
--
-- Valued at the weighted average cost of what was received up to that moment
-- (periodic weighted average). Not today's price: a month-end valuation that
-- changes when a supplier raises prices in the following month is not a
-- month-end valuation.
--
-- Three things a figure here refuses to pretend:
--   - stock with no costed receipt has no value, not a value of zero;
--   - a product moved in more than one unit is not added up across them;
--   - negative stock (more used than recorded in) is shown and not valued.
--
-- Cost is money, so it follows the COSTS section like every other cost
-- figure (0166): somebody who can read stock but not costs sees quantities
-- and no value.
-- ---------------------------------------------------------------------------

create or replace function public.stock_valuation(p_org uuid, p_as_of timestamptz)
returns table (
  product_id uuid,
  product_name text,
  category text,
  unit text,
  on_hand numeric,
  average_cost numeric,
  value numeric,
  problem text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with moves as (
    -- RLS on stock_movements decides what the caller can see at all.
    select m.product_id, m.unit, m.quantity, m.kind, m.unit_cost
      from public.stock_movements m
     where m.org_id = p_org and m.occurred_at <= p_as_of
  ),
  per_product as (
    select product_id,
           count(distinct unit) as units,
           min(unit) as unit,
           sum(quantity) as on_hand,
           sum(quantity) filter (where kind = 'RECEIPT' and unit_cost is not null and quantity > 0) as costed_in,
           sum(quantity * unit_cost) filter (where kind = 'RECEIPT' and unit_cost is not null and quantity > 0) as costed_spend
      from moves
     group by product_id
  )
  select pp.product_id, p.name, p.category,
         case when pp.units = 1 then pp.unit end,
         case when pp.units = 1 then pp.on_hand end,
         case when public.can_read_section('COSTS', p_org) and pp.units = 1 and pp.costed_in > 0
              then round(pp.costed_spend / pp.costed_in, 5) end,
         case when public.can_read_section('COSTS', p_org) and pp.units = 1 and pp.costed_in > 0 and pp.on_hand >= 0
              then round(pp.on_hand * pp.costed_spend / pp.costed_in, 2) end,
         case
           when pp.units > 1 then 'moved in more than one unit; not added up'
           when pp.on_hand < 0 then 'more recorded out than in; not valued'
           when coalesce(pp.costed_in, 0) = 0 and pp.on_hand <> 0 then 'no costed receipt; value not known'
         end
    from per_product pp
    join public.products p on p.id = pp.product_id
   where pp.on_hand <> 0 or pp.units > 1
   order by p.name;
$$;
revoke all on function public.stock_valuation(uuid, timestamptz) from public, anon;
grant execute on function public.stock_valuation(uuid, timestamptz) to authenticated;

-- "As of 31 March" is the end of 31 March where the venue is, not in
-- Greenwich: for a venue in Dubai, UTC midnight is four in the morning of
-- the next day, and a delivery at two would land in the wrong month.
create function public.stock_valuation_on(p_org uuid, p_date date)
returns table (
  product_id uuid, product_name text, category text, unit text,
  on_hand numeric, average_cost numeric, value numeric, problem text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from public.stock_valuation(
    p_org,
    ((p_date + 1)::timestamp at time zone coalesce(
       (select o.timezone from public.organizations o where o.id = p_org), 'UTC'))
    - interval '1 microsecond');
$$;
revoke all on function public.stock_valuation_on(uuid, date) from public, anon;
grant execute on function public.stock_valuation_on(uuid, date) to authenticated;
