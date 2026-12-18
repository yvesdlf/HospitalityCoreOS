-- ---------------------------------------------------------------------------
-- A stock movement is corrected by the executive chef, and the old figure kept
-- ---------------------------------------------------------------------------
-- yves's standing rule (DECISIONS 2026-12-15): no record is locked for good.
-- It can be changed with the executive chef's permission, and the change is
-- dated. Stock movements were a strict ledger: a correction was always a new
-- movement. That stays the first answer, and it is still how a count posts.
-- A movement typed wrong (12 kg for 1.2 kg) can now also be corrected:
--
--   correct_stock_movement(movement, quantity, unit_cost, reason) is the only
--   way. It needs Inventory write, kitchen_approver_ok (the executive chef or
--   deputy, ADMIN/OWNER where nobody is named) and a reason. It writes
--   stock_movement_changes first, keeping the old and new quantity and cost,
--   who, when and why. Then it updates the movement through a transaction-
--   local setting naming that change.
--
--   stock_movements_append_only lets the update through only when that change
--   row exists for this movement with these figures, and only quantity and
--   unit cost move. Kind, product, lot, date, who recorded it: as they were.
--   Its body is the old one with that branch added.
--
--   A correction keeps the movement's direction. A receipt stays an addition
--   and an issue stays a removal; zero is allowed ("it did not happen").
--   Turning one into the other is two different events, and is recorded as a
--   new movement.
--
-- Balances are read from the movements, so a correction shows in every
-- balance from that date. That is the point. stock_movement_changes is what
-- makes the difference visible: an old report and a new one disagree, and
-- the change ledger says why.
--
-- Data model change (stock_movement_changes): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.stock_movement_changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  movement_id uuid not null references public.stock_movements(id) on delete cascade,
  old_quantity numeric not null,
  new_quantity numeric not null,
  old_unit_cost numeric,
  new_unit_cost numeric,
  reason text not null check (btrim(reason) <> ''),
  changed_by uuid,
  changed_by_email text,
  changed_at timestamptz not null default clock_timestamp()
);
create index if not exists stock_movement_changes_movement on public.stock_movement_changes (movement_id, changed_at);
alter table public.stock_movement_changes enable row level security;
create policy stock_movement_changes_read on public.stock_movement_changes for select to authenticated
  using (public.can_read_section('INVENTORY', org_id));
grant select on public.stock_movement_changes to authenticated;
insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('stock_movement_changes', 'INVENTORY', null)
on conflict (table_name) do nothing;

create or replace function public.correct_stock_movement(
  p_movement uuid, p_quantity numeric, p_unit_cost numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m record;
  change uuid;
begin
  select id, org_id, quantity, unit_cost into m from public.stock_movements where id = p_movement;
  if m.id is null or not public.can_read_section('INVENTORY', m.org_id) then
    raise exception 'there is no such movement' using errcode = 'P0002';
  end if;
  if not public.can_write_section('INVENTORY', m.org_id) then
    raise exception 'permission denied: no write access to Inventory' using errcode = '42501';
  end if;
  if not public.kitchen_approver_ok(m.org_id) then
    raise exception 'only the executive chef (the kitchen''s approver) or their deputy can correct a stock movement'
      using errcode = '42501',
            hint = 'Anybody with Inventory write can record a new movement instead.';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why the movement is being corrected' using errcode = '22023';
  end if;
  if p_quantity is null or (sign(p_quantity) <> 0 and sign(p_quantity) <> sign(m.quantity)) then
    raise exception 'a correction keeps the movement''s direction; record the opposite as a new movement'
      using errcode = '22023';
  end if;
  if p_unit_cost is not null and p_unit_cost < 0 then
    raise exception 'a unit cost is zero or more' using errcode = '22023';
  end if;

  insert into public.stock_movement_changes
    (org_id, movement_id, old_quantity, new_quantity, old_unit_cost, new_unit_cost, reason, changed_by, changed_by_email)
  values (m.org_id, m.id, m.quantity, p_quantity, m.unit_cost, coalesce(p_unit_cost, m.unit_cost), btrim(p_reason),
          auth.uid(), nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''))
  returning id into change;

  perform set_config('hcos.stock_change', change::text, true);
  update public.stock_movements
     set quantity = p_quantity, unit_cost = coalesce(p_unit_cost, m.unit_cost)
   where id = m.id;
  perform set_config('hcos.stock_change', '', true);
end;
$$;
revoke all on function public.correct_stock_movement(uuid, numeric, numeric, text) from public, anon;
grant execute on function public.correct_stock_movement(uuid, numeric, numeric, text) to authenticated;

create or replace function public.stock_movements_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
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

  -- A correction by the executive chef (correct_stock_movement, 0263): only
  -- quantity and unit cost, and only as the change ledger records them.
  if exists (select 1 from public.stock_movement_changes c
              where c.id::text = coalesce(current_setting('hcos.stock_change', true), '')
                and c.movement_id = old.id
                and c.new_quantity = new.quantity
                and c.new_unit_cost is not distinct from new.unit_cost)
     and (to_jsonb(new) - 'quantity' - 'unit_cost') = (to_jsonb(old) - 'quantity' - 'unit_cost') then
    return new;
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
