-- ---------------------------------------------------------------------------
-- AST-001 gaps: what an asset cost is a cost; and an asset with a history is
-- disposed of, not deleted
-- ---------------------------------------------------------------------------
-- yves, 12 December, on the open decisions: "proceed with the best solution".
--
-- 1. Purchase cost behind Costs.
--    The asset-management spec: "Purchase cost and book value need
--    view_costs." 0166 moved every money column off the catalogue tables
--    into *_costs tables that row security keeps from anybody without Costs;
--    assets.purchase_cost (0055) was not among them, and asset_health
--    repeated it, so everyone who could read Maintenance read what each
--    asset cost (114 asserted that as a gap). The same shape as 0166 here:
--    asset_costs, one row per asset, read with Costs and written with Costs
--    write. asset_health joins it, and because the view runs as the caller
--    (security_invoker, 0083) the column is null for anybody who cannot
--    read the row, while the rest of the report is unchanged.
--
-- 2. Disposal instead of deletion.
--    Tried as the venue's owner (AST-001 audit): deleting an asset with four
--    work orders succeeded, the work orders lost their asset, its plans went
--    with it and nothing recorded it. The spec wants disposal recorded. So,
--    as 0176 did for products: an asset that work orders, plans or meters
--    refer to cannot be deleted, and the message says to set it to Disposed,
--    which already takes it out of the health report and the lists. One
--    nothing refers to (entered by mistake) can still go. Assets join the
--    field audit for status, so who disposed of it, and when, is recorded.
--    A second person approving a disposal is not built: the spec asks for
--    it, and it is a workflow of its own (DECISIONS.md).
-- ---------------------------------------------------------------------------

-- ── 1 · purchase cost ───────────────────────────────────────────────────────

create table public.asset_costs (
  asset_id      uuid primary key references public.assets(id) on delete cascade,
  org_id        uuid not null references public.organizations(id) on delete cascade,
  purchase_cost numeric(18,5),
  updated_at    timestamptz not null default now()
);

insert into public.asset_costs (asset_id, org_id, purchase_cost)
select id, org_id, purchase_cost from public.assets where purchase_cost is not null;

alter table public.asset_costs enable row level security;
revoke all on public.asset_costs from anon;
grant select, insert, update, delete on public.asset_costs to authenticated;
create trigger asset_costs_org before insert or update on public.asset_costs
  for each row execute function public.cost_row_org('assets', 'asset_id');
create index on public.asset_costs (org_id);
create policy costs_read on public.asset_costs for select to authenticated
  using (public.can_read_section('COSTS', org_id));
create policy costs_insert on public.asset_costs for insert to authenticated
  with check (public.can_write_section('COSTS', org_id));
create policy costs_update on public.asset_costs for update to authenticated
  using (public.can_write_section('COSTS', org_id))
  with check (public.can_write_section('COSTS', org_id));
create policy costs_delete on public.asset_costs for delete to authenticated
  using (public.can_write_section('COSTS', org_id));
insert into public.section_read_rules (table_name, section_code)
values ('asset_costs', 'COSTS')
on conflict (table_name) do update set section_code = 'COSTS', shared_because = null;

insert into public.audited_tables (table_name, read_section, org_column, key_column, because)
values ('asset_costs', 'COSTS', 'org_id', 'asset_id',
        'What a piece of plant cost is the basis of every repair-or-replace judgement, and who changed it matters.')
on conflict (table_name) do nothing;
insert into public.audited_fields (table_name, column_name)
values ('asset_costs', 'purchase_cost')
on conflict do nothing;
create trigger asset_costs_field_audit
  after insert or update or delete on public.asset_costs
  for each row execute function public.record_field_changes();

-- The view first, because it names the column being dropped.
create or replace view public.asset_health with (security_invoker = true) as
SELECT a.id AS asset_id,
    a.org_id,
    a.code,
    a.name,
    a.category,
    a.criticality,
    a.status,
    c.purchase_cost,
    a.warranty_until,
    a.location_id,
    l.name AS location_name,
    ( SELECT count(*) AS count
           FROM public.work_orders w
          WHERE ((w.asset_id = a.id) AND (w.raised_at > (now() - '365 days'::interval)))) AS jobs_year,
    ( SELECT count(*) AS count
           FROM public.work_orders w
          WHERE ((w.asset_id = a.id) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_open,
    ( SELECT COALESCE(sum(w.downtime_minutes), (0)::bigint) AS "coalesce"
           FROM public.work_orders w
          WHERE ((w.asset_id = a.id) AND (w.raised_at > (now() - '365 days'::interval)))) AS downtime_minutes_year,
    ( SELECT COALESCE(sum(rl.line_total), (0)::numeric) AS "coalesce"
           FROM (work_orders w
             JOIN public.requisition_lines rl ON ((rl.requisition_id = w.requisition_id)))
          WHERE ((w.asset_id = a.id) AND (w.raised_at > (now() - '365 days'::interval)))) AS parts_cost_year,
    ( SELECT max(w.completed_at) AS max
           FROM public.work_orders w
          WHERE ((w.asset_id = a.id) AND (w.status = 'VERIFIED'::work_order_status))) AS last_serviced_at
   FROM ((assets a
     LEFT JOIN public.locations l ON ((l.id = a.location_id)))
     LEFT JOIN public.asset_costs c ON ((c.asset_id = a.id)))
  WHERE ((a.status <> 'DISPOSED'::asset_status) AND (a.org_id IN ( SELECT public.auth_org_ids() AS auth_org_ids)));

alter table public.assets drop column purchase_cost;

-- ── 2 · disposal ────────────────────────────────────────────────────────────

create or replace function public.asset_keep_history()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  holder text;
begin
  -- An organisation being deleted takes its assets with it (see 0176).
  if not exists (select 1 from public.organizations where id = old.org_id) then
    return old;
  end if;
  perform 1 from public.assets where id = old.id for update;
  select case
           when exists (select 1 from public.work_orders where asset_id = old.id) then 'work orders'
           when exists (select 1 from public.maintenance_plans where asset_id = old.id) then 'maintenance plans'
           when exists (select 1 from public.meters where asset_id = old.id) then 'meters'
           when exists (select 1 from public.assets where parent_asset_id = old.id) then 'parts of it registered as assets'
         end
    into holder;
  if holder is not null then
    raise exception '% has a history (%), so it cannot be deleted. Set it to Disposed instead: it leaves the register and the report, and its history stays.',
      old.name, holder
      using errcode = 'restrict_violation';
  end if;
  return old;
end $$;

revoke all on function public.asset_keep_history() from public, anon, authenticated;

create trigger assets_keep_history before delete on public.assets
  for each row execute function public.asset_keep_history();

insert into public.audited_tables (table_name, read_section, org_column, key_column, because)
values ('assets', 'MAINTENANCE', 'org_id', 'id',
        'Disposing of plant is a decision somebody answers for; the register should say who took it.')
on conflict (table_name) do nothing;
insert into public.audited_fields (table_name, column_name)
values ('assets', 'status'), ('assets', 'name'), ('assets', 'criticality')
on conflict do nothing;
create trigger assets_field_audit
  after insert or update or delete on public.assets
  for each row execute function public.record_field_changes();
