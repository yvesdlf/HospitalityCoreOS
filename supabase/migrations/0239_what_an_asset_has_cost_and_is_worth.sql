-- ---------------------------------------------------------------------------
-- AST-007 + AST-008: an asset's whole-life cost, and how it depreciates
-- ---------------------------------------------------------------------------
-- Data-model change, awaiting yves's sign-off: four columns on asset_costs,
-- the table that already holds the purchase cost behind the Costs section.
-- They go there rather than on assets so that one rule (COSTS) guards every
-- figure about what an asset is worth, and the field audit already on that
-- table records who changed a useful life and when.
--
-- The schedule itself is computed in the browser (engine/asset-lifecycle.ts)
-- from these four values, so the screen and the accountant's CSV cannot
-- disagree. The database's job is to keep the inputs sane and gated.
--
-- asset_whole_life_cost is security invoker: it reads with the reader's own
-- rights. Money is shown only to somebody who may read Costs, and repairs
-- only to somebody who may also read Purchasing, since parts are requisition
-- lines. Where a figure is hidden it is null, never 0: "you may not see the
-- repairs" and "there were no repairs" are different statements, and the
-- replace signal must not read the first as the second.
-- ---------------------------------------------------------------------------

alter table public.asset_costs
  add column if not exists useful_life_years integer check (useful_life_years between 1 and 100),
  add column if not exists residual_value numeric(18,5) check (residual_value >= 0),
  add column if not exists depreciation_method text not null default 'STRAIGHT_LINE'
    check (depreciation_method in ('STRAIGHT_LINE', 'DECLINING_BALANCE')),
  add column if not exists depreciation_rate numeric(6,5) check (depreciation_rate > 0 and depreciation_rate < 1);

alter table public.asset_costs drop constraint if exists asset_costs_residual_below_cost;
alter table public.asset_costs add constraint asset_costs_residual_below_cost
  check (residual_value is null or purchase_cost is null or residual_value < purchase_cost);

create or replace view public.asset_whole_life_cost
with (security_invoker = true)
as
with r as (
  select w.asset_id,
         sum(rl.line_total) as parts_all,
         sum(rl.line_total) filter (where w.raised_at > now() - interval '365 days') as parts_year
    from public.work_orders w
    join public.requisition_lines rl on rl.requisition_id = w.requisition_id
   where w.asset_id is not null and w.status <> 'CANCELLED'
   group by w.asset_id
), l as (
  select w.asset_id, count(*) as jobs, round(sum(coalesce(w.labour_minutes, 0)) / 60.0, 2) as labour_hours
    from public.work_orders w
   where w.asset_id is not null and w.status <> 'CANCELLED'
   group by w.asset_id
), e as (
  select m.asset_id,
         sum(mr.consumption * m.cost_per_unit) as energy_all,
         sum(mr.consumption * m.cost_per_unit) filter (where mr.read_on > current_date - 365) as energy_year,
         bool_or(m.cost_per_unit is null) as energy_unpriced
    from public.meters m
    join public.meter_readings mr on mr.meter_id = m.id
   where m.asset_id is not null
   group by m.asset_id
)
select a.id as asset_id, a.org_id, a.code, a.name, a.category, a.status, a.commissioned_on,
       round(((current_date - a.commissioned_on) / 365.25)::numeric, 1) as age_years,
       c.useful_life_years, c.depreciation_method, c.depreciation_rate,
       coalesce(l.jobs, 0) as jobs, coalesce(l.labour_hours, 0) as labour_hours,
       public.can_read_section('COSTS', a.org_id) as costs_shown,
       (public.can_read_section('COSTS', a.org_id) and public.can_read_section('PURCHASING', a.org_id)) as repairs_shown,
       case when public.can_read_section('COSTS', a.org_id) then c.purchase_cost end as purchase_cost,
       case when public.can_read_section('COSTS', a.org_id) then c.residual_value end as residual_value,
       case when public.can_read_section('COSTS', a.org_id) and public.can_read_section('PURCHASING', a.org_id)
            then round(coalesce(r.parts_all, 0), 2) end as repairs_cost,
       case when public.can_read_section('COSTS', a.org_id) and public.can_read_section('PURCHASING', a.org_id)
            then round(coalesce(r.parts_year, 0), 2) end as repairs_cost_year,
       case when public.can_read_section('COSTS', a.org_id) then round(coalesce(e.energy_all, 0), 2) end as energy_cost,
       case when public.can_read_section('COSTS', a.org_id) then round(coalesce(e.energy_year, 0), 2) end as energy_cost_year,
       coalesce(e.energy_unpriced, false) as energy_unpriced
  from public.assets a
  left join public.asset_costs c on c.asset_id = a.id
  left join r on r.asset_id = a.id
  left join l on l.asset_id = a.id
  left join e on e.asset_id = a.id;

grant select on public.asset_whole_life_cost to authenticated;

-- A longer life is a smaller charge each year and a better-looking profit,
-- so who changed one, and when, is kept (0126's field audit).
insert into public.audited_fields (table_name, column_name) values
  ('asset_costs', 'useful_life_years'), ('asset_costs', 'residual_value'),
  ('asset_costs', 'depreciation_method'), ('asset_costs', 'depreciation_rate')
on conflict do nothing;
