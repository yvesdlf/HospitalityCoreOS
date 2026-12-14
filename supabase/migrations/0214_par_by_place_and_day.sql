-- ---------------------------------------------------------------------------
-- INV-004: a par level can differ by place and by day of the week
-- ---------------------------------------------------------------------------
-- A product had one par for the whole venue, every day. A kitchen does not
-- work like that: the bar store holds less lime than the main store, and a
-- Saturday needs twice the fish of a Tuesday.
--
-- product_par_levels holds the exceptions. The product's own par_level stays
-- the default, so a venue that never sets an exception sees nothing change.
-- The most specific row wins:
--     this place, this weekday
--   > this place, any day
--   > any place, this weekday
--   > the product's own par.
-- Weekdays are ISO (Monday 1 .. Sunday 7), the same as `extract(isodow ...)`.
-- par_for() answers the question in one place, so the screen and anything
-- built later read the same rule.
-- ---------------------------------------------------------------------------

create table if not exists public.product_par_levels (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  location_id uuid references public.locations(id) on delete cascade,
  weekday smallint check (weekday between 1 and 7),
  par_level numeric(18,5) not null check (par_level > 0),
  reorder_point numeric(18,5) check (reorder_point >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A reorder point above the par would order the moment stock is full.
  constraint product_par_levels_point_below_par check (reorder_point is null or reorder_point <= par_level),
  -- "Any place, any day" is the product's own par, which already has a home.
  constraint product_par_levels_is_an_exception check (location_id is not null or weekday is not null)
);

-- One rule per product, place and day; "any place" and "any day" count as one each.
create unique index if not exists product_par_levels_one_rule
  on public.product_par_levels (product_id,
    coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(weekday, 0));
create index if not exists idx_product_par_levels_org on public.product_par_levels(org_id, product_id);

drop trigger if exists product_par_levels_set_org on public.product_par_levels;
create trigger product_par_levels_set_org before insert on public.product_par_levels
  for each row execute function public.set_org_id();

drop trigger if exists product_par_levels_touch on public.product_par_levels;
create trigger product_par_levels_touch before update on public.product_par_levels
  for each row execute function public.set_updated_at();

-- The product and the place must be this venue's own. RLS on the referenced
-- tables does not stop a foreign key naming another venue's row.
create or replace function public.product_par_levels_same_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.products p where p.id = new.product_id and p.org_id = new.org_id) then
    raise exception 'that product belongs to another organisation';
  end if;
  if new.location_id is not null
     and not exists (select 1 from public.locations l where l.id = new.location_id and l.org_id = new.org_id) then
    raise exception 'that location belongs to another organisation';
  end if;
  return new;
end;
$$;

-- Named to sort after _set_org, so org_id is known.
drop trigger if exists product_par_levels_tenant on public.product_par_levels;
create trigger product_par_levels_tenant before insert or update on public.product_par_levels
  for each row execute function public.product_par_levels_same_org();

drop trigger if exists product_par_levels_section_guard on public.product_par_levels;
create trigger product_par_levels_section_guard
  before insert or update or delete on public.product_par_levels
  for each row execute function public.require_section_write('INVENTORY');

alter table public.product_par_levels enable row level security;

drop policy if exists product_par_levels_read on public.product_par_levels;
create policy product_par_levels_read on public.product_par_levels for select to authenticated
  using (public.can_read_section('INVENTORY', org_id));
drop policy if exists product_par_levels_insert on public.product_par_levels;
create policy product_par_levels_insert on public.product_par_levels for insert to authenticated
  with check (public.auth_can_write(org_id));
drop policy if exists product_par_levels_update on public.product_par_levels;
create policy product_par_levels_update on public.product_par_levels for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
drop policy if exists product_par_levels_delete on public.product_par_levels;
create policy product_par_levels_delete on public.product_par_levels for delete to authenticated
  using (public.auth_can_write(org_id));

revoke all on public.product_par_levels from anon;
grant select, insert, update, delete on public.product_par_levels to authenticated;

/*
 * The par that applies to a product at a place on a day. Invoker's rights:
 * it reads only what the caller may read, so somebody without INVENTORY gets
 * the product's own par or nothing, never another venue's rule.
 */
create or replace function public.par_for(p_product uuid, p_location uuid, p_on date)
returns table (par_level numeric, reorder_point numeric, source text)
language sql
stable
security invoker
set search_path = ''
as $$
  with rules as (
    select r.par_level, r.reorder_point,
           case
             when r.location_id is not null and r.weekday is not null then 1
             when r.location_id is not null then 2
             when r.weekday is not null then 3
           end as rank,
           case
             when r.location_id is not null and r.weekday is not null then 'PLACE_AND_DAY'
             when r.location_id is not null then 'PLACE'
             else 'DAY'
           end as source
      from public.product_par_levels r
     where r.product_id = p_product
       and (r.location_id is null or r.location_id = p_location)
       and (r.weekday is null or r.weekday = extract(isodow from p_on)::int)
    union all
    select p.par_level, p.reorder_point, 4, 'PRODUCT'
      from public.products p
     where p.id = p_product and p.par_level is not null
  )
  select par_level, reorder_point, source from rules order by rank limit 1;
$$;
grant execute on function public.par_for(uuid, uuid, date) to authenticated;

insert into public.section_read_rules (table_name, section_code) values ('product_par_levels', 'INVENTORY')
on conflict (table_name) do update set section_code = excluded.section_code, shared_because = null;
