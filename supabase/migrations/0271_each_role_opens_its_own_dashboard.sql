-- ---------------------------------------------------------------------------
-- INS-004: the owner, the GM, the head chef and HR each open a dashboard
-- that starts with their own questions
-- ---------------------------------------------------------------------------
-- The dashboard could already be laid out per person and per role (0143), but
-- no role had a default, and the tiles were all money and menu. The head
-- chef's morning question ("what is late and what is unsafe?") and HR's
-- ("who is waiting on me?") had no tile.
--
-- Two new tiles, fed by dashboard_counts():
--   people   leave to decide, time corrections to decide, certificates
--            lapsing within 30 days, people on a published shift right now
--   kitchen  food-safety checks due today and still open, of which overdue;
--            breaches recorded today; dishes waiting for sign-off (PENDING);
--            incidents not yet closed
--
-- dashboard_counts is invoker. RLS answers each count for whoever is
-- asking, so it never shows a number the person could not see on the screen
-- behind it. A section the person cannot read comes back as null, not 0:
-- "not shared with you" and "nothing waiting" are different statements, and
-- a dashboard that says 0 for the first is the confident kind of wrong.
--
-- Role defaults (seed_role_dashboards, through the seeder registry so a new
-- venue gets them too) are inserted only where the venue has none, and never
-- overwrite one a venue has set:
--   OWNER  money, pace, venue, units, people, food-cost, catalogue
--   ADMIN  (the GM, and usually HR) venue, people, pace, units, money
--   CHEF   kitchen, food-cost, venue, catalogue
-- VIEWER keeps the app's default. HR is not a role in this system: whoever
-- runs HR holds People access, and the people tile is in the ADMIN default
-- and can be added by anyone with the layout editor.
-- ---------------------------------------------------------------------------

create or replace function public.dashboard_counts(p_org uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'leave_to_decide', case when public.can_read_section('PEOPLE', p_org) then
      (select count(*) from public.leave_requests where org_id = p_org and status = 'REQUESTED') end,
    'corrections_to_decide', case when public.can_read_section('PEOPLE', p_org) then
      (select count(*) from public.time_corrections where org_id = p_org and status = 'REQUESTED') end,
    'certificates_lapsing', case when public.can_read_section('PEOPLE', p_org) then
      (select count(*) from public.employee_certifications c join public.employees e on e.id = c.employee_id
        where c.org_id = p_org and c.expires_on between current_date and current_date + 30
          and e.employment_status in ('PROBATION', 'ACTIVE', 'NOTICE')) end,
    'on_shift_now', case when public.can_read_section('PEOPLE', p_org) then
      (select count(distinct employee_id) from public.shifts
        where org_id = p_org and status = 'PUBLISHED' and now() between starts_at and ends_at) end,
    'checks_open_today', case when public.can_read_section('HYGIENE', p_org) then
      (select count(*) from public.haccp_tasks where org_id = p_org and covers_date = current_date and record_id is null) end,
    'checks_overdue', case when public.can_read_section('HYGIENE', p_org) then
      (select count(*) from public.haccp_tasks where org_id = p_org and covers_date = current_date and record_id is null and due_at < now()) end,
    'breaches_today', case when public.can_read_section('HYGIENE', p_org) then
      (select count(*) from public.haccp_records where org_id = p_org and covers_date = current_date and breach) end,
    'dishes_to_sign_off', case when public.can_read_section('RECIPES', p_org) then
      (select count(*) from public.recipes where org_id = p_org and status = 'PENDING') end,
    -- Incidents are split by kind between People and Hygiene (their read
    -- policy); RLS
    -- counts the ones this person may see, so the gate is either section.
    'incidents_open', case when public.can_read_section('HYGIENE', p_org) or public.can_read_section('PEOPLE', p_org) then
      (select count(*) from public.incidents where org_id = p_org and status in ('OPEN', 'INVESTIGATING', 'ACTIONED')) end
  );
$$;
revoke all on function public.dashboard_counts(uuid) from public, anon;
grant execute on function public.dashboard_counts(uuid) to authenticated;

create or replace function public.seed_role_dashboards(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.screen_layouts (org_id, surface, role, items)
  select p_org, 'DASHBOARD', r.role::public.org_role, r.items
    from (values
      ('OWNER', array['money', 'pace', 'venue', 'units', 'people', 'food-cost', 'catalogue']),
      ('ADMIN', array['venue', 'people', 'pace', 'units', 'money']),
      ('CHEF',  array['kitchen', 'food-cost', 'venue', 'catalogue'])
    ) as r(role, items)
   where not exists (select 1 from public.screen_layouts l
                      where l.org_id = p_org and l.surface = 'DASHBOARD'
                        and l.role = r.role::public.org_role and l.user_id is null);
end $$;
revoke all on function public.seed_role_dashboards(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
select coalesce(max(ordinal), 0) + 1, 'seed_role_dashboards',
       'Default dashboard per role: owner, GM, head chef (0271)'
  from public.organization_seeders
on conflict (function_name) do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_role_dashboards(o.id);
  end loop;
end $$;
