-- ---------------------------------------------------------------------------
-- PPL-006: a week's timesheet is approved, and then it is locked
-- ---------------------------------------------------------------------------
-- Punches (time_entries) and corrections (time_corrections, approved by
-- somebody else) already existed. What did not was the moment a manager
-- says "this week is right": after which nothing should move the hours
-- payroll will read.
--
-- timesheet_approvals holds one approval per person per week (Monday to
-- Sunday, by the UTC date of the clock-in, as payroll_lines reads it). It
-- keeps the hours as approved, so a later difference is visible.
--
--   approving     needs People write; not by the person whose time it is;
--                 not while a punch in the week is still open or a
--                 correction in it is still waiting for a decision.
--   locked        while approved, a punch in that week cannot be added or
--                 changed, and a correction cannot be raised or decided.
--   reopening     yves's standing rule: no record is locked for good. An
--                 approved week is reopened with the executive chef's
--                 permission, read as DECISIONS 2026-12-15 reads it for
--                 records of other departments: the head (or deputy) of the
--                 person's department in department_approvers, or the
--                 kitchen approver (kitchen_approver_ok, ADMIN/OWNER where
--                 nobody is named) when that department has no head. Never
--                 the person themselves. A reason is required, and the
--                 approval row keeps who reopened it and when; once reopened
--                 the hours can be corrected and the week approved again.
--
-- Data model change (timesheet_approvals): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.timesheet_approvals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  hours numeric(10,2),
  approved_by uuid,
  approved_by_email text,
  approved_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by_email text,
  revoked_reason text,
  constraint timesheet_revoked_whole check (
    (revoked_at is null and revoked_by_email is null and revoked_reason is null)
    or (revoked_at is not null and btrim(coalesce(revoked_reason, '')) <> ''))
);
create unique index if not exists timesheet_approvals_one_live
  on public.timesheet_approvals (employee_id, week_start) where revoked_at is null;

create or replace function public.timesheet_week_approved(p_employee uuid, p_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.timesheet_approvals a
     where a.employee_id = p_employee and a.revoked_at is null
       and a.week_start = (date_trunc('week', (p_at at time zone 'UTC')))::date);
$$;
revoke all on function public.timesheet_week_approved(uuid, timestamptz) from public, anon;

-- Who may reopen an approved week. The departmental head is the reading of
-- "executive chef" for staff outside the kitchen (DECISIONS 2026-12-15).
create or replace function public.timesheet_reopen_ok(p_org uuid, p_employee uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  approver text;
  deputy text;
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select lower(a.approver_email), lower(a.deputy_email) into approver, deputy
    from public.employees e
    join public.department_approvers a on a.department_id = e.department_id and a.org_id = e.org_id
   where e.id = p_employee and e.org_id = p_org
   limit 1;
  if approver is not null then
    return me <> '' and me in (approver, coalesce(deputy, ''));
  end if;
  return public.kitchen_approver_ok(p_org);
end $$;
revoke all on function public.timesheet_reopen_ok(uuid, uuid) from public, anon;
grant execute on function public.timesheet_reopen_ok(uuid, uuid) to authenticated;

create or replace function public.timesheet_approval_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject uuid;
  me text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
begin
  select e.user_id into subject from public.employees e where e.id = new.employee_id and e.org_id = new.org_id;
  if not found then
    raise exception 'that person is not on this venue''s staff' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null and subject = auth.uid() then
      raise exception 'nobody approves their own timesheet' using errcode = '42501';
    end if;
    if exists (select 1 from public.time_entries t
                where t.employee_id = new.employee_id and t.clock_out_at is null
                  and (t.clock_in_at at time zone 'UTC')::date between new.week_start and new.week_start + 6) then
      raise exception 'a punch in that week is still open; close it before approving' using errcode = '23514';
    end if;
    if exists (select 1 from public.time_corrections c join public.time_entries t on t.id = c.time_entry_id
                where t.employee_id = new.employee_id and c.status = 'REQUESTED'
                  and (t.clock_in_at at time zone 'UTC')::date between new.week_start and new.week_start + 6) then
      raise exception 'a correction in that week is waiting for a decision' using errcode = '23514';
    end if;
    new.approved_by := auth.uid();
    new.approved_by_email := me;
    new.approved_at := now();
    new.revoked_at := null; new.revoked_by_email := null; new.revoked_reason := null;
    select round(coalesce(sum(x.hours), 0), 2) into new.hours
      from public.time_entries_effective x
     where x.employee_id = new.employee_id
       and (x.clock_in_at at time zone 'UTC')::date between new.week_start and new.week_start + 6;
    return new;
  end if;

  -- UPDATE: the only change is a revocation, once, with a reason.
  if old.revoked_at is not null then
    raise exception 'this approval was revoked; approve the week again instead' using errcode = '23514';
  end if;
  if (new.org_id, new.employee_id, new.week_start, new.hours, new.approved_by, new.approved_by_email, new.approved_at)
     is distinct from (old.org_id, old.employee_id, old.week_start, old.hours, old.approved_by, old.approved_by_email, old.approved_at) then
    raise exception 'an approval is revoked, not edited' using errcode = '23514';
  end if;
  if btrim(coalesce(new.revoked_reason, '')) = '' then
    raise exception 'say why the approval is being revoked' using errcode = '23514';
  end if;
  if auth.uid() is not null and subject = auth.uid() then
    raise exception 'nobody reopens their own timesheet' using errcode = '42501';
  end if;
  if not public.timesheet_reopen_ok(new.org_id, new.employee_id) then
    raise exception 'reopening an approved week needs the executive chef or the head of that person''s department'
      using errcode = '42501';
  end if;
  new.revoked_at := now();
  new.revoked_by_email := me;
  return new;
end $$;
revoke all on function public.timesheet_approval_rules() from public, anon, authenticated;
create trigger timesheet_approvals_a_rules before insert or update on public.timesheet_approvals
  for each row execute function public.timesheet_approval_rules();
create trigger timesheet_approvals_section_guard before insert or update or delete on public.timesheet_approvals
  for each row execute function public.require_section_write('PEOPLE');

alter table public.timesheet_approvals enable row level security;
create policy timesheet_approvals_read on public.timesheet_approvals for select to authenticated
  using (public.can_read_section('PEOPLE', org_id) or employee_id = public.auth_employee_id());
create policy timesheet_approvals_insert on public.timesheet_approvals for insert to authenticated
  with check (public.can_write_section('PEOPLE', org_id));
create policy timesheet_approvals_update on public.timesheet_approvals for update to authenticated
  using (public.can_write_section('PEOPLE', org_id)) with check (public.can_write_section('PEOPLE', org_id));
grant select, insert on public.timesheet_approvals to authenticated;
grant update (revoked_reason) on public.timesheet_approvals to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('timesheet_approvals', 'PEOPLE', null)
on conflict (table_name) do nothing;

-- The lock.
create or replace function public.time_in_an_approved_week()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  emp uuid;
  at timestamptz;
begin
  if tg_table_name = 'time_entries' then
    if tg_op = 'UPDATE' and public.timesheet_week_approved(old.employee_id, old.clock_in_at) then
      raise exception 'that week''s timesheet is approved; revoke the approval to change it' using errcode = '23514';
    end if;
    emp := new.employee_id; at := new.clock_in_at;
  else
    select t.employee_id, t.clock_in_at into emp, at from public.time_entries t where t.id = new.time_entry_id;
  end if;
  if emp is not null and public.timesheet_week_approved(emp, at) then
    raise exception 'that week''s timesheet is approved; revoke the approval to change it' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.time_in_an_approved_week() from public, anon, authenticated;
create trigger time_entries_week_locked before insert or update on public.time_entries
  for each row execute function public.time_in_an_approved_week();
create trigger time_corrections_week_locked before insert or update on public.time_corrections
  for each row execute function public.time_in_an_approved_week();
