-- ---------------------------------------------------------------------------
-- MNU-001: a menu has sections, and a place can change a dish's price
-- ---------------------------------------------------------------------------
-- Menus (0093) already had dates and one outlet, and items carried a free-text
-- category. Two things were missing.
--
-- Sections. "Starters, Mains, Desserts" in an order the guest reads, rather
-- than whatever alphabetical order the categories fall in. menu_sections are
-- rows on a menu, ordered, and an item points at one. The free-text category
-- stays: it is what sales imports and reports already group by.
--
-- Place overrides. One menu run in two outlets, with the terrace charging
-- more and the airport kiosk not selling the oysters. menu_item_overrides
-- holds, per item and business unit, a price, an availability, or both. Where
-- there is no row the menu's own answer stands, and menu_item_place_pricing
-- says which answered, so a margin is never read off the wrong price.
--
-- Data model decided on yves's behalf; awaiting sign-off (DECISIONS.md).
-- ---------------------------------------------------------------------------

create table if not exists menu_sections (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  menu_id uuid not null references menus(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint menu_sections_named check (btrim(name) <> ''),
  constraint menu_sections_one_name unique (menu_id, name)
);
create index if not exists menu_sections_menu on menu_sections (menu_id, sort_order);

alter table menu_items add column if not exists section_id uuid references menu_sections(id) on delete set null;

create table if not exists menu_item_overrides (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references organizations(id) on delete cascade,
  menu_item_id uuid not null references menu_items(id) on delete cascade,
  business_unit_id uuid not null references business_units(id) on delete cascade,
  price numeric(18,5),
  is_available boolean,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint menu_item_overrides_one unique (menu_item_id, business_unit_id),
  -- A row that changes nothing reads as "this place is different" and is not.
  constraint menu_item_overrides_say_something check (price is not null or is_available is not null),
  constraint menu_item_overrides_price check (price is null or price >= 0)
);

/*
 * Org from the parent, never from the caller, and the parents must agree:
 * an item may only sit in a section of its own menu, and an override may only
 * name one of this venue's own outlets. Named to sort after *_set_org.
 */
create or replace function public.menu_builder_parents()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parent_org uuid;
begin
  if tg_table_name = 'menu_sections' then
    select m.org_id into parent_org from public.menus m where m.id = new.menu_id;
    if parent_org is null then raise exception 'the menu this section belongs to does not exist'; end if;
    new.org_id := parent_org;
  elsif tg_table_name = 'menu_item_overrides' then
    select i.org_id into parent_org from public.menu_items i where i.id = new.menu_item_id;
    if parent_org is null then raise exception 'the menu item this override belongs to does not exist'; end if;
    new.org_id := parent_org;
    if not public.business_unit_in_org(new.business_unit_id, parent_org) then
      raise exception 'that outlet belongs to another organisation';
    end if;
    new.updated_at := now();
  elsif tg_table_name = 'menu_items' then
    if new.section_id is not null and not exists (
      select 1 from public.menu_sections s where s.id = new.section_id and s.menu_id = new.menu_id
    ) then
      raise exception 'that section is on a different menu';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists menu_sections_tenant on menu_sections;
create trigger menu_sections_tenant before insert or update on menu_sections
  for each row execute function public.menu_builder_parents();
drop trigger if exists menu_item_overrides_tenant on menu_item_overrides;
create trigger menu_item_overrides_tenant before insert or update on menu_item_overrides
  for each row execute function public.menu_builder_parents();
drop trigger if exists menu_items_section_on_menu on menu_items;
create trigger menu_items_section_on_menu before insert or update of section_id, menu_id on menu_items
  for each row execute function public.menu_builder_parents();

alter table menu_sections enable row level security;
alter table menu_item_overrides enable row level security;

drop policy if exists menu_sections_read on menu_sections;
create policy menu_sections_read on menu_sections for select to authenticated
  using (public.can_read_section('MENU', org_id));
-- Not "for all": a for-all policy's USING also answers SELECT, and would
-- let anybody who can write anywhere read this (test 25).
drop policy if exists menu_sections_write on menu_sections;
create policy menu_sections_write on menu_sections for insert to authenticated
  with check (public.auth_can_write(org_id));
drop policy if exists menu_sections_update on menu_sections;
create policy menu_sections_update on menu_sections for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
drop policy if exists menu_sections_delete on menu_sections;
create policy menu_sections_delete on menu_sections for delete to authenticated
  using (public.auth_can_write(org_id));

drop policy if exists menu_item_overrides_read on menu_item_overrides;
create policy menu_item_overrides_read on menu_item_overrides for select to authenticated
  using (public.can_read_section('MENU', org_id));
-- Not "for all": a for-all policy's USING also answers SELECT, and would
-- let anybody who can write anywhere read this (test 25).
drop policy if exists menu_item_overrides_write on menu_item_overrides;
create policy menu_item_overrides_write on menu_item_overrides for insert to authenticated
  with check (public.auth_can_write(org_id));
drop policy if exists menu_item_overrides_update on menu_item_overrides;
create policy menu_item_overrides_update on menu_item_overrides for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
drop policy if exists menu_item_overrides_delete on menu_item_overrides;
create policy menu_item_overrides_delete on menu_item_overrides for delete to authenticated
  using (public.auth_can_write(org_id));

grant select, insert, update, delete on menu_sections, menu_item_overrides to authenticated;

drop trigger if exists menu_sections_section_guard on menu_sections;
create trigger menu_sections_section_guard before insert or update or delete on menu_sections
  for each row execute function public.require_section_write('MENU');
drop trigger if exists menu_item_overrides_section_guard on menu_item_overrides;
create trigger menu_item_overrides_section_guard before insert or update or delete on menu_item_overrides
  for each row execute function public.require_section_write('MENU');

insert into public.section_read_rules (table_name, section_code) values
  ('menu_sections', 'MENU'), ('menu_item_overrides', 'MENU')
on conflict (table_name) do update set section_code = excluded.section_code, shared_because = null;

/*
 * Each override, with the price and margin it actually produces there. The
 * recipe cost is the menu's own (menu_item_pricing), because a dish costs the
 * same to make wherever it is sold; only what it fetches changes.
 */
create or replace view public.menu_item_place_pricing
with (security_invoker = true) as
select o.org_id, o.id as override_id, p.menu_id, p.menu_item_id, p.item_name,
       o.business_unit_id, bu.name as place_name,
       coalesce(o.price, p.price) as price,
       case when o.price is not null then 'place' else p.priced_by end as priced_by,
       coalesce(o.is_available, p.is_available) as is_available,
       p.recipe_cost,
       coalesce(o.price, p.price) - p.recipe_cost as contribution,
       case when coalesce(o.price, p.price) > 0 and p.recipe_cost is not null
            then round(p.recipe_cost / coalesce(o.price, p.price) * 100, 1) end as food_cost_percent
  from public.menu_item_overrides o
  join public.menu_item_pricing p on p.menu_item_id = o.menu_item_id
  join public.business_units bu on bu.id = o.business_unit_id;
grant select on public.menu_item_place_pricing to authenticated;
