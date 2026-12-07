-- ---------------------------------------------------------------------------
-- IAM-003, part 2 · What things cost moves out of the rows everybody reads
-- ---------------------------------------------------------------------------
-- RLS cannot hide a column (SRS 4.15, IAM spec). So every cost and price that
-- sat on a catalogue row moves to a table of its own, keyed one-to-one on that
-- row and readable only with the Costs section of 0165:
--
--   products           buying_price_per_pack, buying_price_per_unit,
--                      gross_price_per_unit, nett_price_per_unit  -> product_costs
--   product_suppliers  pack_price, price_per_unit, price_updated_on -> product_supplier_costs
--   recipes            total_cost, total_cost_with_margin, gross_contribution_margin,
--                      food_cost_percent, waste_amount, inflation_amount,
--                      total_cog, gross_profit, gross_profit_percent -> recipe_costs
--   sub_recipes        total_cost, cost_per_unit                  -> sub_recipe_costs
--   recipe_lines       cost_per_unit, line_cost                   -> recipe_line_costs
--   sub_recipe_lines   cost_per_unit, line_cost                   -> sub_recipe_line_costs
--
-- What stays: a dish's selling price, and the waste, inflation and tax
-- percentages. A selling price is printed on the menu; the percentages are the
-- chef's parameters, not money.
--
-- The line tables are keyed on (parent, line_number), not on the line's id,
-- with a foreign key to that pair that cascades. A save deletes a recipe's
-- lines and inserts them again (apply_cascade, and the editor), and the line
-- costs go with them: they are rewritten by the same save (write_line_costs).
-- A save by somebody who may not write them leaves the lines uncosted and the
-- dish marked stale, which is the honest state — a figure kept from before
-- would describe lines that are no longer there.
--
-- ── Who writes a cost ──────────────────────────────────────────────────────
-- Costs are computed in the browser (engine/cost-engine.ts) and sent with the
-- save. A cook with Recipes and without Costs sees no prices, so the engine
-- has nothing to compute from and would send zeros. Letting that through
-- overwrites a real cost with a false one; refusing it would stop the cook
-- correcting a method or a quantity.
--
-- So `write_costs` and `write_line_costs` take the figures only from somebody
-- who holds Costs WRITE. From anybody else they are dropped and the parent is
-- marked `needs_recost`, which the next costed save clears. The figures that
-- stand are the last ones somebody entitled to them wrote, and the screen can
-- say they are stale rather than pretend they are current.
--
-- ── What is not in this migration (named gaps, PROGRESS.md) ────────────────
-- Purchasing documents, invoices, receipts, stock movement unit costs and the
-- reports built on them carry money too. They are already behind Purchasing,
-- Inventory and Revenue rather than the shared catalogue, so a cook does not
-- read them today; moving them under Costs is a separate decision.
-- ---------------------------------------------------------------------------

-- ── 1 · The tables ─────────────────────────────────────────────────────────

create table public.product_costs (
  product_id            uuid primary key references public.products(id) on delete cascade,
  org_id                uuid not null references public.organizations(id) on delete cascade,
  buying_price_per_pack numeric(18,5),
  buying_price_per_unit numeric(18,5),
  gross_price_per_unit  numeric(18,5),
  nett_price_per_unit   numeric(18,5),
  updated_at            timestamptz not null default now()
);

create table public.product_supplier_costs (
  product_supplier_id uuid primary key references public.product_suppliers(id) on delete cascade,
  org_id              uuid not null references public.organizations(id) on delete cascade,
  pack_price          numeric(18,5),
  price_per_unit      numeric(18,5),
  price_updated_on    date,
  updated_at          timestamptz not null default now()
);

create table public.recipe_costs (
  recipe_id                 uuid primary key references public.recipes(id) on delete cascade,
  org_id                    uuid not null references public.organizations(id) on delete cascade,
  total_cost                numeric(18,5) default 0,
  total_cost_with_margin    numeric(18,5) default 0,
  gross_contribution_margin numeric(18,5) default 0,
  food_cost_percent         numeric(6,3)  default 0,
  waste_amount              numeric(18,5) default 0,
  inflation_amount          numeric(18,5) default 0,
  total_cog                 numeric(18,5) default 0,
  gross_profit              numeric(18,5) default 0,
  gross_profit_percent      numeric(6,3)  default 0,
  needs_recost              boolean not null default false,
  updated_at                timestamptz not null default now()
);

create table public.sub_recipe_costs (
  sub_recipe_id uuid primary key references public.sub_recipes(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  total_cost    numeric(18,5) default 0,
  cost_per_unit numeric(18,5) default 0,
  needs_recost  boolean not null default false,
  updated_at    timestamptz not null default now()
);

create table public.recipe_line_costs (
  recipe_id     uuid not null references public.recipes(id) on delete cascade,
  line_number   integer not null,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  cost_per_unit numeric(18,5),
  line_cost     numeric(18,5),
  primary key (recipe_id, line_number),
  /*
   * To the line by its place in the dish, so the cost goes when the line
   * does and PostgREST can embed it. A save that cannot write costs (§6)
   * therefore leaves its new lines uncosted rather than wearing the old
   * lines' figures, and the dish is marked stale.
   */
  foreign key (recipe_id, line_number)
    references public.recipe_lines (recipe_id, line_number)
    on delete cascade on update cascade
);

create table public.sub_recipe_line_costs (
  sub_recipe_id uuid not null references public.sub_recipes(id) on delete cascade,
  line_number   integer not null,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  cost_per_unit numeric(18,5),
  line_cost     numeric(18,5),
  primary key (sub_recipe_id, line_number),
  /*
   * To the line by its place in the dish, so the cost goes when the line
   * does and PostgREST can embed it. A save that cannot write costs (§6)
   * therefore leaves its new lines uncosted rather than wearing the old
   * lines' figures, and the dish is marked stale.
   */
  foreign key (sub_recipe_id, line_number)
    references public.sub_recipe_lines (sub_recipe_id, line_number)
    on delete cascade on update cascade
);

-- ── 2 · The figures move ───────────────────────────────────────────────────

insert into public.product_costs
  (product_id, org_id, buying_price_per_pack, buying_price_per_unit,
   gross_price_per_unit, nett_price_per_unit)
select id, org_id, buying_price_per_pack, buying_price_per_unit,
       gross_price_per_unit, nett_price_per_unit
  from public.products where org_id is not null;

insert into public.product_supplier_costs
  (product_supplier_id, org_id, pack_price, price_per_unit, price_updated_on)
select id, org_id, pack_price, price_per_unit, price_updated_on
  from public.product_suppliers;

insert into public.recipe_costs
  (recipe_id, org_id, total_cost, total_cost_with_margin, gross_contribution_margin,
   food_cost_percent, waste_amount, inflation_amount, total_cog, gross_profit,
   gross_profit_percent)
select id, org_id, total_cost, total_cost_with_margin, gross_contribution_margin,
       food_cost_percent, waste_amount, inflation_amount, total_cog, gross_profit,
       gross_profit_percent
  from public.recipes where org_id is not null;

insert into public.sub_recipe_costs (sub_recipe_id, org_id, total_cost, cost_per_unit)
select id, org_id, total_cost, cost_per_unit
  from public.sub_recipes where org_id is not null;

insert into public.recipe_line_costs (recipe_id, line_number, org_id, cost_per_unit, line_cost)
select distinct on (recipe_id, line_number) recipe_id, line_number, org_id, cost_per_unit, line_cost
  from public.recipe_lines where org_id is not null
 order by recipe_id, line_number;

insert into public.sub_recipe_line_costs (sub_recipe_id, line_number, org_id, cost_per_unit, line_cost)
select distinct on (sub_recipe_id, line_number) sub_recipe_id, line_number, org_id, cost_per_unit, line_cost
  from public.sub_recipe_lines where org_id is not null
 order by sub_recipe_id, line_number;

-- ── 3 · The views that read them are rebuilt over the new tables ───────────

/*
 * All six are security_invoker, so a cost they join to is filtered by the
 * reader's own grant: a cook sees the row and a null where the figure was.
 *
 * Where the old view wrote `coalesce(price, 0)` — a stocktake difference
 * valued at nothing when the product has no price — the coalesce now applies
 * only to somebody who may read prices. For anybody else the value is null,
 * because "this shortfall is worth nothing" is a statement about money the
 * reader is not allowed to make.
 */
drop view if exists public.product_supplier_options;
drop view if exists public.food_cost_variance;
drop view if exists public.product_landed_cost;
drop view if exists public.stocktake_variance;
drop view if exists public.pour_cost;
drop view if exists public.menu_item_pricing;

alter table public.products
  drop column buying_price_per_pack,
  drop column buying_price_per_unit,
  drop column gross_price_per_unit,
  drop column nett_price_per_unit;

alter table public.product_suppliers
  drop column pack_price,
  drop column price_per_unit,
  drop column price_updated_on;

alter table public.recipes
  drop column total_cost,
  drop column total_cost_with_margin,
  drop column gross_contribution_margin,
  drop column food_cost_percent,
  drop column waste_amount,
  drop column inflation_amount,
  drop column total_cog,
  drop column gross_profit,
  drop column gross_profit_percent;

alter table public.sub_recipes
  drop column total_cost,
  drop column cost_per_unit;

alter table public.recipe_lines
  drop column cost_per_unit,
  drop column line_cost;

alter table public.sub_recipe_lines
  drop column cost_per_unit,
  drop column line_cost;

create view public.product_supplier_options with (security_invoker = true) as
 select ps.id,
    ps.org_id,
    ps.product_id,
    p.name as product_name,
    ps.supplier_id,
    s.name as supplier_name,
    ps.supplier_sku,
    ps.pack_qty,
    ps.pack_unit,
    pc.pack_price,
    pc.price_per_unit,
    pc.price_updated_on,
    ps.lead_time_days,
    ps.minimum_order_qty,
    ps.is_preferred,
    ps.active,
    ps.note,
    rank() over (partition by ps.product_id order by pc.price_per_unit) as price_rank,
    count(*) filter (where ps.active) over (partition by ps.product_id) as supplier_count
   from public.product_suppliers ps
     join public.products p on p.id = ps.product_id
     join public.suppliers s on s.id = ps.supplier_id
     left join public.product_supplier_costs pc on pc.product_supplier_id = ps.id
  where ps.org_id in (select public.auth_org_ids());

create view public.food_cost_variance with (security_invoker = true) as
 select p.org_id,
    p.id as product_id,
    p.name as product_name,
    p.category,
    coalesce(theo.qty, 0::numeric)::numeric(18,5) as theoretical_used,
    (coalesce(theo.qty, 0::numeric) * price.unit)::numeric(18,5) as theoretical_value,
    coalesce(cnt.adjustment, 0::numeric)::numeric(18,5) as count_adjustment,
    coalesce(cnt.counts, 0::bigint) as counts_behind_it,
    (coalesce(cnt.adjustment, 0::numeric) * price.unit)::numeric(18,5) as adjustment_value,
    cnt.last_counted_at,
    cnt.adjustment is null as never_counted,
    (exists (select 1
           from public.sales_lines sl
          where sl.org_id = p.org_id and sl.recipe_id is null and sl.pos_item_code is not null
            and not (exists (select 1
                   from public.menu_items mi
                  where mi.org_id = sl.org_id
                    and lower(btrim(mi.pos_item_code)) = lower(btrim(sl.pos_item_code)))))) as sales_partly_unmapped
   from public.products p
     left join public.product_costs pc on pc.product_id = p.id
     cross join lateral (select case when public.can_read_section('COSTS', p.org_id)
                                     then coalesce(pc.gross_price_per_unit, 0::numeric) end as unit) price
     left join (select m.product_id, - sum(m.quantity) as qty
           from public.stock_movements m
          where m.kind = 'USAGE'::public.stock_movement_kind and m.reason = 'sales'::text
          group by m.product_id) theo on theo.product_id = p.id
     left join (select m.product_id,
            sum(m.quantity) as adjustment,
            count(*) as counts,
            max(m.occurred_at) as last_counted_at
           from public.stock_movements m
          where m.kind = 'COUNT'::public.stock_movement_kind
          group by m.product_id) cnt on cnt.product_id = p.id
  where theo.qty is not null or cnt.adjustment is not null;

create view public.product_landed_cost with (security_invoker = true) as
 select distinct on (ll.org_id, ll.product_id) ll.org_id,
    ll.product_id,
    ll.product_name,
    ll.received_on as landed_on,
    ll.receipt_reference,
    ll.unit_price as supplier_price,
    ll.landed_unit_cost,
    ll.uplift_percent,
    pc.gross_price_per_unit as catalogue_price
   from public.receipt_line_landed_cost ll
     left join public.product_costs pc on pc.product_id = ll.product_id
  where ll.product_id is not null and ll.unit_price is not null
  order by ll.org_id, ll.product_id, ll.received_on desc, ll.receipt_reference desc;

create view public.stocktake_variance with (security_invoker = true) as
 select l.org_id,
    l.stocktake_id,
    s.reference,
    s.status,
    s.snapshot_at,
    l.id as stocktake_line_id,
    l.product_id,
    p.name as product_name,
    p.category,
    l.expected_qty,
    l.counted_qty,
    l.count_unit,
        case
            when l.counted_qty is null then null::numeric
            else l.counted_qty - l.expected_qty
        end as difference_qty,
    pc.gross_price_per_unit,
        case
            when l.counted_qty is null then null::numeric
            when not public.can_read_section('COSTS', l.org_id) then null::numeric
            else ((l.counted_qty - l.expected_qty) * coalesce(pc.gross_price_per_unit, 0::numeric))::numeric(18,5)
        end as difference_value,
    l.counted_qty is null as not_counted
   from public.stocktake_lines l
     join public.stocktakes s on s.id = l.stocktake_id
     join public.products p on p.id = l.product_id
     left join public.product_costs pc on pc.product_id = p.id;

create view public.pour_cost with (security_invoker = true) as
 select p.id as product_id,
    p.org_id,
    p.name as product_name,
    p.stock_unit,
    pp.measure_size,
    pp.expected_loss_percent,
    pc.nett_price_per_unit as cost_per_stock_unit,
    p.pack_qty * p.units_per_pack as container_size,
        case
            when pp.measure_size > 0::numeric and p.pack_qty is not null and p.units_per_pack is not null
              then floor(p.pack_qty * p.units_per_pack * (1::numeric - pp.expected_loss_percent / 100.0) / pp.measure_size)
            else null::numeric
        end as measures_per_container,
        case
            when pc.nett_price_per_unit is not null
              then round(pc.nett_price_per_unit * pp.measure_size / greatest(1::numeric - pp.expected_loss_percent / 100.0, 0.000001), 5)
            else null::numeric
        end as cost_per_measure
   from public.product_pour pp
     join public.products p on p.id = pp.product_id
     left join public.product_costs pc on pc.product_id = p.id;

create view public.menu_item_pricing with (security_invoker = true) as
 select mi.org_id,
    m.id as menu_id,
    m.name as menu_name,
    m.business_unit_id,
    m.active_from,
    m.active_to,
    mi.id as menu_item_id,
    mi.pos_item_code,
    mi.is_available,
    mi.recipe_id,
    coalesce(mi.display_name, r.name) as item_name,
    coalesce(mi.category, r.category) as category,
    coalesce(mi.selling_price, r.menu_price) as price,
        case
            when mi.selling_price is not null then 'menu item'::text
            when r.menu_price is not null then 'recipe fallback'::text
            else 'unpriced'::text
        end as priced_by,
    rc.total_cost as recipe_cost,
    (coalesce(mi.selling_price, r.menu_price) - rc.total_cost)::numeric(18,5) as contribution,
        case
            when coalesce(mi.selling_price, r.menu_price) > 0::numeric
              then round(rc.total_cost / coalesce(mi.selling_price, r.menu_price) * 100::numeric, 1)
            else null::numeric
        end as food_cost_percent
   from public.menu_items mi
     join public.menus m on m.id = mi.menu_id
     left join public.recipes r on r.id = mi.recipe_id
     left join public.recipe_costs rc on rc.recipe_id = mi.recipe_id;

grant select on public.product_supplier_options, public.food_cost_variance,
  public.product_landed_cost, public.stocktake_variance, public.pour_cost,
  public.menu_item_pricing to authenticated;

-- ── 4 · Who may read and write them ────────────────────────────────────────

/*
 * No `require_section_write` trigger on these, unlike the catalogue tables.
 * There the policies are venue-wide and the trigger narrows them to a
 * section; here the policies already name the section, so the trigger would
 * say the same thing twice — and it would refuse the one write a caller
 * without Costs is meant to cause: the stale mark `write_costs` leaves as a
 * definer. The first draft had it, and `104_costs_are_kept_apart.sql` failed
 * on exactly that.
 *
 * The org of a cost row is its parent's, set here and never trusted from the
 * caller: a cost row that names another venue would be readable there.
 */
create or replace function public.cost_row_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent_org uuid;
begin
  execute format('select org_id from public.%I where id = $1', tg_argv[0])
     into parent_org
    using (to_jsonb(new) ->> tg_argv[1])::uuid;
  if parent_org is null then
    raise exception 'a cost needs the % it belongs to', replace(tg_argv[0], '_', ' ');
  end if;
  new.org_id := parent_org;
  if tg_op = 'UPDATE' and to_jsonb(new) ? 'updated_at' then
    new := jsonb_populate_record(new, jsonb_build_object('updated_at', now()));
  end if;
  return new;
end;
$$;

do $$
declare
  t record;
begin
  for t in select * from (values
      ('product_costs',          'products',          'product_id'),
      ('product_supplier_costs', 'product_suppliers', 'product_supplier_id'),
      ('recipe_costs',           'recipes',           'recipe_id'),
      ('sub_recipe_costs',       'sub_recipes',       'sub_recipe_id'),
      ('recipe_line_costs',      'recipes',           'recipe_id'),
      ('sub_recipe_line_costs',  'sub_recipes',       'sub_recipe_id')
    ) as x(cost_table, parent, fk)
  loop
    execute format('alter table public.%I enable row level security', t.cost_table);
    execute format('revoke all on public.%I from anon', t.cost_table);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t.cost_table);
    execute format($p$create trigger %I before insert or update on public.%I
                      for each row execute function public.cost_row_org(%L, %L)$p$,
                   t.cost_table || '_org', t.cost_table, t.parent, t.fk);
    execute format($p$create index on public.%I (org_id)$p$, t.cost_table);

    -- A supplier's pack price is the supplier section's to keep: see below.
    continue when t.cost_table = 'product_supplier_costs';

    execute format($p$create policy costs_read on public.%I for select to authenticated
                      using (public.can_read_section('COSTS', org_id))$p$, t.cost_table);
    execute format($p$create policy costs_insert on public.%I for insert to authenticated
                      with check (public.can_write_section('COSTS', org_id))$p$, t.cost_table);
    execute format($p$create policy costs_update on public.%I for update to authenticated
                      using (public.can_write_section('COSTS', org_id))
                      with check (public.can_write_section('COSTS', org_id))$p$, t.cost_table);
    execute format($p$create policy costs_delete on public.%I for delete to authenticated
                      using (public.can_write_section('COSTS', org_id))$p$, t.cost_table);

    insert into public.section_read_rules (table_name, section_code)
    values (t.cost_table, 'COSTS')
    on conflict (table_name) do update set section_code = 'COSTS', shared_because = null;
  end loop;
end $$;

/*
 * The price a supplier charges for a pack is a supplier price, and supplier
 * prices are already a section of their own: `supplier_prices` is read and
 * written with Suppliers (0094), and the IAM spec lists `view_supplier_prices`
 * apart from `view_costs`. The link's current price is that ledger's newest
 * row copied across (§5), so guarding the copy more tightly than the ledger
 * would hide nothing and would stop a buyer recording a price at all — which
 * is what the first draft did, and what `102_who_may_do_what_by_role.sql`
 * caught: the buyer's prices cell went from W to R.
 *
 * So the copy is read with either section and written with either. Who holds
 * Suppliers by default is IAM-002's question, named as a gap in PROGRESS.md.
 */
create policy costs_read on public.product_supplier_costs for select to authenticated
  using (public.can_read_section('COSTS', org_id) or public.can_read_section('SUPPLIERS', org_id));
create policy costs_insert on public.product_supplier_costs for insert to authenticated
  with check (public.can_write_section('COSTS', org_id) or public.can_write_section('SUPPLIERS', org_id));
create policy costs_update on public.product_supplier_costs for update to authenticated
  using (public.can_write_section('COSTS', org_id) or public.can_write_section('SUPPLIERS', org_id))
  with check (public.can_write_section('COSTS', org_id) or public.can_write_section('SUPPLIERS', org_id));
create policy costs_delete on public.product_supplier_costs for delete to authenticated
  using (public.can_write_section('COSTS', org_id) or public.can_write_section('SUPPLIERS', org_id));
update public.section_read_rules set section_code = 'SUPPLIERS'
 where table_name = 'product_supplier_costs';

-- ── 5 · A product supplier's unit price follows its pack ───────────────────

/*
 * 0020 derived `price_per_unit` from `pack_price / pack_qty` on the link row.
 * The two halves now live in different tables, so the derivation runs on
 * both sides: when the price is written, and when the pack it divides by
 * changes.
 */
create or replace function public.derive_product_supplier_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.derive_product_supplier_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  qty numeric;
begin
  select ps.pack_qty into qty from public.product_suppliers ps where ps.id = new.product_supplier_id;
  if new.pack_price is not null and qty is not null and qty > 0 then
    new.price_per_unit := round(new.pack_price / qty, 5);
  else
    new.price_per_unit := null;
  end if;

  if tg_op = 'UPDATE' and new.pack_price is distinct from old.pack_price then
    new.price_updated_on := coalesce(
      case when new.price_updated_on is distinct from old.price_updated_on then new.price_updated_on end,
      current_date);
  elsif tg_op = 'INSERT' and new.pack_price is not null and new.price_updated_on is null then
    new.price_updated_on := current_date;
  end if;
  return new;
end;
$$;

create trigger product_supplier_costs_derive
  before insert or update on public.product_supplier_costs
  for each row execute function public.derive_product_supplier_cost();

create or replace function public.rederive_on_pack_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.product_supplier_costs c
     set price_per_unit = case when new.pack_qty > 0 and c.pack_price is not null
                               then round(c.pack_price / new.pack_qty, 5) end
   where c.product_supplier_id = new.id;
  return null;
end;
$$;

create trigger product_suppliers_rederive_cost
  after update of pack_qty on public.product_suppliers
  for each row when (new.pack_qty is distinct from old.pack_qty)
  execute function public.rederive_on_pack_change();

/*
 * The cheapest active supplier becomes preferred when none is. The ranking
 * reads the price, so it now joins it; it is a definer, so the ranking is the
 * same whoever made the change.
 */
create or replace function public.sync_preferred_supplier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_product uuid := coalesce(new.product_id, old.product_id);
  preferred uuid;
begin
  select ps.supplier_id into preferred
    from public.product_suppliers ps
   where ps.product_id = target_product and ps.is_preferred
   limit 1;

  if preferred is null and pg_trigger_depth() <= 1 then
    update public.product_suppliers ps
       set is_preferred = true
     where ps.id = (
       select ps2.id from public.product_suppliers ps2
         left join public.product_supplier_costs c on c.product_supplier_id = ps2.id
        where ps2.product_id = target_product and ps2.active
        order by c.price_per_unit nulls last, ps2.created_at
        limit 1)
    returning ps.supplier_id into preferred;
  end if;

  update public.products p
     set supplier_id = preferred
   where p.id = target_product
     and p.supplier_id is distinct from preferred;

  return null;
end;
$$;

/*
 * A newer supplier price becomes the link's current price. Only the price
 * moved; the alert and its threshold are 0036's, unchanged.
 */
create or replace function public.apply_supplier_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous numeric;
  threshold numeric;
  moved numeric;
  newest boolean;
  label text;
  now_per_unit numeric;
begin
  select (new.valid_from >= coalesce(max(p.valid_from), new.valid_from))
    into newest
    from public.supplier_prices p
   where p.product_supplier_id = new.product_supplier_id
     and p.id <> new.id;

  if not coalesce(newest, true) then
    return new;                      -- A backfill. History only.
  end if;

  select c.price_per_unit into previous
    from public.product_supplier_costs c where c.product_supplier_id = new.product_supplier_id;

  update public.product_suppliers
     set pack_qty = coalesce(new.pack_qty, pack_qty),
         pack_unit = coalesce(new.pack_unit, pack_unit),
         updated_at = now()
   where id = new.product_supplier_id;

  insert into public.product_supplier_costs
    (product_supplier_id, org_id, pack_price, price_updated_on)
  values (new.product_supplier_id, new.org_id, new.pack_price, new.valid_from)
  on conflict (product_supplier_id) do update
    set pack_price = excluded.pack_price,
        price_updated_on = excluded.price_updated_on;

  -- The derived unit price is the link's, which may differ in the last digit
  -- from the one on the price row; it is the link's that is compared.
  now_per_unit := coalesce(new.price_per_unit,
    (select c.price_per_unit from public.product_supplier_costs c
      where c.product_supplier_id = new.product_supplier_id));

  if previous is null or previous = 0 or now_per_unit is null then
    return new;                      -- Nothing to compare against.
  end if;

  select v.value into threshold
    from public.venue_parameters v
   where v.org_id = new.org_id and v.code = 'PRICE_MOVE_ALERT';
  threshold := coalesce(threshold, 5);

  moved := round((now_per_unit - previous) / previous * 100, 1);

  if abs(moved) >= threshold then
    select coalesce(p.name, 'a product') || ' from ' || coalesce(s.name, 'a supplier')
      into label
      from public.product_suppliers ps
      left join public.products p  on p.id = ps.product_id
      left join public.suppliers s on s.id = ps.supplier_id
     where ps.id = new.product_supplier_id;

    perform public.notify(
      new.org_id,
      'PRICE_MOVED'::public.notification_kind,
      case when moved > 0 then 'Price up ' else 'Price down ' end
        || abs(moved) || '% — ' || label,
      -- The figures stay out of the message. It goes to every chef, and a
      -- notification is not behind the Costs section; the percentage says
      -- what matters and the price is one click away for whoever may read it.
      label || ' moved by ' || moved || '% per unit. Dishes using it have been re-costed.',
      'CHEF'::public.org_role,
      null,
      'product_suppliers',
      new.product_supplier_id);
  end if;

  return new;
end $$;

-- ── 6 · Writing a cost, or declining to ────────────────────────────────────

/*
 * The one door a save uses to write the figures on a catalogue row.
 *
 * `p_table` names the catalogue row, not the cost table, because that is
 * what the caller has in hand. Only keys present in `p_row` are written; the
 * rest of the cost row is kept, which is what lets a product save that
 * changes a pack size leave the price alone.
 *
 * A definer, for one reason: a caller without Costs must still be able to
 * leave the mark that says the figures behind their edit are stale, and RLS
 * would refuse them that write. What they send is never written.
 *
 * Returns true when the figures were written.
 */
create or replace function public.write_costs(p_table text, p_id uuid, p_row jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  cost_table text;
  fk text;
  parent_org uuid;
  cols text;
  sets text;
  allowed boolean;
begin
  select x.c, x.k into cost_table, fk from (values
      ('products',          'product_costs',          'product_id'),
      ('product_suppliers', 'product_supplier_costs', 'product_supplier_id'),
      ('recipes',           'recipe_costs',           'recipe_id'),
      ('sub_recipes',       'sub_recipe_costs',       'sub_recipe_id')
    ) as x(t, c, k) where x.t = p_table;
  if cost_table is null then
    raise exception 'write_costs does not write the costs of %', p_table;
  end if;

  execute format('select org_id from public.%I where id = $1', p_table)
     into parent_org using p_id;
  if parent_org is null then
    raise exception '% % not found', replace(p_table, '_', ' '), p_id
      using errcode = 'no_data_found';
  end if;
  -- The parent must be one the caller can see; a definer reads every venue.
  if auth.uid() is not null
     and parent_org not in (select public.auth_org_ids()) then
    raise exception '% % not found', replace(p_table, '_', ' '), p_id
      using errcode = 'no_data_found';
  end if;

  allowed := auth.uid() is null
             or public.can_write_section('COSTS', parent_org)
             or (p_table = 'product_suppliers'
                 and public.can_write_section('SUPPLIERS', parent_org));

  if not allowed then
    -- The stale mark is a write too. It is only the consequence of a save the
    -- caller was entitled to make, so somebody who cannot edit the dish (or
    -- the supplier link) does not get to flag it either.
    if not public.can_write_section(
             case when p_table = 'product_suppliers' then 'SUPPLIERS' else 'RECIPES' end,
             parent_org) then
      raise exception 'you do not have edit access to %',
        case when p_table = 'product_suppliers' then 'Suppliers' else 'Recipes' end
        using errcode = 'insufficient_privilege';
    end if;
    if cost_table in ('recipe_costs', 'sub_recipe_costs') then
      execute format(
        'insert into public.%I (%I, org_id, needs_recost) values ($1, $2, true)
         on conflict (%I) do update set needs_recost = true',
        cost_table, fk, fk) using p_id, parent_org;
    end if;
    return false;
  end if;

  select string_agg(quote_ident(k), ', '),
         string_agg(format('%I = excluded.%I', k, k), ', ')
    into cols, sets
    from jsonb_object_keys(p_row) as k
   where k not in (fk, 'org_id', 'needs_recost', 'updated_at')
     and exists (select 1 from information_schema.columns c
                  where c.table_schema = 'public' and c.table_name = cost_table
                    and c.column_name = k);

  if cost_table in ('recipe_costs', 'sub_recipe_costs') then
    sets := concat_ws(', ', sets, 'needs_recost = false');
  end if;

  if cols is null then
    execute format('insert into public.%I (%I, org_id) values ($1, $2)
                    on conflict (%I) do %s',
                   cost_table, fk, fk,
                   case when sets is null then 'nothing' else 'update set ' || sets end)
      using p_id, parent_org;
    return true;
  end if;

  execute format(
    'insert into public.%1$I (%2$I, org_id, %3$s)
     select $1, $2, %3$s from jsonb_populate_record(null::public.%1$I, $3)
     on conflict (%2$I) do update set %4$s',
    cost_table, fk, cols, sets)
    using p_id, parent_org, p_row;
  return true;
end;
$$;

/*
 * The costs of a recipe's or preparation's lines, replaced as a set, because
 * the lines are. `p_lines` is the same array the save sent: objects with
 * `line_number`, `cost_per_unit` and `line_cost`.
 */
create or replace function public.write_line_costs(p_table text, p_id uuid, p_lines jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  cost_table text;
  fk text;
  parent_org uuid;
begin
  select x.c, x.k into cost_table, fk from (values
      ('recipes',     'recipe_line_costs',     'recipe_id'),
      ('sub_recipes', 'sub_recipe_line_costs', 'sub_recipe_id')
    ) as x(t, c, k) where x.t = p_table;
  if cost_table is null then
    raise exception 'write_line_costs does not write the lines of %', p_table;
  end if;

  execute format('select org_id from public.%I where id = $1', p_table)
     into parent_org using p_id;
  if parent_org is null
     or (auth.uid() is not null and parent_org not in (select public.auth_org_ids())) then
    raise exception '% % not found', replace(p_table, '_', ' '), p_id
      using errcode = 'no_data_found';
  end if;

  if auth.uid() is not null and not public.can_write_section('COSTS', parent_org) then
    perform public.write_costs(p_table, p_id, '{}'::jsonb);   -- marks it stale
    return false;
  end if;

  execute format('delete from public.%I where %I = $1', cost_table, fk) using p_id;
  execute format(
    'insert into public.%I (%I, line_number, org_id, cost_per_unit, line_cost)
     select $1, (l ->> ''line_number'')::int, $2,
            nullif(l ->> ''cost_per_unit'', '''')::numeric,
            nullif(l ->> ''line_cost'', '''')::numeric
       from jsonb_array_elements(coalesce($3, ''[]''::jsonb)) l
      where l ? ''line_number''
     on conflict do nothing',
    cost_table, fk) using p_id, parent_org, p_lines;
  return true;
end;
$$;

revoke all on function public.write_costs(text, uuid, jsonb) from public, anon;
revoke all on function public.write_line_costs(text, uuid, jsonb) from public, anon;
grant execute on function public.write_costs(text, uuid, jsonb) to authenticated;
grant execute on function public.write_line_costs(text, uuid, jsonb) to authenticated;

/*
 * A line saved by somebody who cannot cost it leaves the dish stale. The line
 * itself is theirs to change; the figure it moves is not theirs to write.
 */
create or replace function public.lines_mark_parent_stale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent uuid := (to_jsonb(coalesce(new, old)) ->> tg_argv[1])::uuid;
  row_org uuid := coalesce(new.org_id, old.org_id);
begin
  if auth.uid() is null or row_org is null
     or public.can_write_section('COSTS', row_org) then
    return null;
  end if;
  -- Only while the dish still exists. Deleting a dish deletes its lines by
  -- cascade, and a stale mark for a dish that is gone would fail its own
  -- parent lookup and take the delete down with it.
  execute format(
    'insert into public.%1$I (%2$I, org_id, needs_recost)
     select $1, $2, true where exists (select 1 from public.%3$I where id = $1)
     on conflict (%2$I) do update set needs_recost = true',
    tg_argv[0], tg_argv[1], tg_argv[2]) using parent, row_org;
  return null;
end;
$$;

create trigger recipe_lines_mark_stale
  after insert or update or delete on public.recipe_lines
  for each row execute function public.lines_mark_parent_stale('recipe_costs', 'recipe_id', 'recipes');
create trigger sub_recipe_lines_mark_stale
  after insert or update or delete on public.sub_recipe_lines
  for each row execute function public.lines_mark_parent_stale('sub_recipe_costs', 'sub_recipe_id', 'sub_recipes');

-- ── 7 · The cascade writes through the same door ───────────────────────────

/*
 * 0005's cascade, with each cost write sent through `write_costs`. Every other
 * statement is the current text unchanged — the version bump, the allergens,
 * the line rewrite and both refusals — and `58_cascade_is_one_transaction.sql`
 * is the check that would see a dropped one.
 */
create or replace function public.apply_cascade(
  p_sub_recipes jsonb default '[]'::jsonb,
  p_recipes jsonb default '[]'::jsonb,
  p_primary jsonb default null::jsonb)
returns void
language plpgsql
as $$
declare
  item jsonb;
  line jsonb;
  n int;
  primary_table text;
  primary_id uuid;
  expected_version integer;
begin
  if p_primary is not null then
    primary_table := case p_primary ->> 'entity'
                       when 'product' then 'products'
                       when 'sub_recipe' then 'sub_recipes'
                     end;
    if primary_table is null then
      raise exception 'a cascade cannot be started by a %', p_primary ->> 'entity';
    end if;

    primary_id := (p_primary ->> 'id')::uuid;
    expected_version := nullif(p_primary ->> 'expected_version', '')::integer;

    n := public.apply_partial_update(
           primary_table, primary_id,
           coalesce(p_primary -> 'row', '{}'::jsonb), expected_version);

    if n = 0 then
      if expected_version is not null then
        raise exception 'this % was changed by somebody else',
          replace(p_primary ->> 'entity', '_', ' ')
          using errcode = '40001';
      end if;
      raise exception '% % not writable', p_primary ->> 'entity', primary_id
        using errcode = 'insufficient_privilege';
    end if;

    perform public.write_costs(primary_table, primary_id,
                               coalesce(p_primary -> 'row', '{}'::jsonb));

    if primary_table = 'sub_recipes' and p_primary ? 'lines' then
      delete from public.sub_recipe_lines where sub_recipe_id = primary_id;

      for line in select * from jsonb_array_elements(coalesce(p_primary -> 'lines', '[]'::jsonb))
      loop
        insert into public.sub_recipe_lines (
          sub_recipe_id, line_number, product_id, child_sub_recipe_id,
          nett_qty, nett_unit, ref_percent, gross_qty, gross_unit
        ) values (
          primary_id,
          (line ->> 'line_number')::int,
          nullif(line ->> 'product_id', '')::uuid,
          nullif(line ->> 'sub_recipe_id', '')::uuid,
          (line ->> 'nett_qty')::numeric,
          line ->> 'nett_unit',
          (line ->> 'ref_percent')::numeric,
          (line ->> 'gross_qty')::numeric,
          line ->> 'gross_unit'
        );
      end loop;
      perform public.write_line_costs('sub_recipes', primary_id, p_primary -> 'lines');
    end if;
  end if;

  -- ── Sub-recipes ──────────────────────────────────────────────────────────
  for item in select * from jsonb_array_elements(p_sub_recipes)
  loop
    update public.sub_recipes s
       set allergens     = coalesce(
                             (select array_agg(value::text)
                                from jsonb_array_elements_text(item -> 'allergens')),
                             s.allergens
                           ),
           version       = s.version + 1
     where s.id = (item ->> 'id')::uuid;

    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'sub_recipe % not writable', item ->> 'id'
        using errcode = 'insufficient_privilege';
    end if;

    perform public.write_costs('sub_recipes', (item ->> 'id')::uuid, item);

    delete from public.sub_recipe_lines
     where sub_recipe_id = (item ->> 'id')::uuid;

    for line in select * from jsonb_array_elements(coalesce(item -> 'lines', '[]'::jsonb))
    loop
      insert into public.sub_recipe_lines (
        sub_recipe_id, line_number, product_id, child_sub_recipe_id,
        nett_qty, nett_unit, ref_percent, gross_qty, gross_unit
      ) values (
        (item ->> 'id')::uuid,
        (line ->> 'line_number')::int,
        nullif(line ->> 'product_id', '')::uuid,
        nullif(line ->> 'sub_recipe_id', '')::uuid,
        (line ->> 'nett_qty')::numeric,
        line ->> 'nett_unit',
        (line ->> 'ref_percent')::numeric,
        (line ->> 'gross_qty')::numeric,
        line ->> 'gross_unit'
      );
    end loop;
    perform public.write_line_costs('sub_recipes', (item ->> 'id')::uuid, item -> 'lines');
  end loop;

  -- ── Recipes ──────────────────────────────────────────────────────────────
  for item in select * from jsonb_array_elements(p_recipes)
  loop
    update public.recipes r
       set menu_price           = (item ->> 'menu_price')::numeric,
           price_incl_tax       = (item ->> 'price_incl_tax')::numeric,
           allergens            = coalesce(
                                    (select array_agg(value::text)
                                       from jsonb_array_elements_text(item -> 'allergens')),
                                    r.allergens
                                  ),
           version              = r.version + 1
     where r.id = (item ->> 'id')::uuid;

    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'recipe % not writable', item ->> 'id'
        using errcode = 'insufficient_privilege';
    end if;

    perform public.write_costs('recipes', (item ->> 'id')::uuid, item);

    delete from public.recipe_lines
     where recipe_id = (item ->> 'id')::uuid;

    for line in select * from jsonb_array_elements(coalesce(item -> 'lines', '[]'::jsonb))
    loop
      insert into public.recipe_lines (
        recipe_id, line_number, product_id, sub_recipe_id,
        nett_qty, nett_unit, ref_percent, gross_qty, gross_unit
      ) values (
        (item ->> 'id')::uuid,
        (line ->> 'line_number')::int,
        nullif(line ->> 'product_id', '')::uuid,
        nullif(line ->> 'sub_recipe_id', '')::uuid,
        (line ->> 'nett_qty')::numeric,
        line ->> 'nett_unit',
        (line ->> 'ref_percent')::numeric,
        (line ->> 'gross_qty')::numeric,
        line ->> 'gross_unit'
      );
    end loop;
    perform public.write_line_costs('recipes', (item ->> 'id')::uuid, item -> 'lines');
  end loop;
end $$;

-- ── 8 · The edit history of a price is read with Costs too ─────────────────

/*
 * 0126 audits `products.buying_price_per_pack`, and its history is read by
 * anybody with Recipes WRITE. The column has moved, so the audit follows it
 * to a table whose history is read with Costs.
 *
 * The entries already written stay where they are, under `products`, because
 * the ledger is append-only and rewriting it would be the thing it exists to
 * prevent. They are covered by the narrower read in the policy below instead.
 */
delete from public.audited_fields
 where table_name = 'products' and column_name = 'buying_price_per_pack';

insert into public.audited_tables (table_name, read_section, org_column, key_column, because)
values ('product_costs', 'COSTS', 'org_id', 'product_id',
        'What a product costs to buy is the figure every dish''s cost is built on, and who changed it matters.')
on conflict (table_name) do nothing;
insert into public.audited_fields (table_name, column_name)
values ('product_costs', 'buying_price_per_pack')
on conflict do nothing;

create trigger product_costs_field_audit
  after insert or update or delete on public.product_costs
  for each row execute function public.record_field_changes();

drop policy if exists field_changes_read on public.field_changes;
create policy field_changes_read on public.field_changes
  for select to authenticated
  using (
    public.can_write_section(
      coalesce((select t.read_section from public.audited_tables t
                 where t.table_name = field_changes.table_name), 'ADMIN'),
      org_id, business_unit_id)
    -- History written before 0166 still names the old column under products.
    and (field_name is distinct from 'buying_price_per_pack'
         or public.can_read_section('COSTS', org_id))
  );

-- ── 9 · production_variance values usage at the catalogue price ────────────

/*
 * Unchanged but for the join: a cook's variance falls back to the stock
 * movement's own cost, or nothing, exactly as a product with no price did.
 */
CREATE OR REPLACE FUNCTION public.production_variance(p_from date, p_to date)
 RETURNS TABLE(product_id uuid, product_name text, category text, unit text, theoretical_qty numeric, actual_qty numeric, actual_qty_unlinked numeric, variance_qty numeric, variance_percent numeric, unit_cost numeric, theoretical_cost numeric, actual_cost numeric, variance_cost numeric, batches_recorded numeric, movements integer, recipe_changed boolean, comparable boolean, note text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with theoretical as (
    select
      t.product_id,
      sum(t.qty) as qty,
      -- Counted case-insensitively and shown as written: "KG" and "kg" are one
      -- unit, and silently lower-casing the label on a report is a small lie.
      count(distinct lower(btrim(t.unit))) as units,
      min(lower(btrim(t.unit))) as unit,
      min(btrim(t.unit)) as unit_shown,
      sum(t.batches) as batches,
      bool_or(t.recipe_changed_since) as recipe_changed
    from public.production_usage_theoretical t
    where t.used_on between p_from and p_to
    group by t.product_id
  ),
  actual as (
    select
      a.product_id,
      sum(a.qty) as qty,
      sum(case when a.production_record_id is null then a.qty else 0 end) as qty_unlinked,
      count(distinct lower(btrim(a.unit))) as units,
      min(lower(btrim(a.unit))) as unit,
      min(btrim(a.unit)) as unit_shown,
      count(*)::integer as movements,
      -- Weighted by quantity: a 40 kg delivery at one price and a 1 kg top-up
      -- at another are not two equal observations of what it cost.
      case when sum(case when a.unit_cost is null then 0 else a.qty end) > 0
           then sum(coalesce(a.unit_cost, 0) * a.qty)
                / sum(case when a.unit_cost is null then 0 else a.qty end)
      end as weighted_cost
    from public.production_usage_actual a
    where a.used_on between p_from and p_to
    group by a.product_id
  ),
  joined as (
    select
      coalesce(t.product_id, a.product_id) as product_id,
      t.qty as t_qty, t.units as t_units, t.unit as t_unit,
      t.unit_shown as t_unit_shown, t.batches, t.recipe_changed,
      a.qty as a_qty, a.qty_unlinked, a.units as a_units, a.unit as a_unit,
      a.unit_shown as a_unit_shown, a.movements, a.weighted_cost
    from theoretical t
    full outer join actual a on a.product_id = t.product_id
  )
  select
    p.id,
    p.name,
    p.category,
    coalesce(j.t_unit_shown, j.a_unit_shown, p.stock_unit, p.total_unit),
    j.t_qty,
    j.a_qty,
    coalesce(j.qty_unlinked, 0),
    case when comp.ok then j.a_qty - j.t_qty end,
    case when comp.ok and j.t_qty <> 0
         then round((j.a_qty - j.t_qty) / j.t_qty * 100, 2) end,
    cost.unit_cost,
    case when j.t_qty is not null then round(j.t_qty * cost.unit_cost, 5) end,
    case when j.a_qty is not null then round(j.a_qty * cost.unit_cost, 5) end,
    case when comp.ok then round((j.a_qty - j.t_qty) * cost.unit_cost, 5) end,
    coalesce(j.batches, 0),
    coalesce(j.movements, 0),
    coalesce(j.recipe_changed, false),
    comp.ok,
    comp.note
  from joined j
  join public.products p on p.id = j.product_id
  left join public.product_costs pc on pc.product_id = p.id
  cross join lateral (
    select coalesce(j.weighted_cost, pc.gross_price_per_unit, 0) as unit_cost
  ) cost
  cross join lateral (
    select
      case
        when j.t_qty is null then false
        when j.a_qty is null then false
        when j.t_units > 1 then false
        when j.a_units > 1 then false
        when j.t_unit <> j.a_unit then false
        else true
      end as ok,
      case
        when j.t_qty is null then
          'Used, but no production of it was recorded in this period — there is nothing to compare against.'
        when j.a_qty is null then
          'Production was recorded, but nothing was taken from the stock ledger for it.'
        when j.t_units > 1 then
          'The recipes measure this in more than one unit, so the expected figure cannot be added up.'
        when j.a_units > 1 then
          'The ledger records this in more than one unit, so what was used cannot be added up.'
        when j.t_unit <> j.a_unit then
          'The recipes measure this in ' || j.t_unit || ' and the ledger in '
            || j.a_unit || ', so the two cannot be compared.'
      end as note
  ) comp
  where p.org_id in (select public.auth_org_ids());
$function$;

-- ── 10 · A save of figures alone still checks the version ──────────────────

/*
 * 0117's partial update returned 1 — "written" — when the row named no column
 * it recognised, so a sub-recipe save carrying only its total skipped the
 * version check entirely. Before 0166 that could not happen, because the
 * total *was* a column. Now every cost key is unrecognised here, and a stale
 * cost-only save would have been accepted silently: the version test in
 * `58_cascade_is_one_transaction.sql` went green for the wrong reason until
 * this was added.
 */
create or replace function public.apply_partial_update(
  p_table text, p_id uuid, p_row jsonb, p_expected_version integer)
returns integer
language plpgsql
as $$
declare
  assignments text;
  affected integer;
begin
  if p_table not in ('products', 'sub_recipes') then
    raise exception 'apply_partial_update does not write %', p_table;
  end if;

  select string_agg(
           format('%I = (jsonb_populate_record(null::public.%I, $1)).%I',
                  k, p_table, k), ', ')
    into assignments
    from jsonb_object_keys(p_row) as k
   where exists (
     select 1 from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name = p_table
        and c.column_name = k);

  if assignments is null then
    -- Nothing of the row's own to write, but the save is still a save of
    -- this row at this version, and it moves the version on: a second save
    -- from the same stale screen must then be refused, as it would be had the
    -- figures still been columns here.
    if p_expected_version is null then
      execute format('update public.%I set version = version + 1 where id = $1', p_table)
        using p_id;
    else
      execute format(
        'update public.%I set version = version + 1 where id = $1 and version = $2', p_table)
        using p_id, p_expected_version;
    end if;
    get diagnostics affected = row_count;
    return affected;
  end if;

  if p_expected_version is null then
    execute format('update public.%I set %s where id = $2', p_table, assignments)
      using p_row, p_id;
  else
    execute format(
      'update public.%I set %s where id = $2 and version = $3',
      p_table, assignments)
      using p_row, p_id, p_expected_version;
  end if;

  get diagnostics affected = row_count;
  return affected;
end $$;

-- ── 11 · A re-cost by a colleague still reaches an open screen ─────────────

/*
 * 0127 pushes a change to products, recipes and sub-recipes to every open
 * catalogue. A re-cost now writes only the cost rows, so without these the
 * figures on a colleague's screen would stay old until something else about
 * the dish changed. Realtime applies RLS to each event, so a reader without
 * Costs is sent nothing.
 *
 * Rewritten in full because the list is the whole of the function; 0127
 * says to do exactly this when a table is added, and the realtime probe is
 * the check that would see one lost.
 */
create or replace function public.publish_catalogue_changes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text;
  n integer := 0;
begin
  foreach t in array array['products', 'recipes', 'sub_recipes',
                           'product_costs', 'recipe_costs', 'sub_recipe_costs'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    execute format('alter table public.%I replica identity full', t);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function public.publish_catalogue_changes() from anon, authenticated;
select public.publish_catalogue_changes();
