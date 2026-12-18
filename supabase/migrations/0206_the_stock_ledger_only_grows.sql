-- ---------------------------------------------------------------------------
-- INV-001: the stock ledger only grows, and shows its running balance
-- ---------------------------------------------------------------------------
-- stock_movements has been append-only by grant since 0016: signed-in users
-- may select and insert, nothing else. A grant stops a person; it does not
-- stop a security definer function, which runs as the table's owner, and
-- there are forty of those. AGENTS §4 says ledgers append, so the table now
-- says so itself.
--
-- What may still change a row, and why:
--   product_id, and nothing else, so merge_products (0103) can repoint a
--   duplicate's history onto the product that survives. That is the one
--   correction the history is better for.
--   A set-null from a deleted location, lot or business unit. The row stays;
--   it loses where it happened. Named as a gap in PROGRESS.
-- What may delete a row:
--   the venue being deleted (cascade);
--   the test suite's teardown, which sets hcos.ledger_cleanup for its own
--   session. Nobody signed in has a delete grant, so the setting only reaches
--   a superuser connection.
-- Deleting a product that has stock history is now refused: it used to take
-- its movements with it (on delete cascade), which is the quiet loss of
-- traceability 0103 was written to stop.
-- ---------------------------------------------------------------------------

create or replace function public.stock_movements_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_setting('hcos.ledger_cleanup', true) = 'on' then
      return old;
    end if;
    if pg_trigger_depth() > 1
       and not exists (select 1 from public.organizations o where o.id = old.org_id) then
      return old;                                  -- the venue itself is going
    end if;
    raise exception 'stock movements are a ledger: they are never deleted. A product with stock history is archived, not deleted.'
      using errcode = '42501';
  end if;

  -- UPDATE: a repoint by a merge, or a set-null from a deleted parent.
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  if (to_jsonb(new) - 'product_id') is distinct from (to_jsonb(old) - 'product_id') then
    raise exception 'stock movements are a ledger: a correction is a new movement, never an edit'
      using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger stock_movements_append_only
  before update or delete on public.stock_movements
  for each row execute function public.stock_movements_append_only();

/*
 * The balance after each movement, per product and location, in the order
 * things happened. Ties on occurred_at fall back to when the row was written
 * and then its id, so the same ledger always gives the same running figures.
 * security_invoker, as every view here is since 0077: it shows what the
 * caller may read of stock_movements and nothing more.
 */
create or replace view public.stock_ledger_running
with (security_invoker = true) as
select m.id, m.org_id, m.product_id, m.location_id, m.kind, m.quantity, m.unit,
       m.unit_cost, m.reason, m.occurred_at, m.actor_email,
       sum(m.quantity) over (
         partition by m.product_id, m.location_id
         order by m.occurred_at, m.created_at, m.id
         rows between unbounded preceding and current row) as balance_after
  from public.stock_movements m;

grant select on public.stock_ledger_running to authenticated;
