-- ---------------------------------------------------------------------------
-- INV-003: waste is logged with a reason from the list, at today's price
-- ---------------------------------------------------------------------------
-- The waste dialog offered a list of reasons, but the ledger accepted any
-- text or none, and took the price from whatever the browser sent. A waste
-- report grouped by reason is only as good as the worst caller, and a cost the
-- browser chose is a cost anybody can choose.
--
-- Two rules, on insert only (the ledger is append-only, and older rows are
-- left as they were written):
--   * a WASTE movement names one of the reasons in waste_reasons;
--   * its unit_cost is the product's current gross price per unit, from
--     product_costs, whatever was sent. With no price on file the cost is
--     blank, not invented: an unvalued line is honest, a guessed one is not.
--
-- The list is the same for every venue for now (decided on yves's behalf):
-- the spec's reasons (INV-FUNC-003 AC1) plus the ones the kitchen already
-- used. Stored as the words people pick, because that is what the ledger has
-- always held and what reports group on.
-- ---------------------------------------------------------------------------

create table if not exists public.waste_reasons (
  reason text primary key,
  sort_order integer not null
);

insert into public.waste_reasons (reason, sort_order) values
  ('Spoiled', 10), ('Expired', 20), ('Overproduction', 30), ('Quality issue', 40),
  ('Prep trim', 50), ('Cooking error', 60), ('Dropped', 70), ('Customer return', 80),
  ('Staff meal', 90)
on conflict (reason) do nothing;

alter table public.waste_reasons enable row level security;
drop policy if exists waste_reasons_read on public.waste_reasons;
create policy waste_reasons_read on public.waste_reasons for select to authenticated using (true);
revoke all on public.waste_reasons from anon, authenticated;
grant select on public.waste_reasons to authenticated;

create or replace function public.stock_movements_waste()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind <> 'WASTE' then
    return new;
  end if;
  if new.reason is null or not exists (select 1 from public.waste_reasons w where w.reason = new.reason) then
    raise exception 'waste needs a reason from the list (got %)', coalesce(new.reason, 'none')
      using errcode = '23514';
  end if;
  new.unit_cost := (select c.gross_price_per_unit from public.product_costs c
                     where c.product_id = new.product_id and c.org_id = new.org_id);
  return new;
end;
$$;

-- Sorts after stock_movements_set_org, so org_id is known when the price is read.
drop trigger if exists stock_movements_waste on public.stock_movements;
create trigger stock_movements_waste before insert on public.stock_movements
  for each row execute function public.stock_movements_waste();
