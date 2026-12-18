-- ---------------------------------------------------------------------------
-- INS-003: theoretical consumption includes what the modifiers added
-- ---------------------------------------------------------------------------
-- 0092 posts what a period's sales should have used, from the recipes. 0093
-- gave a menu item modifiers ("add avocado", "extra sauce") that name a
-- product or a preparation and a quantity, and said a modifier that moved only
-- the price would understate consumption. Nothing recorded which modifiers
-- were sold, so nothing could move the avocado.
--
-- sales_line_modifiers says how many times a modifier went with a sales
-- line. sales_usage_theoretical gains those rows, expanded through
-- preparations the same way 0092 expands a dish, and post_sales_consumption
-- picks them up unchanged, because it reads the view. A "no onion" modifier
-- with no product moves nothing, which is right: the recipe still says onion,
-- and the stocktake will show the difference.
-- ---------------------------------------------------------------------------

create table if not exists public.sales_line_modifiers (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  sales_line_id uuid not null references public.sales_lines(id) on delete cascade,
  modifier_id uuid not null references public.menu_item_modifiers(id) on delete restrict,
  -- How many times it was applied across the line's units: four burgers, three with avocado.
  times_applied numeric(18,3) not null check (times_applied > 0),
  created_at timestamptz not null default now(),
  constraint sales_line_modifiers_once unique (sales_line_id, modifier_id)
);
create index if not exists idx_sales_line_modifiers_line on public.sales_line_modifiers(sales_line_id);

drop trigger if exists sales_line_modifiers_set_org on public.sales_line_modifiers;
create trigger sales_line_modifiers_set_org before insert on public.sales_line_modifiers
  for each row execute function public.set_org_id();

create or replace function public.sales_line_modifiers_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  line_org uuid;
  line_units numeric;
  mod_org uuid;
begin
  select l.org_id, l.units_sold into line_org, line_units from public.sales_lines l where l.id = new.sales_line_id;
  select m.org_id into mod_org from public.menu_item_modifiers m where m.id = new.modifier_id;
  if line_org is distinct from new.org_id or mod_org is distinct from new.org_id then
    raise exception 'that sales line or modifier belongs to another organisation';
  end if;
  -- A modifier cannot go on more dishes than were sold.
  if new.times_applied > line_units then
    raise exception 'a modifier applied % times on a line of % sold', trim_scale(new.times_applied), trim_scale(line_units)
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Once a period's consumption is posted, what was sold in it is settled:
-- adding, changing or removing a modifier would leave the ledger saying one
-- thing and the sales another.
create or replace function public.sales_line_modifiers_settled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  line uuid := case when tg_op = 'DELETE' then old.sales_line_id else new.sales_line_id end;
begin
  if exists (select 1 from public.sales_lines l join public.sales_periods p on p.id = l.period_id
              where l.id = line and p.consumption_posted_at is not null) then
    raise exception 'this period''s consumption is already posted'
      using hint = 'Correct it with a new movement.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists sales_line_modifiers_settled on public.sales_line_modifiers;
create trigger sales_line_modifiers_settled before insert or update or delete on public.sales_line_modifiers
  for each row execute function public.sales_line_modifiers_settled();

drop trigger if exists sales_line_modifiers_tenant on public.sales_line_modifiers;
create trigger sales_line_modifiers_tenant before insert or update on public.sales_line_modifiers
  for each row execute function public.sales_line_modifiers_check();

drop trigger if exists sales_line_modifiers_section_guard on public.sales_line_modifiers;
create trigger sales_line_modifiers_section_guard
  before insert or update or delete on public.sales_line_modifiers
  for each row execute function public.require_section_write('MENU');

alter table public.sales_line_modifiers enable row level security;
drop policy if exists sales_line_modifiers_read on public.sales_line_modifiers;
create policy sales_line_modifiers_read on public.sales_line_modifiers for select to authenticated
  using (public.can_read_section('MENU', org_id));
drop policy if exists sales_line_modifiers_write on public.sales_line_modifiers;
create policy sales_line_modifiers_write on public.sales_line_modifiers for insert to authenticated
  with check (public.auth_can_write(org_id));
drop policy if exists sales_line_modifiers_update on public.sales_line_modifiers;
create policy sales_line_modifiers_update on public.sales_line_modifiers for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
drop policy if exists sales_line_modifiers_delete on public.sales_line_modifiers;
create policy sales_line_modifiers_delete on public.sales_line_modifiers for delete to authenticated
  using (public.auth_can_write(org_id));
revoke all on public.sales_line_modifiers from anon;
grant select, insert, update, delete on public.sales_line_modifiers to authenticated;

insert into public.section_read_rules (table_name, section_code) values ('sales_line_modifiers', 'MENU')
on conflict (table_name) do update set section_code = excluded.section_code, shared_because = null;

/*
 * What one use of a modifier takes from the store, through preparations.
 * The same expansion as recipe_product_requirements (0092/0111): a
 * preparation's lines scaled by how much of its batch the modifier takes.
 */
create or replace view public.modifier_product_requirements
with (security_invoker = true) as
with recursive expand as (
  select m.org_id, m.id as modifier_id, m.product_id, m.sub_recipe_id,
         m.quantity::numeric as qty, m.quantity_unit as unit, 1 as depth
    from public.menu_item_modifiers m
   where m.product_id is not null or m.sub_recipe_id is not null
  union all
  select e.org_id, e.modifier_id, sl.product_id, sl.child_sub_recipe_id,
         coalesce(sl.gross_qty, 0) * (e.qty / nullif(s.batch_yield_qty, 0)),
         sl.gross_unit, e.depth + 1
    from expand e
    join public.sub_recipes s on s.id = e.sub_recipe_id
    join public.sub_recipe_lines sl on sl.sub_recipe_id = e.sub_recipe_id
   where e.sub_recipe_id is not null and e.depth < 10
     and s.batch_yield_qty is not null and s.batch_yield_qty <> 0
)
select org_id, modifier_id, product_id, unit, sum(qty)::numeric(18,5) as qty_per_use
  from expand
 where product_id is not null and qty is not null and qty <> 0
 group by org_id, modifier_id, product_id, unit;
grant select on public.modifier_product_requirements to authenticated;

/*
 * Restated from 0092 with the modifier rows added and a `source` column at
 * the end (create or replace may only add columns there). The recipe half is
 * 0092's text unchanged.
 */
create or replace view public.sales_usage_theoretical
with (security_invoker = true) as
select sl.org_id, sl.period_id, sl.id as sales_line_id, sl.business_date,
       sl.recipe_id, r.name as recipe_name, sl.units_sold,
       req.product_id, p.name as product_name, req.unit,
       (req.qty_per_portion * sl.units_sold)::numeric(18,5) as qty,
       'RECIPE'::text as source
  from public.sales_lines sl
  left join public.recipes r on r.id = sl.recipe_id
  left join public.recipe_product_requirements req on req.recipe_id = sl.recipe_id
  left join public.products p on p.id = req.product_id
union all
select sl.org_id, sl.period_id, sl.id, sl.business_date,
       sl.recipe_id, r.name, sl.units_sold,
       mr.product_id, p.name, mr.unit,
       (mr.qty_per_use * slm.times_applied)::numeric(18,5),
       'MODIFIER'::text
  from public.sales_line_modifiers slm
  join public.sales_lines sl on sl.id = slm.sales_line_id
  left join public.recipes r on r.id = sl.recipe_id
  join public.modifier_product_requirements mr on mr.modifier_id = slm.modifier_id
  left join public.products p on p.id = mr.product_id;
