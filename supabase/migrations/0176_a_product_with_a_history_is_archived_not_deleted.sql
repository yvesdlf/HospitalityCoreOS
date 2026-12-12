-- ---------------------------------------------------------------------------
-- PRD-001: a product with a history is archived, not deleted
-- ---------------------------------------------------------------------------
-- Found by trying it. As a venue's owner, through row security, the API
-- accepted
--
--     delete from products where id = …
--
-- for a product with stock movements, and the foreign keys cascaded: its
-- stock movements, lots, stocktake lines and contract prices went with it.
-- stock_movements is a ledger (append only, no delete grant), but a cascade
-- runs as the table's owner and grants do not stop it. Receipts, invoices,
-- orders, requisitions and returns were kept with a null product, which is
-- a record of buying nothing in particular.
--
-- The spec asks for soft delete, and the app already has it: Discontinued
-- (lib/archive.ts). So a product that anything refers to is refused, with
-- the way out in the message; one that nothing refers to (made by mistake a
-- minute ago) can still go. The check names the tables rather than reading
-- the catalogue's foreign keys, so a table added later that should count is
-- caught by 115's wiring check rather than silently left out.
--
-- A product merge (0103) moves every one of these to the survivor before it
-- deletes the losers, so it is not refused.
--
-- 178/2002 Art 18: traceability one step back means knowing what was
-- received and used. A deleted product makes that history unreadable.
-- ---------------------------------------------------------------------------

create or replace function public.product_history_tables()
returns text[]
language sql
immutable
set search_path to ''
as $$
  select array[
    'stock_movements', 'stock_lots', 'stocktake_lines',
    'goods_receipt_lines', 'supplier_invoice_lines', 'purchase_order_lines',
    'requisition_lines', 'supplier_return_lines', 'rfq_lines', 'contract_prices',
    'recipe_lines', 'sub_recipe_lines', 'menu_item_modifiers',
    'housekeeping_consumables', 'product_pour'
  ];
$$;

create or replace function public.product_keep_history()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  t text;
  found_in text;
begin
  -- An organisation being deleted takes everything of its own with it, and
  -- that is the one delete this must not stand in the way of. The cascade
  -- from organizations runs after the organisation row is gone, so its
  -- absence is the sign.
  if not exists (select 1 from public.organizations where id = old.org_id) then
    return old;
  end if;
  -- Hold the row, so a stock movement cannot arrive between the look and
  -- the delete and be cascaded away with it.
  perform 1 from public.products where id = old.id for update;
  foreach t in array public.product_history_tables() loop
    execute format('select 1 from public.%I where product_id = $1 limit 1', t)
      into found_in using old.id;
    if found_in is not null then
      raise exception '% has a history (%), so it cannot be deleted. Archive it instead: set it to Discontinued, and it stays out of the lists and keeps its records.',
        old.name, replace(t, '_', ' ')
        using errcode = 'restrict_violation';
    end if;
  end loop;
  return old;
end $$;

revoke all on function public.product_keep_history() from public, anon, authenticated;

create trigger products_keep_history before delete on public.products
  for each row execute function public.product_keep_history();
