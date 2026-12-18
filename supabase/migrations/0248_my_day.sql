-- ---------------------------------------------------------------------------
-- NOT-004: My day: what the signed-in person has to do today
-- ---------------------------------------------------------------------------
-- One list, from five places:
--   TASK      their own onboarding/offboarding checklist items still open
--   CLEANING  housekeeping jobs assigned to them for the day, not finished
--   REPAIR    work orders assigned to them, still open
--   HACCP     checks due today for their outlet (or the whole venue)
--   PREP      today's prep plans, with how much is ticked off
--
-- Security definer, because a cook's own checklist sits behind People and
-- their own cleaning behind Housekeeping, and a cook may have neither: the
-- door here opens only onto rows keyed to the caller's own employee record
-- (AGENTS.md §7, auth_employee_id()), and only in the organisation asked
-- about. HACCP and prep are not anybody's own, so they are shown only to a
-- caller who can read Hygiene or Production there, as the screens would.
-- ---------------------------------------------------------------------------

create or replace function public.my_day(p_org uuid, p_on date default current_date)
returns table (kind text, ref uuid, title text, detail text, due_at timestamptz, state text)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select e.id, e.business_unit_id from public.employees e
     where e.id = public.auth_employee_id() and e.org_id = p_org
  )
  select 'TASK', t.id, t.title, t.detail, t.due_on::timestamptz,
         case when t.due_on < p_on then 'OVERDUE' else 'OPEN' end
    from public.employee_tasks t join me on me.id = t.employee_id
   where t.org_id = p_org and t.completed_at is null and (t.due_on is null or t.due_on <= p_on)

  union all
  select 'CLEANING', h.id,
         coalesce('Room ' || r.room_number, l.name, 'Cleaning'), h.kind::text, null::timestamptz, h.status::text
    from public.housekeeping_tasks h join me on me.id = h.assigned_to
    left join public.rooms r on r.id = h.room_id
    left join public.locations l on l.id = h.location_id
   where h.org_id = p_org and h.task_date = p_on and h.status in ('PENDING', 'IN_PROGRESS', 'REJECTED')

  union all
  select 'REPAIR', w.id, w.reference || ' ' || w.title, w.detail, w.due_by, w.status::text
    from public.work_orders w join me on me.id = w.assigned_to
   where w.org_id = p_org and w.status in ('ASSIGNED', 'IN_PROGRESS', 'ON_HOLD')

  union all
  select 'HACCP', s.id, f.title, s.shift_name, s.due_at, s.status
    from public.haccp_task_status s join public.haccp_forms f on f.id = s.form_id
   where s.org_id = p_org and s.covers_date <= p_on and p_on < s.period_end
     and public.can_read_section('HYGIENE', p_org)
     and (f.business_unit_id is null
          or not exists (select 1 from me where me.business_unit_id is not null)
          or f.business_unit_id = (select me.business_unit_id from me))

  union all
  select 'PREP', p.id, coalesce(nullif(btrim(p.service), ''), 'Prep plan'),
         format('%s ticked off so far', (select count(*) from public.prep_ticks k where k.plan_id = p.id and k.done)),
         null::timestamptz, 'OPEN'
    from public.production_plans p
   where p.org_id = p_org and p.planned_for = p_on and public.can_read_section('PRODUCTION', p_org)
$$;
revoke all on function public.my_day(uuid, date) from public, anon;
grant execute on function public.my_day(uuid, date) to authenticated;
