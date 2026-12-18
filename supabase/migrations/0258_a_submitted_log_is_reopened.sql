-- ---------------------------------------------------------------------------
-- A submitted daily log is reopened by the executive chef, not locked for good
-- ---------------------------------------------------------------------------
-- yves's standing rule (DECISIONS 2026-12-15): no record is locked for good.
-- It can be changed with the executive chef's permission, and the change is
-- dated. 0199 locked a submitted log for ever and offered only addenda. The
-- addenda stay. A log can now also be reopened:
--
--   reopen_daily_log(log, reason) is the only way. It needs Daily log write
--   and kitchen_approver_ok (the executive chef or deputy, ADMIN/OWNER where
--   nobody is named) and a reason. It writes a row to daily_log_reopenings,
--   which keeps who, when, why and which version, and then returns the log to
--   DRAFT. Nobody has an insert, update or delete grant on that ledger.
--
--   enforce_daily_log lets a SUBMITTED log go back to DRAFT only when that
--   ledger holds a row for its current version. A direct update with no
--   reopening on record is refused as before. Its body is 0199's with that
--   one branch added; tests 133-135 guard the rest.
--
--   Once it is a draft again, the notes, periods and links can be edited as
--   for any draft, and submitting again stamps the new submitter and time.
--   Data pulls stay append-only: they photograph the day.
--
-- Data model change (daily_log_reopenings): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.daily_log_reopenings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  log_id uuid not null references public.daily_logs(id) on delete cascade,
  version integer not null,
  reason text not null check (btrim(reason) <> ''),
  reopened_by uuid,
  reopened_by_email text,
  reopened_at timestamptz not null default clock_timestamp(),
  unique (log_id, version)
);
alter table public.daily_log_reopenings enable row level security;
create policy daily_log_reopenings_read on public.daily_log_reopenings for select to authenticated
  using (public.can_read_section('DAILY_LOG', org_id));
grant select on public.daily_log_reopenings to authenticated;
insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('daily_log_reopenings', 'DAILY_LOG', null)
on conflict (table_name) do nothing;

create or replace function public.reopen_daily_log(p_log uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l record;
begin
  select id, org_id, status, version into l from public.daily_logs where id = p_log;
  if l.id is null or not public.can_read_section('DAILY_LOG', l.org_id) then
    raise exception 'there is no such log' using errcode = 'P0002';
  end if;
  if not public.can_write_section('DAILY_LOG', l.org_id) then
    raise exception 'permission denied: no write access to the Daily log' using errcode = '42501';
  end if;
  if not public.kitchen_approver_ok(l.org_id) then
    raise exception 'only the executive chef (the kitchen''s approver) or their deputy can reopen a submitted log'
      using errcode = '42501',
            hint = 'The kitchen''s approver is set in Administration, under departments.';
  end if;
  if l.status <> 'SUBMITTED' then
    raise exception 'that log is not submitted; it can be edited as it is' using errcode = '22023';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why the log is being reopened' using errcode = '22023';
  end if;
  insert into public.daily_log_reopenings (org_id, log_id, version, reason, reopened_by, reopened_by_email)
  values (l.org_id, l.id, l.version, btrim(p_reason), auth.uid(),
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''));
  update public.daily_logs set status = 'DRAFT' where id = l.id;
end;
$$;
revoke all on function public.reopen_daily_log(uuid, text) from public, anon;
grant execute on function public.reopen_daily_log(uuid, text) to authenticated;

create or replace function public.enforce_daily_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  caller_email text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
begin
  if tg_op = 'DELETE' then
    -- A venue being deleted takes its logs with it (0176's escape hatch).
    if old.status = 'SUBMITTED'
       and exists (select 1 from public.organizations where id = old.org_id) then
      raise exception 'a submitted log is kept; add an addendum instead of deleting it'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    -- Born a draft, whatever the client sent: submitting is its own act.
    new.status := 'DRAFT';
    new.submitted_by := null;
    new.submitted_by_email := null;
    new.submitted_at := null;
    new.version := 1;
    new.started_by_email := coalesce(caller_email, nullif(btrim(new.started_by_email), ''));
    return new;
  end if;

  -- Reopened by the executive chef (reopen_daily_log): back to a draft,
  -- and only because the ledger holds the reopening for this version.
  if old.status = 'SUBMITTED' and new.status = 'DRAFT'
     and exists (select 1 from public.daily_log_reopenings r
                  where r.log_id = old.id and r.version = old.version) then
    new.submitted_by := null;
    new.submitted_by_email := null;
    new.submitted_at := null;
    new.version := old.version + 1;
    new.updated_at := now();
    return new;
  end if;

  if old.status = 'SUBMITTED' then
    raise exception 'this log was submitted and is locked; add an addendum'
      using errcode = 'check_violation';
  end if;

  if new.org_id <> old.org_id or new.on_date <> old.on_date then
    raise exception 'a log stays the venue''s log for its own day';
  end if;

  if new.status = 'SUBMITTED' then
    if caller_email is null then
      raise exception 'a log is submitted by a person, who is named on it';
    end if;
    new.submitted_by := auth.uid();
    new.submitted_by_email := caller_email;
    new.submitted_at := clock_timestamp();
  else
    new.submitted_by := null;
    new.submitted_by_email := null;
    new.submitted_at := null;
  end if;

  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;
