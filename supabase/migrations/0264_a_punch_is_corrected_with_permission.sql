-- ---------------------------------------------------------------------------
-- A time punch is corrected with the executive chef's (or head of
-- department's) permission, and the decision is stamped by the database
-- ---------------------------------------------------------------------------
-- Punches are corrected through time_corrections: a request, then a
-- decision by somebody else, then payroll and attendance read the corrected
-- figures (0114). Two things fell short of yves's standing rule
-- (DECISIONS 2026-12-15):
--
--   Who decides. Anybody who could write at the venue could approve. Now
--   deciding needs timesheet_reopen_ok, as for reopening an approved week
--   (0257): the head or deputy of the person's department, or the kitchen
--   approver (ADMIN/OWNER where nobody is named). Still never the person
--   whose time it is, nor whoever asked for the correction.
--
--   Who it says decided. requested_by_email and decided_by_email were taken
--   from the row the client sent, so a decision could be filed under any
--   name: the shape 0054 fixed elsewhere. With a session they now come from
--   the caller's own identity, and the times from the database.
--
-- And a decision, once made, stays made. A further change is a new
-- correction, so each one keeps its own who and when.
--
-- enforce_correction_rules is restated in full. Test 185 guards it, with 55
-- and 179 for the payroll and timesheet behaviour around it.
-- ---------------------------------------------------------------------------

create or replace function public.enforce_correction_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject_user uuid;
  subject_employee uuid;
  entry_org uuid;
  me text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  session boolean := auth.uid() is not null;
begin
  if tg_op = 'UPDATE' and old.status <> 'REQUESTED' then
    raise exception 'this correction was decided on %; raise a new correction instead', old.decided_at::date
      using errcode = '23514';
  end if;

  select e.user_id, e.id, t.org_id into subject_user, subject_employee, entry_org
    from public.time_entries t
    join public.employees e on e.id = t.employee_id
   where t.id = new.time_entry_id;

  if tg_op = 'INSERT' then
    if session then
      new.requested_by := auth.uid();
      new.requested_by_email := me;
    end if;
    new.created_at := now();
  else
    new.requested_by := old.requested_by;
    new.requested_by_email := old.requested_by_email;
  end if;

  if new.status not in ('APPROVED', 'REJECTED') then
    new.decided_by := null;
    new.decided_by_email := null;
    new.decided_at := null;
    return new;
  end if;

  if session then
    new.decided_by := auth.uid();
    new.decided_by_email := me;
    if not public.timesheet_reopen_ok(entry_org, subject_employee) then
      raise exception 'a time correction is decided by the executive chef or the head of that person''s department'
        using errcode = '42501';
    end if;
  end if;
  if new.decided_by is null and new.decided_by_email is null then
    raise exception 'a correction decision must record who made it';
  end if;

  if (subject_user is not null and new.decided_by is not null and subject_user = new.decided_by)
     or (new.requested_by_email is not null and new.decided_by_email is not null
         and lower(new.requested_by_email) = lower(new.decided_by_email))
     or (new.requested_by is not null and new.decided_by is not null and new.requested_by = new.decided_by)
  then
    raise exception 'a time correction cannot be approved by the person who asked for it'
      using hint = 'Segregation of duties: time becomes pay.';
  end if;

  new.decided_at := case when session then now() else coalesce(new.decided_at, now()) end;
  return new;
end;
$$;
