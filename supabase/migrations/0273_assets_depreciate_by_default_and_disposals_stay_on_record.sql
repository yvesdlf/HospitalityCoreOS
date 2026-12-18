-- ---------------------------------------------------------------------------
-- AST-007/008/010 follow-up: default depreciation, and a disposal history
-- ---------------------------------------------------------------------------
-- yves, 2026-12-18, on PR 98: "By default use the best arguments for
-- depreciation (years and months) add them as default - for disposals or
-- write off of assets keep them in a history file that can be viewed for
-- audit purpose".
--
-- 1. Useful life is held in months, so 3 years 6 months is 42 and is not
--    rounded to a year either way. asset_costs.useful_life_years becomes
--    useful_life_months (x 12).
--
-- 2. Each venue has a default per asset category, and '*' for the rest. An
--    asset with no life or method of its own takes its category's, and the
--    view says the figure is a default. These are house starting values,
--    decided on yves's behalf, not taken from a standard: accounting lives
--    for commercial kitchen plant, kept at or under what the equipment
--    usually lasts, because a book value that outlives the machine
--    overstates the venue.
--      cooking 8 y, refrigeration 10 y, ventilation 15 y, HVAC 15 y,
--      electrical 10 y, fire safety 10 y, plumbing 15 y, anything else 5 y;
--      straight line; residual 0 % of cost.
--    Residual 0 because that is what an auditor expects unless somebody can
--    say what a used fryer will fetch, and because it keeps a blank residual
--    meaning 0, as it did before. A venue changes any of it (Costs write),
--    and the field audit keeps who changed what and when.
--
-- 3. Disposals become a record that cannot go away or drift:
--    - asset_disposals keeps the asset's code, name and category as they
--      were, and an asset with a disposal on record cannot be deleted (it
--      used to cascade, so deleting the asset deleted its history);
--    - on approval the figures behind the write-off (cost, residual, life,
--      method, rate, commissioning date, proceeds) are frozen in
--      asset_disposal_values, behind Costs, written only by the decision;
--    - asset_disposal_history lists every request in every state for the
--      whole venue, money null (never 0) for somebody without Costs;
--    - the frozen figures can still be corrected, by the executive chef with
--      a reason, and the old figures are kept (section 4).
--
-- Data model change (columns, two tables, a view): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

-- ── 1 · months ─────────────────────────────────────────────────────────────

drop view if exists public.asset_whole_life_cost;

alter table public.asset_costs
  add column if not exists useful_life_months integer check (useful_life_months between 1 and 1200);
update public.asset_costs set useful_life_months = useful_life_years * 12
 where useful_life_years is not null and useful_life_months is null;
delete from public.audited_fields where table_name = 'asset_costs' and column_name = 'useful_life_years';
alter table public.asset_costs drop column if exists useful_life_years;
insert into public.audited_fields (table_name, column_name) values ('asset_costs', 'useful_life_months')
on conflict do nothing;

-- The method had a default, so every costed asset already says straight
-- line whether anybody chose it or not. Where nobody set a life either,
-- nobody chose: blank it, so the category's default applies.
alter table public.asset_costs alter column depreciation_method drop not null,
                               alter column depreciation_method drop default;
update public.asset_costs set depreciation_method = null
 where useful_life_months is null and depreciation_rate is null;

-- ── 2 · defaults per category ──────────────────────────────────────────────

create table if not exists public.asset_depreciation_defaults (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  -- An asset category, or '*' for every category without its own row.
  category text not null check (length(btrim(category)) > 0),
  useful_life_months integer not null check (useful_life_months between 1 and 1200),
  residual_percent numeric(5,2) not null default 0 check (residual_percent >= 0 and residual_percent < 100),
  depreciation_method text not null default 'STRAIGHT_LINE'
    check (depreciation_method in ('STRAIGHT_LINE', 'DECLINING_BALANCE')),
  updated_by_email text,
  updated_at timestamptz not null default now(),
  unique (org_id, category)
);

alter table public.asset_depreciation_defaults enable row level security;
create policy asset_depreciation_defaults_read on public.asset_depreciation_defaults for select to authenticated
  using (public.can_read_section('COSTS', org_id));
create policy asset_depreciation_defaults_insert on public.asset_depreciation_defaults for insert to authenticated
  with check (public.can_write_section('COSTS', org_id));
create policy asset_depreciation_defaults_update on public.asset_depreciation_defaults for update to authenticated
  using (public.can_write_section('COSTS', org_id)) with check (public.can_write_section('COSTS', org_id));
grant select, insert, update on public.asset_depreciation_defaults to authenticated;
-- No delete: '*' must always be there to fall back on, and a default is
-- changed rather than removed, so its history reads as one line of edits.

insert into public.section_read_rules (table_name, section_code, shared_because)
values ('asset_depreciation_defaults', 'COSTS', null)
on conflict (table_name) do nothing;

create or replace function public.stamp_depreciation_default()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by_email := nullif(coalesce(auth.jwt() ->> 'email', ''), '');
  return new;
end $$;
drop trigger if exists asset_depreciation_defaults_stamp on public.asset_depreciation_defaults;
create trigger asset_depreciation_defaults_stamp before insert or update on public.asset_depreciation_defaults
  for each row execute function public.stamp_depreciation_default();

-- A shorter or longer life moves every default-life asset's book value at
-- once, so each change is kept with who and when (0126).
insert into public.audited_tables (table_name, read_section, because)
values ('asset_depreciation_defaults', 'COSTS',
        'A default life or residual moves the book value of every asset that uses it.')
on conflict (table_name) do nothing;
insert into public.audited_fields (table_name, column_name) values
  ('asset_depreciation_defaults', 'useful_life_months'),
  ('asset_depreciation_defaults', 'residual_percent'),
  ('asset_depreciation_defaults', 'depreciation_method')
on conflict do nothing;
select public.install_field_audit();

create or replace function public.seed_depreciation_defaults(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.asset_depreciation_defaults (org_id, category, useful_life_months, residual_percent, depreciation_method)
  values (p_org, 'COOKING',        96, 0, 'STRAIGHT_LINE'),
         (p_org, 'REFRIGERATION', 120, 0, 'STRAIGHT_LINE'),
         (p_org, 'VENTILATION',   180, 0, 'STRAIGHT_LINE'),
         (p_org, 'HVAC',          180, 0, 'STRAIGHT_LINE'),
         (p_org, 'ELECTRICAL',    120, 0, 'STRAIGHT_LINE'),
         (p_org, 'FIRE_SAFETY',   120, 0, 'STRAIGHT_LINE'),
         (p_org, 'PLUMBING',      180, 0, 'STRAIGHT_LINE'),
         (p_org, '*',              60, 0, 'STRAIGHT_LINE')
  on conflict (org_id, category) do nothing;
end $$;
revoke all on function public.seed_depreciation_defaults(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
select coalesce(max(ordinal), 0) + 1, 'seed_depreciation_defaults',
       'Default useful life, residual and method per asset category (0273)'
  from public.organization_seeders
on conflict (function_name) do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_depreciation_defaults(o.id);
  end loop;
end $$;

-- The view, as 0239 built it, with the defaults filled in and flagged.
create view public.asset_whole_life_cost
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
       coalesce(c.useful_life_months, d.useful_life_months) as useful_life_months,
       (c.useful_life_months is null and d.useful_life_months is not null) as life_is_default,
       coalesce(c.depreciation_method, d.depreciation_method, 'STRAIGHT_LINE') as depreciation_method,
       c.depreciation_rate,
       coalesce(l.jobs, 0) as jobs, coalesce(l.labour_hours, 0) as labour_hours,
       public.can_read_section('COSTS', a.org_id) as costs_shown,
       (public.can_read_section('COSTS', a.org_id) and public.can_read_section('PURCHASING', a.org_id)) as repairs_shown,
       case when public.can_read_section('COSTS', a.org_id) then c.purchase_cost end as purchase_cost,
       case when public.can_read_section('COSTS', a.org_id)
            then coalesce(c.residual_value, round(c.purchase_cost * coalesce(d.residual_percent, 0) / 100, 2)) end as residual_value,
       case when public.can_read_section('COSTS', a.org_id) and public.can_read_section('PURCHASING', a.org_id)
            then round(coalesce(r.parts_all, 0), 2) end as repairs_cost,
       case when public.can_read_section('COSTS', a.org_id) and public.can_read_section('PURCHASING', a.org_id)
            then round(coalesce(r.parts_year, 0), 2) end as repairs_cost_year,
       case when public.can_read_section('COSTS', a.org_id) then round(coalesce(e.energy_all, 0), 2) end as energy_cost,
       case when public.can_read_section('COSTS', a.org_id) then round(coalesce(e.energy_year, 0), 2) end as energy_cost_year,
       coalesce(e.energy_unpriced, false) as energy_unpriced
  from public.assets a
  left join public.asset_costs c on c.asset_id = a.id
  -- The defaults are read with the reader's rights too: without Costs, d is
  -- empty and the life shows blank rather than a figure they cannot check.
  left join lateral (
    select dd.useful_life_months, dd.residual_percent, dd.depreciation_method
      from public.asset_depreciation_defaults dd
     where dd.org_id = a.org_id and dd.category in (coalesce(a.category, '*'), '*')
     order by (dd.category = '*')
     limit 1) d on true
  left join r on r.asset_id = a.id
  left join l on l.asset_id = a.id
  left join e on e.asset_id = a.id;

grant select on public.asset_whole_life_cost to authenticated;

-- ── 3 · disposals stay on record ───────────────────────────────────────────

alter table public.asset_disposals
  add column if not exists asset_code text,
  add column if not exists asset_name text,
  add column if not exists asset_category text;
update public.asset_disposals d set asset_code = a.code, asset_name = a.name, asset_category = a.category
  from public.assets a where a.id = d.asset_id and d.asset_name is null;
alter table public.asset_disposals alter column asset_name set not null;

-- Deleting the asset used to delete its disposals with it. A history that
-- goes when the thing it is about goes is not a history.
alter table public.asset_disposals drop constraint if exists asset_disposals_asset_id_fkey;
alter table public.asset_disposals add constraint asset_disposals_asset_id_fkey
  foreign key (asset_id) references public.assets(id) on delete restrict;

create table if not exists public.asset_disposal_values (
  disposal_id uuid primary key references public.asset_disposals(id) on delete restrict,
  org_id uuid not null references public.organizations(id) on delete cascade,
  purchase_cost numeric(18,5),
  residual_value numeric(18,5),
  useful_life_months integer,
  depreciation_method text,
  depreciation_rate numeric(6,5),
  commissioned_on date,
  proceeds numeric(18,5) not null check (proceeds >= 0),
  disposed_on date not null,
  frozen_at timestamptz not null default now()
);
alter table public.asset_disposal_values enable row level security;
create policy asset_disposal_values_read on public.asset_disposal_values for select to authenticated
  using (public.can_read_section('COSTS', org_id));
grant select on public.asset_disposal_values to authenticated;
-- No insert, update or delete grant: written once, by decide_asset_disposal.
insert into public.section_read_rules (table_name, section_code, shared_because)
values ('asset_disposal_values', 'COSTS', null)
on conflict (table_name) do nothing;

-- Approvals already on record: freeze what is known now, which is the best
-- that can be said of them.
insert into public.asset_disposal_values (disposal_id, org_id, purchase_cost, residual_value, useful_life_months,
                                          depreciation_method, depreciation_rate, commissioned_on, proceeds, disposed_on, frozen_at)
select d.id, d.org_id, c.purchase_cost, c.residual_value, c.useful_life_months, c.depreciation_method,
       c.depreciation_rate, a.commissioned_on, coalesce(c.disposal_proceeds, 0), coalesce(c.disposed_on, d.decided_at::date), d.decided_at
  from public.asset_disposals d
  join public.assets a on a.id = d.asset_id
  left join public.asset_costs c on c.asset_id = d.asset_id
 where d.status = 'APPROVED'
on conflict (disposal_id) do nothing;

create or replace function public.request_asset_disposal(p_asset uuid, p_method text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.assets;
  id uuid;
begin
  select * into a from public.assets where assets.id = p_asset;
  if a.id is null or not public.can_write_section('MAINTENANCE', a.org_id) then
    raise exception 'requesting a disposal needs write access to Maintenance' using errcode = '42501';
  end if;
  if a.status = 'DISPOSED' then
    raise exception '% is already disposed of', a.name using errcode = '55000';
  end if;
  if nullif(btrim(p_reason), '') is null then
    raise exception 'a disposal needs a reason' using errcode = '23514';
  end if;
  insert into public.asset_disposals (org_id, asset_id, method, reason, asset_code, asset_name, asset_category)
  values (a.org_id, a.id, p_method, btrim(p_reason), a.code, a.name, a.category)
  returning asset_disposals.id into id;
  return id;
exception when unique_violation then
  raise exception '% already has a disposal waiting for a decision', a.name using errcode = '55000';
end;
$$;

create or replace function public.decide_asset_disposal(p_disposal uuid, p_approve boolean, p_proceeds numeric, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.asset_disposals;
begin
  select * into d from public.asset_disposals where id = p_disposal for update;
  if d.id is null or not public.can_write_section('COSTS', d.org_id) then
    raise exception 'deciding a disposal needs write access to Costs: a write-off is a cost' using errcode = '42501';
  end if;
  if d.status <> 'REQUESTED' then
    raise exception 'this disposal was already %', lower(d.status) using errcode = '55000';
  end if;
  if d.requested_by = auth.uid() then
    raise exception 'nobody approves their own disposal' using errcode = '42501';
  end if;
  if not p_approve and nullif(btrim(p_note), '') is null then
    raise exception 'turning a disposal down needs a reason, so the person who asked knows why' using errcode = '23514';
  end if;
  if p_approve and p_proceeds is null then
    raise exception 'state what it fetched, 0 if nothing' using errcode = '23514';
  end if;

  update public.asset_disposals
     set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
         decided_by = auth.uid(), decided_by_email = coalesce(auth.jwt() ->> 'email', ''),
         decided_at = now(), decision_note = nullif(btrim(p_note), '')
   where id = d.id;

  if p_approve then
    perform set_config('hcos.change_reason', 'disposal approved: ' || d.reason, true);
    update public.assets set status = 'DISPOSED' where id = d.asset_id;
    insert into public.asset_costs (asset_id, disposal_proceeds, disposed_on)
    values (d.asset_id, p_proceeds, current_date)
    on conflict (asset_id) do update set disposal_proceeds = excluded.disposal_proceeds, disposed_on = excluded.disposed_on;
    -- The figures the write-off rests on, as they were today, with the
    -- category default filled in where the asset had none of its own: a
    -- later change to either cannot rewrite what was written off.
    insert into public.asset_disposal_values (disposal_id, org_id, purchase_cost, residual_value, useful_life_months,
                                              depreciation_method, depreciation_rate, commissioned_on, proceeds, disposed_on)
    select d.id, d.org_id, w.purchase_cost, w.residual_value, w.useful_life_months,
           w.depreciation_method, w.depreciation_rate, w.commissioned_on, p_proceeds, current_date
      from public.asset_whole_life_cost w where w.asset_id = d.asset_id;
  end if;
end;
$$;

create or replace view public.asset_disposal_history
with (security_invoker = true)
as
select d.id, d.org_id, d.asset_id, d.asset_code, d.asset_name, d.asset_category,
       d.method, d.reason, d.status,
       d.requested_by_email, d.requested_at, d.decided_by_email, d.decided_at, d.decision_note,
       v.disposal_id is not null as values_shown,
       v.purchase_cost, v.residual_value, v.useful_life_months, v.depreciation_method, v.depreciation_rate,
       v.commissioned_on, v.proceeds, v.disposed_on
  from public.asset_disposals d
  left join public.asset_disposal_values v on v.disposal_id = d.id;

grant select on public.asset_disposal_history to authenticated;

-- ── 4 · a disposal's figures are corrected, never lost ────────────────────
-- yves's standing rule (DECISIONS 2026-12-15): no record is locked for
-- good; it changes with the executive chef's permission and the change is
-- dated. The frozen figures are corrected only through
-- correct_asset_disposal, by somebody with Costs write who is the kitchen's
-- approver or deputy (ADMIN/OWNER where nobody is named), with a reason.
-- The old and new figures, who, when and why go in
-- asset_disposal_value_changes first; nobody edits or deletes that.

create table if not exists public.asset_disposal_value_changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  disposal_id uuid not null references public.asset_disposals(id) on delete restrict,
  old_values jsonb not null,
  new_values jsonb not null,
  reason text not null check (btrim(reason) <> ''),
  changed_by uuid,
  changed_by_email text,
  changed_at timestamptz not null default clock_timestamp()
);
create index if not exists asset_disposal_value_changes_disposal on public.asset_disposal_value_changes (disposal_id, changed_at);
alter table public.asset_disposal_value_changes enable row level security;
create policy asset_disposal_value_changes_read on public.asset_disposal_value_changes for select to authenticated
  using (public.can_read_section('COSTS', org_id));
grant select on public.asset_disposal_value_changes to authenticated;
insert into public.section_read_rules (table_name, section_code, shared_because)
values ('asset_disposal_value_changes', 'COSTS', null)
on conflict (table_name) do nothing;

create or replace function public.correct_asset_disposal(
  p_disposal uuid, p_purchase_cost numeric, p_residual_value numeric, p_useful_life_months integer,
  p_depreciation_method text, p_depreciation_rate numeric, p_commissioned_on date, p_proceeds numeric,
  p_disposed_on date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.asset_disposal_values;
  old_j jsonb;
  new_j jsonb;
begin
  select * into v from public.asset_disposal_values where disposal_id = p_disposal for update;
  if v.disposal_id is null or not public.can_read_section('COSTS', v.org_id) then
    raise exception 'there is no approved disposal with figures to correct' using errcode = 'P0002';
  end if;
  if not public.can_write_section('COSTS', v.org_id) then
    raise exception 'permission denied: no write access to Costs' using errcode = '42501';
  end if;
  if not public.kitchen_approver_ok(v.org_id) then
    raise exception 'only the executive chef (the kitchen''s approver) or their deputy can correct a disposal'
      using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why the disposal is being corrected' using errcode = '22023';
  end if;
  if p_proceeds is null or p_proceeds < 0 or p_disposed_on is null then
    raise exception 'a disposal keeps what it fetched (0 or more) and the date it went' using errcode = '22023';
  end if;
  if p_purchase_cost is not null and p_purchase_cost < 0
     or p_residual_value is not null and (p_residual_value < 0 or p_residual_value >= coalesce(p_purchase_cost, p_residual_value + 1))
     or p_useful_life_months is not null and p_useful_life_months not between 1 and 1200
     or p_depreciation_method is not null and p_depreciation_method not in ('STRAIGHT_LINE', 'DECLINING_BALANCE')
     or p_depreciation_rate is not null and not (p_depreciation_rate > 0 and p_depreciation_rate < 1) then
    raise exception 'those figures do not make a depreciation schedule' using errcode = '22023';
  end if;

  old_j := to_jsonb(v) - 'disposal_id' - 'org_id' - 'frozen_at';
  new_j := jsonb_build_object('purchase_cost', p_purchase_cost, 'residual_value', p_residual_value,
             'useful_life_months', p_useful_life_months, 'depreciation_method', p_depreciation_method,
             'depreciation_rate', p_depreciation_rate, 'commissioned_on', p_commissioned_on,
             'proceeds', p_proceeds, 'disposed_on', p_disposed_on);
  if old_j = new_j then
    raise exception 'nothing has changed' using errcode = '22023';
  end if;

  insert into public.asset_disposal_value_changes (org_id, disposal_id, old_values, new_values, reason, changed_by, changed_by_email)
  values (v.org_id, v.disposal_id, old_j, new_j, btrim(p_reason), auth.uid(),
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''));

  update public.asset_disposal_values
     set purchase_cost = p_purchase_cost, residual_value = p_residual_value, useful_life_months = p_useful_life_months,
         depreciation_method = p_depreciation_method, depreciation_rate = p_depreciation_rate,
         commissioned_on = p_commissioned_on, proceeds = p_proceeds, disposed_on = p_disposed_on
   where disposal_id = v.disposal_id;

  -- The asset's own record says what it fetched too; keep them agreeing.
  perform set_config('hcos.change_reason', 'disposal corrected: ' || btrim(p_reason), true);
  update public.asset_costs c set disposal_proceeds = p_proceeds, disposed_on = p_disposed_on
    from public.asset_disposals d
   where d.id = v.disposal_id and c.asset_id = d.asset_id;
end;
$$;
revoke all on function public.correct_asset_disposal(uuid, numeric, numeric, integer, text, numeric, date, numeric, date, text) from public, anon;
grant execute on function public.correct_asset_disposal(uuid, numeric, numeric, integer, text, numeric, date, numeric, date, text) to authenticated;

-- The history says when a disposal's figures were last corrected.
create or replace view public.asset_disposal_history
with (security_invoker = true)
as
select d.id, d.org_id, d.asset_id, d.asset_code, d.asset_name, d.asset_category,
       d.method, d.reason, d.status,
       d.requested_by_email, d.requested_at, d.decided_by_email, d.decided_at, d.decision_note,
       v.disposal_id is not null as values_shown,
       v.purchase_cost, v.residual_value, v.useful_life_months, v.depreciation_method, v.depreciation_rate,
       v.commissioned_on, v.proceeds, v.disposed_on,
       (select count(*) from public.asset_disposal_value_changes c where c.disposal_id = d.id) as corrections
  from public.asset_disposals d
  left join public.asset_disposal_values v on v.disposal_id = d.id;
