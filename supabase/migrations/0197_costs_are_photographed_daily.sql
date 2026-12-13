-- ---------------------------------------------------------------------------
-- CST-007: a daily snapshot of every cost, never changed, and any two
-- compared
-- ---------------------------------------------------------------------------
-- product_costs, sub_recipe_costs and recipe_costs hold today's figures and
-- nothing else. "What did the lamb shank cost us in March, and what moved
-- it?" had no answer once a price had changed, and a month-end food cost
-- could not be re-stated against the costs that were live at the time.
--
--   cost_snapshots       one per venue per venue-day.
--   cost_snapshot_lines  every product's net price per unit, every
--                        preparation's batch cost and every dish's cost of
--                        goods, menu price and food cost %, copied as they
--                        stood. Names are copied too: a dish renamed later
--                        is still findable under what it was called then.
--   take_cost_snapshot(org)  idempotent per venue-day; the hourly job takes
--                        each venue's once its own day has begun, and a
--                        costs editor may take today's early. A second call
--                        the same day returns the first snapshot unchanged:
--                        "daily" means one, not the latest.
--   compare_cost_snapshots(a, b)  every item in either, with both figures
--                        and the change; an item in only one says so with a
--                        null rather than a zero.
-- Immutable: no update or delete grant, and a trigger refuses an update from
-- anybody, the owner of the database included. A snapshot that can be
-- corrected is a figure, not a record.
-- ---------------------------------------------------------------------------

create table public.cost_snapshots (
  id        uuid primary key default gen_random_uuid(),
  org_id    uuid not null references public.organizations(id) on delete cascade,
  taken_on  date not null,
  taken_at  timestamptz not null default clock_timestamp(),
  taken_by  text not null default 'schedule',
  unique (org_id, taken_on)
);

create table public.cost_snapshot_lines (
  snapshot_id        uuid not null references public.cost_snapshots(id) on delete cascade,
  org_id             uuid not null references public.organizations(id) on delete cascade,
  item_type          text not null check (item_type in ('product', 'preparation', 'dish')),
  item_id            uuid not null,
  name               text not null,
  cost               numeric(18,5),
  menu_price         numeric(18,5),
  food_cost_percent  numeric(9,4),
  primary key (snapshot_id, item_type, item_id)
);

create or replace function public.a_snapshot_is_not_corrected()
returns trigger language plpgsql as $$
begin
  raise exception 'a cost snapshot is a record and is not changed'
    using hint = 'Take a new snapshot; the old one stays as it was.';
end $$;
create trigger cost_snapshots_immutable before update on public.cost_snapshots
  for each row execute function public.a_snapshot_is_not_corrected();
create trigger cost_snapshot_lines_immutable before update on public.cost_snapshot_lines
  for each row execute function public.a_snapshot_is_not_corrected();

alter table public.cost_snapshots enable row level security;
alter table public.cost_snapshot_lines enable row level security;
create policy cost_snapshots_read on public.cost_snapshots for select
  using (can_read_section('COSTS', org_id));
create policy cost_snapshot_lines_read on public.cost_snapshot_lines for select
  using (can_read_section('COSTS', org_id));
revoke all on public.cost_snapshots, public.cost_snapshot_lines from anon, authenticated;
grant select on public.cost_snapshots, public.cost_snapshot_lines to authenticated;

create or replace function public.take_cost_snapshot(p_org uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  day date;
  snap uuid;
begin
  if auth.uid() is not null and not public.can_write_section('COSTS', p_org) then
    raise exception 'taking a cost snapshot needs edit access to costs';
  end if;
  select (now() at time zone coalesce(o.timezone, 'UTC'))::date into day
    from public.organizations o where o.id = p_org;
  if day is null then
    raise exception 'no such venue';
  end if;

  insert into public.cost_snapshots (org_id, taken_on, taken_by)
  values (p_org, day, coalesce(auth.jwt() ->> 'email', 'schedule'))
  on conflict (org_id, taken_on) do nothing
  returning id into snap;
  if snap is null then
    -- Already taken today: the first one stands.
    select id into snap from public.cost_snapshots where org_id = p_org and taken_on = day;
    return snap;
  end if;

  insert into public.cost_snapshot_lines (snapshot_id, org_id, item_type, item_id, name, cost)
  select snap, p_org, 'product', p.id, p.name, c.nett_price_per_unit
    from public.products p join public.product_costs c on c.product_id = p.id
   where p.org_id = p_org;
  insert into public.cost_snapshot_lines (snapshot_id, org_id, item_type, item_id, name, cost)
  select snap, p_org, 'preparation', s.id, s.name, c.total_cost
    from public.sub_recipes s join public.sub_recipe_costs c on c.sub_recipe_id = s.id
   where s.org_id = p_org;
  insert into public.cost_snapshot_lines (snapshot_id, org_id, item_type, item_id, name, cost, menu_price, food_cost_percent)
  select snap, p_org, 'dish', r.id, r.name, c.total_cog, r.menu_price, c.food_cost_percent
    from public.recipes r join public.recipe_costs c on c.recipe_id = r.id
   where r.org_id = p_org;
  return snap;
end $$;
revoke all on function public.take_cost_snapshot(uuid) from public, anon;
grant execute on function public.take_cost_snapshot(uuid) to authenticated;

create or replace function public.take_all_cost_snapshots()
returns integer language plpgsql security definer set search_path to '' as $$
declare o record; n integer := 0;
begin
  for o in select id from public.organizations loop
    if not exists (select 1 from public.cost_snapshots s
                    where s.org_id = o.id
                      and s.taken_on = (now() at time zone coalesce((select timezone from public.organizations where id = o.id), 'UTC'))::date) then
      perform public.take_cost_snapshot(o.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.take_all_cost_snapshots() from public, anon, authenticated;

-- Invoker: row security decides which snapshots the caller may compare.
create or replace function public.compare_cost_snapshots(p_from uuid, p_to uuid)
returns table (item_type text, item_id uuid, name text,
               cost_from numeric, cost_to numeric, change numeric, change_percent numeric,
               food_cost_from numeric, food_cost_to numeric,
               in_from boolean, in_to boolean)
language sql stable security invoker set search_path to '' as $$
  select coalesce(b.item_type, a.item_type), coalesce(b.item_id, a.item_id), coalesce(b.name, a.name),
         a.cost, b.cost, b.cost - a.cost,
         case when a.cost is null or a.cost = 0 or b.cost is null then null
              else round((b.cost - a.cost) / a.cost * 100, 2) end,
         a.food_cost_percent, b.food_cost_percent,
         -- Present or not, apart from the figure: a product priced at
         -- nothing and a product that was not there are different things.
         a.item_id is not null, b.item_id is not null
    from (select * from public.cost_snapshot_lines where snapshot_id = p_from) a
    full join (select * from public.cost_snapshot_lines where snapshot_id = p_to) b
      on a.item_type = b.item_type and a.item_id = b.item_id
   order by 1, abs(coalesce(b.cost - a.cost, 0)) desc, 3
$$;
grant execute on function public.compare_cost_snapshots(uuid, uuid) to authenticated;

do $$
begin
  perform cron.unschedule('take-cost-snapshots');
exception when others then
  null;
end $$;
select cron.schedule('take-cost-snapshots', '3 * * * *', $job$ select public.take_all_cost_snapshots() $job$);
