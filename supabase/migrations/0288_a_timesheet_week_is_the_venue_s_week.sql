-- ---------------------------------------------------------------------------
-- A timesheet week is the venue's week, not UTC's (0257)
-- ---------------------------------------------------------------------------
-- timesheet_approval_rules dated punches in UTC to decide which belong to
-- the week being approved, and timesheet_week_approved did the same to
-- decide whether a punch sits in a locked week. For a venue in Bali, a
-- Monday 06:00 punch is Sunday 22:00 UTC. So it was left out of the hours
-- approved for its own week and counted into the week before:
--   - the approved total (timesheet_approvals.hours) disagreed with the
--     timesheet the manager was looking at;
--   - after the earlier week was approved, the punch was locked by the wrong
--     week, and a correction to it was refused while its own week was open;
--   - an open punch on Monday morning did not stop the approval of its week.
-- Both functions now read the venue's own day through org_timezone (0287).
-- They are the 0257 bodies with only that changed.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.timesheet_week_approved(p_employee uuid, p_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.timesheet_approvals a
     where a.employee_id = p_employee and a.revoked_at is null
       and a.week_start = (date_trunc('week', (p_at at time zone public.org_timezone(
           (select e.org_id from public.employees e where e.id = p_employee)))))::date);
$function$;

CREATE OR REPLACE FUNCTION public.timesheet_approval_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                  and (t.clock_in_at at time zone public.org_timezone(new.org_id))::date between new.week_start and new.week_start + 6) then
      raise exception 'a punch in that week is still open; close it before approving' using errcode = '23514';
    end if;
    if exists (select 1 from public.time_corrections c join public.time_entries t on t.id = c.time_entry_id
                where t.employee_id = new.employee_id and c.status = 'REQUESTED'
                  and (t.clock_in_at at time zone public.org_timezone(new.org_id))::date between new.week_start and new.week_start + 6) then
      raise exception 'a correction in that week is waiting for a decision' using errcode = '23514';
    end if;
    new.approved_by := auth.uid();
    new.approved_by_email := me;
    new.approved_at := now();
    new.revoked_at := null; new.revoked_by_email := null; new.revoked_reason := null;
    select round(coalesce(sum(x.hours), 0), 2) into new.hours
      from public.time_entries_effective x
     where x.employee_id = new.employee_id
       and (x.clock_in_at at time zone public.org_timezone(new.org_id))::date between new.week_start and new.week_start + 6;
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
end $function$;
