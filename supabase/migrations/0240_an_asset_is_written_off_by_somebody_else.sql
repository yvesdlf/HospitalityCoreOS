-- ---------------------------------------------------------------------------
-- AST-010: an asset is disposed of on a reason, and somebody else approves it
-- ---------------------------------------------------------------------------
-- Until now anybody with Maintenance write could set an asset to Disposed:
-- one update, no reason, nobody else involved, and the asset left the
-- register, the health report and the book value. A write-off is a cost in
-- the books, so it takes the same shape as every other spend here (AGENTS.md
-- 5): one person asks, with a reason; somebody else, who may write Costs,
-- approves and states what it fetched; nobody approves their own.
--
-- The proceeds go on asset_costs (disposal_proceeds, disposed_on), behind
-- Costs and the field audit, like everything else an asset is worth. The
-- request itself holds no money, so the whole maintenance team can see that
-- a fryer is on its way out without seeing what it sold for.
--
-- Direct writes: an API caller (current_user authenticated) can no longer
-- move an asset into or out of Disposed. The decision function is security
-- definer, so it runs as the owner and passes; so does a migration or the
-- seed. Reinstating a disposed asset is refused outright: if it was disposed
-- of in error, the record of that stays and a new asset is registered.
--
-- Data model change (asset_disposals, two asset_costs columns): awaiting
-- yves's sign-off.
-- ---------------------------------------------------------------------------

alter table public.asset_costs
  add column if not exists disposal_proceeds numeric(18,5) check (disposal_proceeds >= 0),
  add column if not exists disposed_on date;

insert into public.audited_fields (table_name, column_name) values
  ('asset_costs', 'disposal_proceeds'), ('asset_costs', 'disposed_on')
on conflict do nothing;

create table if not exists public.asset_disposals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  method text not null check (method in ('SOLD', 'SCRAPPED', 'DONATED', 'RETURNED', 'LOST', 'STOLEN')),
  reason text not null check (length(btrim(reason)) > 0),
  status text not null default 'REQUESTED' check (status in ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED')),
  requested_by uuid not null default auth.uid(),
  requested_by_email text not null default coalesce(auth.jwt() ->> 'email', ''),
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_by_email text,
  decided_at timestamptz,
  decision_note text
);
create unique index if not exists asset_disposals_one_open on public.asset_disposals (asset_id) where status = 'REQUESTED';
create index if not exists asset_disposals_org on public.asset_disposals (org_id, requested_at desc);

alter table public.asset_disposals enable row level security;
create policy asset_disposals_read on public.asset_disposals for select to authenticated
  using (public.can_read_section('MAINTENANCE', org_id));
grant select on public.asset_disposals to authenticated;
-- No insert, update or delete grant: requests move through the functions below.

insert into public.section_read_rules (table_name, section_code, shared_because)
values ('asset_disposals', 'MAINTENANCE', null)
on conflict (table_name) do nothing;

create or replace function public.asset_status_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' and new.status = 'DISPOSED' then
    raise exception 'an asset is not registered as disposed; register it, then request its disposal'
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.status = 'DISPOSED' and new.status is distinct from 'DISPOSED' then
    raise exception '% was disposed of, and that stays on record; register it again as a new asset', old.name
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.status = 'DISPOSED' and old.status is distinct from 'DISPOSED' then
    raise exception 'an asset is disposed of by request and approval by somebody else, not directly (request_asset_disposal)'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists assets_status_guard on public.assets;
create trigger assets_status_guard before insert or update of status on public.assets
  for each row execute function public.asset_status_guard();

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
  insert into public.asset_disposals (org_id, asset_id, method, reason)
  values (a.org_id, a.id, p_method, btrim(p_reason))
  returning asset_disposals.id into id;
  return id;
exception when unique_violation then
  raise exception '% already has a disposal waiting for a decision', a.name using errcode = '55000';
end;
$$;
revoke all on function public.request_asset_disposal(uuid, text, text) from public, anon;
grant execute on function public.request_asset_disposal(uuid, text, text) to authenticated;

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
  end if;
end;
$$;
revoke all on function public.decide_asset_disposal(uuid, boolean, numeric, text) from public, anon;
grant execute on function public.decide_asset_disposal(uuid, boolean, numeric, text) to authenticated;

create or replace function public.cancel_asset_disposal(p_disposal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.asset_disposals set status = 'CANCELLED', decided_by = auth.uid(),
         decided_by_email = coalesce(auth.jwt() ->> 'email', ''), decided_at = now()
   where id = p_disposal and status = 'REQUESTED' and requested_by = auth.uid();
  if not found then
    raise exception 'only the person who asked can withdraw a disposal, and only before it is decided' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.cancel_asset_disposal(uuid) from public, anon;
grant execute on function public.cancel_asset_disposal(uuid) to authenticated;
