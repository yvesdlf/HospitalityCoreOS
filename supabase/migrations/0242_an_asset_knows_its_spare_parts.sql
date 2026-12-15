-- ---------------------------------------------------------------------------
-- AST-009: the spare parts an asset needs, their stock, and reordering them
-- ---------------------------------------------------------------------------
-- A part is an ordinary product (a fryer element, a door seal) so its stock
-- is the stock ledger's and its order is an ordinary requisition: nothing
-- new to count or approve. What is new is the link: which parts belong to
-- which asset, and how many should be on the shelf.
--
-- The link is configuration, like a par level, not history: deleting it
-- loses no record, so it is not in product_history_tables() and test 115
-- lists it beside product_par_levels.
--
-- Written with Maintenance write; read with Maintenance. Both ends must be
-- the same venue's, checked by trigger, because a foreign key alone would
-- let one venue's asset name another venue's product.
--
-- Data model change (asset_spare_parts): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.asset_spare_parts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  -- How many to keep on the shelf for this asset. Null: linked, no minimum.
  min_qty numeric(18,5) check (min_qty >= 0),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (asset_id, product_id)
);

create or replace function public.asset_spare_parts_same_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.assets a where a.id = new.asset_id and a.org_id = new.org_id) then
    raise exception 'that asset belongs to another organisation' using errcode = '42501';
  end if;
  if not exists (select 1 from public.products p where p.id = new.product_id and p.org_id = new.org_id) then
    raise exception 'that product belongs to another organisation' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.asset_spare_parts_same_org() from public, anon, authenticated;

create trigger asset_spare_parts_set_org before insert on public.asset_spare_parts
  for each row execute function public.set_org_id();
create trigger asset_spare_parts_touch before update on public.asset_spare_parts
  for each row execute function public.set_updated_at();
create trigger asset_spare_parts_tenant before insert or update on public.asset_spare_parts
  for each row execute function public.asset_spare_parts_same_org();
create trigger asset_spare_parts_section_guard before insert or update or delete on public.asset_spare_parts
  for each row execute function public.require_section_write('MAINTENANCE');

alter table public.asset_spare_parts enable row level security;
create policy asset_spare_parts_read on public.asset_spare_parts for select to authenticated
  using (public.can_read_section('MAINTENANCE', org_id));
create policy asset_spare_parts_insert on public.asset_spare_parts for insert to authenticated
  with check (public.can_write_section('MAINTENANCE', org_id));
create policy asset_spare_parts_update on public.asset_spare_parts for update to authenticated
  using (public.can_write_section('MAINTENANCE', org_id)) with check (public.can_write_section('MAINTENANCE', org_id));
create policy asset_spare_parts_delete on public.asset_spare_parts for delete to authenticated
  using (public.can_write_section('MAINTENANCE', org_id));
grant select, insert, update, delete on public.asset_spare_parts to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because)
values ('asset_spare_parts', 'MAINTENANCE', null)
on conflict (table_name) do nothing;

-- Parts with their stock, and how many to order to get back to the minimum.
-- Security invoker. product_stock sums the movements the reader can see and
-- calls the rest 0, so somebody without Inventory would read every part as
-- out of stock. On hand is null for them instead: not known, not none.
create or replace view public.asset_spare_part_stock
with (security_invoker = true)
as
select sp.id, sp.org_id, sp.asset_id, sp.product_id, p.name as product_name,
       coalesce(p.stock_unit, p.total_unit, p.pack_unit) as unit,
       sp.min_qty, sp.note,
       case when public.can_read_section('INVENTORY', sp.org_id) then s.on_hand end as on_hand,
       case when public.can_read_section('INVENTORY', sp.org_id) and sp.min_qty is not null and s.on_hand < sp.min_qty
            then sp.min_qty - s.on_hand end as to_order
  from public.asset_spare_parts sp
  join public.products p on p.id = sp.product_id
  left join public.product_stock s on s.product_id = sp.product_id;

grant select on public.asset_spare_part_stock to authenticated;
