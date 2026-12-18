-- ---------------------------------------------------------------------------
-- PUR-007: tax per line, entered with or without it
-- ---------------------------------------------------------------------------
-- A supplier quotes either way. A wholesaler's list is net of VAT/PPN; a
-- market stall's price includes it. Both were typed into unit_price as if
-- net, so an inclusive price was taxed twice on the order.
--
-- Now a line can carry what was typed (entered_price) and whether that
-- included tax (entered_incl_tax). The database derives the net unit_price
-- from them and the line_total from the net price, so totals, matching,
-- budgets and the ledger postings all keep reading net figures as before.
--
-- line_total is always derived here. The browser used to send it,
-- multiplied in floating point (AGENTS §3); a client is no longer trusted
-- with a sum the database can do itself.
--
-- The tax rate was already per line (0021). Each line's rate is now chosen
-- when the order is raised, so a delivery of food and cleaning chemicals
-- each gets its own.
-- ---------------------------------------------------------------------------

alter table public.purchase_order_lines
  add column if not exists entered_price numeric(18,5),
  add column if not exists entered_incl_tax boolean not null default false;

alter table public.purchase_order_lines
  drop constraint if exists purchase_order_lines_tax_range,
  add constraint purchase_order_lines_tax_range check (tax_percent >= 0 and tax_percent <= 100);

create or replace function public.purchase_order_line_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.entered_price is not null then
    new.unit_price := case
      when new.entered_incl_tax then round(new.entered_price / (1 + new.tax_percent / 100), 5)
      else new.entered_price
    end;
  end if;
  new.line_total := round(new.quantity * new.unit_price, 5);
  return new;
end;
$$;

drop trigger if exists purchase_order_lines_price on public.purchase_order_lines;
create trigger purchase_order_lines_price
  before insert or update on public.purchase_order_lines
  for each row execute function public.purchase_order_line_price();
