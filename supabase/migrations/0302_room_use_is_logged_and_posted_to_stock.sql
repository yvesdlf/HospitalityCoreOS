-- ---------------------------------------------------------------------------
-- HSK-012: minibar, linen and amenities, logged on the room and posted to stock
-- ---------------------------------------------------------------------------
-- Gap Brief Part 2 §4.2: "An attendant logs minibar and linen on the room;
-- amenity use is posted as stock movements and costed."
--
-- 0056 made amenities ordinary stock (housekeeping_consumables: how much of
-- a product each room type uses per clean), but only to forecast the day.
-- Nothing recorded what a room actually used, so the shelf never went down.
--
-- room_consumption is housekeeping's own record, kept append-only:
--   AMENITY  written automatically when a room's clean is marked done, from
--            the room type's consumables list. An attendant can add more.
--   MINIBAR  what the guest took. The bill is the property system's job;
--            here it is stock leaving the shelf.
--   LINEN    pieces changed or sent to laundry. Linen comes back, so it is
--            counted for the laundry and never posted as use.
--
-- Posting is a second step, done by somebody with Inventory write:
-- post_room_consumption(org, through) turns every unposted AMENITY and
-- MINIBAR row up to that day into a USAGE movement, costed at the product's
-- current price like waste (0213). It follows post_sales_consumption (0092).
-- An attendant does not normally have stock rights, and should not need them
-- to say what a room used.
--
-- A mistake is corrected by a negative row that names the one it corrects;
-- nothing is edited or deleted. The posting columns are the one exception,
-- and only the posting function sets them.
-- ---------------------------------------------------------------------------

create table if not exists public.room_consumption (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations (id) on delete cascade,
  room_id            uuid not null references public.rooms (id) on delete cascade,
  task_id            uuid references public.housekeeping_tasks (id) on delete set null,
  product_id         uuid not null references public.products (id) on delete restrict,
  category           text not null check (category in ('AMENITY', 'MINIBAR', 'LINEN')),
  quantity           numeric(18,5) not null check (quantity <> 0),
  unit               text,
  used_on            date,
  corrects_id        uuid references public.room_consumption (id),
  note               text,
  recorded_by_email  text,
  recorded_at        timestamptz not null default now(),
  stock_movement_id  uuid references public.stock_movements (id),
  posted_at          timestamptz,
  posted_by_email    text,
  constraint room_consumption_negative_corrects check (quantity > 0 or corrects_id is not null)
);
create index if not exists idx_room_consumption_unposted on public.room_consumption (org_id, used_on)
  where stock_movement_id is null and category <> 'LINEN';
create index if not exists idx_room_consumption_room on public.room_consumption (room_id, used_on desc);

alter table public.room_consumption enable row level security;
revoke all on public.room_consumption from anon;
grant select, insert on public.room_consumption to authenticated;
drop policy if exists room_consumption_read on public.room_consumption;
create policy room_consumption_read on public.room_consumption for select to authenticated
  using (public.can_read_section('HOUSEKEEPING', org_id) or public.can_read_section('INVENTORY', org_id));
drop policy if exists room_consumption_insert on public.room_consumption;
create policy room_consumption_insert on public.room_consumption for insert to authenticated
  with check (public.can_write_section('HOUSEKEEPING', org_id));

drop trigger if exists room_consumption_set_org on public.room_consumption;
create trigger room_consumption_set_org before insert on public.room_consumption
  for each row execute function public.set_org_id();

create or replace function public.room_consumption_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.room_consumption;
begin
  if tg_op = 'DELETE' then
    -- As stock_movements (0263): the venue, or the room, itself going takes
    -- its record with it; nothing else does.
    if current_setting('hcos.ledger_cleanup', true) = 'on' then
      return old;
    end if;
    if pg_trigger_depth() > 1
       and (not exists (select 1 from public.organizations o where o.id = old.org_id)
            or not exists (select 1 from public.rooms r where r.id = old.room_id)) then
      return old;
    end if;
    raise exception 'room use is a record; correct it with a negative line' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    -- A deleted task leaves its lines (task_id set null), and a product
    -- merge repoints them. Nothing else about a line moves.
    if pg_trigger_depth() > 1
       and (to_jsonb(new) - 'task_id' - 'product_id') = (to_jsonb(old) - 'task_id' - 'product_id')
       and (new.task_id is null or new.task_id = old.task_id) then
      return new;
    end if;
    -- Only the posting may change a row, once, and only its own columns.
    if current_setting('hcos.posting_room_use', true) is distinct from 'on'
       or old.stock_movement_id is not null
       or (to_jsonb(new) - 'stock_movement_id' - 'posted_at' - 'posted_by_email')
          <> (to_jsonb(old) - 'stock_movement_id' - 'posted_at' - 'posted_by_email') then
      raise exception 'room use is a record; correct it with a negative line' using errcode = '42501';
    end if;
    return new;
  end if;

  if not exists (select 1 from public.rooms r where r.id = new.room_id and r.org_id = new.org_id) then
    raise exception 'that room is not this venue''s' using errcode = '23514';
  end if;
  if not exists (select 1 from public.products p where p.id = new.product_id and p.org_id = new.org_id) then
    raise exception 'that product is not this venue''s' using errcode = '23514';
  end if;
  new.unit := (select coalesce(p.stock_unit, p.total_unit, p.nett_unit) from public.products p where p.id = new.product_id);
  new.used_on := coalesce(new.used_on, public.venue_today(new.org_id));
  if new.used_on > public.venue_today(new.org_id) then
    raise exception 'room use cannot be logged for a day that has not happened' using errcode = '23514';
  end if;
  new.recorded_by_email := coalesce(nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''), new.recorded_by_email);
  new.recorded_at := now();
  new.stock_movement_id := null; new.posted_at := null; new.posted_by_email := null;

  if new.corrects_id is not null then
    select * into c from public.room_consumption where id = new.corrects_id;
    if c.id is null or c.org_id <> new.org_id or c.product_id <> new.product_id or c.room_id <> new.room_id
       or c.category <> new.category then
      raise exception 'a correction names a line for the same room, product and kind' using errcode = '23514';
    end if;
    if new.quantity > 0 then
      raise exception 'a correction takes away; log more as a new line' using errcode = '23514';
    end if;
    if c.quantity + coalesce((select sum(x.quantity) from public.room_consumption x where x.corrects_id = c.id), 0)
       + new.quantity < 0 then
      raise exception 'that would take away more than was logged' using errcode = '23514';
    end if;
    new.used_on := c.used_on;
  end if;
  return new;
end $$;
drop trigger if exists room_consumption_z_stamp on public.room_consumption;
-- z_ so org_id is filled first.
create trigger room_consumption_z_stamp before insert or update or delete on public.room_consumption
  for each row execute function public.room_consumption_stamp();

-- A finished clean uses the room type's standard amenities.
create or replace function public.room_clean_uses_amenities() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'DONE' and old.status is distinct from 'DONE' and new.room_id is not null
     and not exists (select 1 from public.room_consumption x where x.task_id = new.id and x.category = 'AMENITY') then
    insert into public.room_consumption (org_id, room_id, task_id, product_id, category, quantity, used_on, note)
    select new.org_id, new.room_id, new.id, c.product_id, 'AMENITY', c.quantity_per_room, new.task_date,
           'Standard for a ' || lower(replace(new.kind::text, '_', ' '))
      from public.housekeeping_consumables c
      join public.rooms r on r.id = new.room_id and r.room_type_id = c.room_type_id
     where c.org_id = new.org_id and c.kind = new.kind and c.active;
  end if;
  return new;
end $$;
drop trigger if exists housekeeping_tasks_uses_amenities on public.housekeeping_tasks;
create trigger housekeeping_tasks_uses_amenities after update of status on public.housekeeping_tasks
  for each row execute function public.room_clean_uses_amenities();

/*
 * Post unposted room use up to and including p_through to the stock ledger.
 * One movement per line, so each line says which movement it became.
 */
create or replace function public.post_room_consumption(p_org uuid, p_through date default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  through date := coalesce(p_through, public.venue_today(p_org));
  r record;
  mv uuid;
  n integer := 0;
begin
  if not public.can_write_section('INVENTORY', p_org) then
    raise exception 'posting room use to stock needs Inventory write access' using errcode = '42501';
  end if;
  perform set_config('hcos.posting_room_use', 'on', true);
  for r in select x.*, rm.room_number from public.room_consumption x join public.rooms rm on rm.id = x.room_id
            where x.org_id = p_org and x.stock_movement_id is null and x.category <> 'LINEN'
              and x.used_on <= through
            order by x.recorded_at
            for update of x
  loop
    insert into public.stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, reason, note,
                                        actor_id, actor_email, occurred_at)
    values (p_org, r.product_id, 'USAGE', -r.quantity, r.unit,
            (select c.gross_price_per_unit from public.product_costs c where c.product_id = r.product_id and c.org_id = p_org),
            'rooms', 'Room ' || r.room_number || ', ' || lower(r.category),
            auth.uid(), auth.jwt() ->> 'email',
            (r.used_on + time '12:00') at time zone public.org_timezone(p_org))
    returning id into mv;
    update public.room_consumption
       set stock_movement_id = mv, posted_at = now(), posted_by_email = auth.jwt() ->> 'email'
     where id = r.id;
    n := n + 1;
  end loop;
  perform set_config('hcos.posting_room_use', 'off', true);
  return n;
end $$;
revoke all on function public.post_room_consumption(uuid, date) from public, anon;
grant execute on function public.post_room_consumption(uuid, date) to authenticated;

-- room_consumption refers to a product, so it is part of the product's
-- history: a product with room use is archived, not deleted (test 115).
-- The list is a function body, restated from 0235 with one entry added.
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
    'housekeeping_consumables', 'product_pour',
    'stock_transfers', 'room_consumption'
  ];
$$;

select public.agent_guard_all();
