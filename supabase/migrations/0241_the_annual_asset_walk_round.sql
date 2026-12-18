-- ---------------------------------------------------------------------------
-- AST-011: the annual asset audit, a walk round the register
-- ---------------------------------------------------------------------------
-- Starting an audit takes a copy of the register as it stands: every asset
-- not disposed of, and where it is supposed to be. The walker marks each one
-- found where it should be, found somewhere else, or missing, and records
-- anything they find that is not on the register at all.
--
-- "Not checked" stays "not checked" (AGENTS.md 10, a blank is not a zero).
-- An audit can be closed with lines unchecked, and the variance report lists
-- them apart from the missing: an auditor who ran out of time has not
-- declared the plant lost.
--
-- Closing applies what was found somewhere else to the register (the asset's
-- location changes, through the field audit with the audit as its reason).
-- It does not dispose of anything missing: a loss is a write-off, and that
-- goes through request and approval (0240). The report says which to raise.
--
-- One open audit per venue at a time, so two people walking the same rooms
-- are working on the same sheet.
--
-- Data model change (asset_audits, asset_audit_lines): awaiting yves's
-- sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.asset_audits (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (length(btrim(title)) > 0),
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  started_by_email text not null default coalesce(auth.jwt() ->> 'email', ''),
  started_at timestamptz not null default now(),
  closed_by_email text,
  closed_at timestamptz
);
create unique index if not exists asset_audits_one_open on public.asset_audits (org_id) where status = 'OPEN';

create table if not exists public.asset_audit_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  audit_id uuid not null references public.asset_audits(id) on delete cascade,
  -- Null for something found that is not on the register.
  asset_id uuid references public.assets(id) on delete cascade,
  description text,
  expected_location_id uuid references public.locations(id) on delete set null,
  result text check (result in ('FOUND', 'FOUND_ELSEWHERE', 'MISSING', 'UNREGISTERED')),
  found_location_id uuid references public.locations(id) on delete set null,
  note text,
  checked_by_email text,
  checked_at timestamptz,
  constraint asset_audit_lines_unregistered_described check (
    (asset_id is not null and result is distinct from 'UNREGISTERED')
    or (asset_id is null and result = 'UNREGISTERED' and nullif(btrim(description), '') is not null)),
  constraint asset_audit_lines_elsewhere_says_where check (
    result is distinct from 'FOUND_ELSEWHERE' or found_location_id is not null)
);
create unique index if not exists asset_audit_lines_once on public.asset_audit_lines (audit_id, asset_id) where asset_id is not null;

alter table public.asset_audits enable row level security;
alter table public.asset_audit_lines enable row level security;
create policy asset_audits_read on public.asset_audits for select to authenticated
  using (public.can_read_section('MAINTENANCE', org_id));
create policy asset_audit_lines_read on public.asset_audit_lines for select to authenticated
  using (public.can_read_section('MAINTENANCE', org_id));
grant select on public.asset_audits, public.asset_audit_lines to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('asset_audits', 'MAINTENANCE', null), ('asset_audit_lines', 'MAINTENANCE', null)
on conflict (table_name) do nothing;

create or replace function public.start_asset_audit(p_org uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.can_write_section('MAINTENANCE', p_org) then
    raise exception 'starting an asset audit needs write access to Maintenance' using errcode = '42501';
  end if;
  insert into public.asset_audits (org_id, title) values (p_org, btrim(p_title))
  returning asset_audits.id into v_id;
  insert into public.asset_audit_lines (org_id, audit_id, asset_id, expected_location_id)
  select p_org, v_id, a.id, a.location_id from public.assets a
   where a.org_id = p_org and a.status <> 'DISPOSED';
  return v_id;
exception when unique_violation then
  raise exception 'an asset audit is already open for this venue; finish that one first' using errcode = '55000';
end;
$$;
revoke all on function public.start_asset_audit(uuid, text) from public, anon;
grant execute on function public.start_asset_audit(uuid, text) to authenticated;

-- The audit a line belongs to, refused unless open and writable by the caller.
create or replace function public.asset_audit_open_for_write(p_audit uuid)
returns public.asset_audits
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.asset_audits;
begin
  select * into a from public.asset_audits where id = p_audit;
  if a.id is null or not public.can_write_section('MAINTENANCE', a.org_id) then
    raise exception 'an asset audit is recorded with write access to Maintenance' using errcode = '42501';
  end if;
  if a.status <> 'OPEN' then
    raise exception 'this audit is closed; what it found stays as it was' using errcode = '55000';
  end if;
  return a;
end;
$$;
revoke all on function public.asset_audit_open_for_write(uuid) from public, anon, authenticated;

create or replace function public.record_asset_check(p_line uuid, p_result text, p_found_location uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.asset_audit_lines;
begin
  select * into l from public.asset_audit_lines where id = p_line for update;
  if l.id is null then
    raise exception 'no such line' using errcode = '42501';
  end if;
  perform public.asset_audit_open_for_write(l.audit_id);
  if p_result not in ('FOUND', 'FOUND_ELSEWHERE', 'MISSING') or l.asset_id is null then
    raise exception 'a register line is found, found elsewhere or missing' using errcode = '23514';
  end if;
  if p_result = 'FOUND_ELSEWHERE' and (p_found_location is null or p_found_location is not distinct from l.expected_location_id) then
    raise exception 'found elsewhere says where, and somewhere other than where it should be' using errcode = '23514';
  end if;
  update public.asset_audit_lines
     set result = p_result,
         found_location_id = case when p_result = 'FOUND_ELSEWHERE' then p_found_location end,
         note = nullif(btrim(p_note), ''),
         checked_by_email = coalesce(auth.jwt() ->> 'email', ''), checked_at = now()
   where id = l.id;
end;
$$;
revoke all on function public.record_asset_check(uuid, text, uuid, text) from public, anon;
grant execute on function public.record_asset_check(uuid, text, uuid, text) to authenticated;

create or replace function public.record_unregistered_find(p_audit uuid, p_description text, p_location uuid, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.asset_audits := public.asset_audit_open_for_write(p_audit);
  v_id uuid;
begin
  insert into public.asset_audit_lines (org_id, audit_id, description, result, found_location_id, note, checked_by_email, checked_at)
  values (a.org_id, a.id, btrim(p_description), 'UNREGISTERED', p_location, nullif(btrim(p_note), ''),
          coalesce(auth.jwt() ->> 'email', ''), now())
  returning asset_audit_lines.id into v_id;
  return v_id;
end;
$$;
revoke all on function public.record_unregistered_find(uuid, text, uuid, text) from public, anon;
grant execute on function public.record_unregistered_find(uuid, text, uuid, text) to authenticated;

create or replace function public.close_asset_audit(p_audit uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.asset_audits := public.asset_audit_open_for_write(p_audit);
begin
  perform set_config('hcos.change_reason', 'asset audit: ' || a.title, true);
  update public.assets s set location_id = l.found_location_id
    from public.asset_audit_lines l
   where l.audit_id = a.id and l.result = 'FOUND_ELSEWHERE' and l.asset_id = s.id;
  update public.asset_audits
     set status = 'CLOSED', closed_by_email = coalesce(auth.jwt() ->> 'email', ''), closed_at = now()
   where id = a.id;
end;
$$;
revoke all on function public.close_asset_audit(uuid) from public, anon;
grant execute on function public.close_asset_audit(uuid) to authenticated;
