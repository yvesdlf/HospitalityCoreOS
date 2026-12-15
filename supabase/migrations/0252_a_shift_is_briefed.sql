-- ---------------------------------------------------------------------------
-- INC-001: the pre-shift briefing
-- ---------------------------------------------------------------------------
-- What the team is told before service: the specials, what is off (86'd),
-- who is in (VIPs, allergies at a booked table), what is on nearby. Per
-- outlet (or the whole venue) and date, and per service where a day has
-- more than one.
--
-- Written by whoever holds Handover write. Read by every member of the
-- venue, because a briefing nobody on the line can open has not been given;
-- it is also on My day (0248, restated below with one line added), which is
-- how a cook with no section access at all sees it. That is a deliberate
-- widening, and the reason the briefing holds nothing but what is said to
-- the whole team at the pass: a guest's health detail beyond "allergic to
-- X at table 4" belongs on the booking, not here.
--
-- Data model change (briefings): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.briefings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  business_unit_id uuid references public.business_units(id) on delete cascade,
  on_date date not null,
  service text not null default '',
  specials text,
  off_menu text,
  guests text,
  events text,
  notes text,
  written_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint briefings_says_something check (
    coalesce(btrim(specials), '') || coalesce(btrim(off_menu), '') || coalesce(btrim(guests), '')
    || coalesce(btrim(events), '') || coalesce(btrim(notes), '') <> '')
);
-- One briefing per outlet, day and service; the whole venue is its own "outlet".
create unique index if not exists briefings_one_per_service
  on public.briefings (org_id, coalesce(business_unit_id, '00000000-0000-0000-0000-000000000000'::uuid), on_date, lower(btrim(service)));

create or replace function public.briefings_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.business_unit_id is not null
     and not exists (select 1 from public.business_units b where b.id = new.business_unit_id and b.org_id = new.org_id) then
    raise exception 'that outlet belongs to another organisation' using errcode = '42501';
  end if;
  new.service := btrim(coalesce(new.service, ''));
  -- Whoever saved it last, from the session: a briefing is answered for.
  if auth.uid() is not null then
    new.written_by_email := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.briefings_stamp() from public, anon, authenticated;
create trigger briefings_a_stamp before insert or update on public.briefings
  for each row execute function public.briefings_stamp();
create trigger briefings_section_guard before insert or update or delete on public.briefings
  for each row execute function public.require_section_write('HANDOVER');

alter table public.briefings enable row level security;
create policy briefings_read on public.briefings for select to authenticated
  using (org_id in (select public.auth_org_ids()));
create policy briefings_insert on public.briefings for insert to authenticated
  with check (public.auth_can_write(org_id));
create policy briefings_update on public.briefings for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
create policy briefings_delete on public.briefings for delete to authenticated
  using (public.auth_can_write(org_id));
grant select, insert, update, delete on public.briefings to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('briefings', null, 'told to the whole team before service: every member reads it; Handover writes it')
on conflict (table_name) do nothing;

-- My day (0248), restated with the briefing added. Test 172 and 175 guard it.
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
  -- 0252: the briefing for my outlet (or the whole venue), for everyone.
  select 'BRIEFING', b.id, 'Briefing' || coalesce(nullif(' · ' || b.service, ' · '), ''),
         concat_ws(' · ', 'Specials: ' || nullif(btrim(b.specials), ''), 'Off: ' || nullif(btrim(b.off_menu), ''),
                   'Guests: ' || nullif(btrim(b.guests), ''), 'On: ' || nullif(btrim(b.events), ''),
                   nullif(btrim(b.notes), '')),
         null::timestamptz, 'OPEN'
    from public.briefings b
   where b.org_id = p_org and b.on_date = p_on
     -- A member of the venue, or a member of its staff signed in to the
     -- portal (who is not a member, AGENTS.md §7, but is told the briefing).
     and (p_org in (select public.auth_org_ids()) or exists (select 1 from me))
     and (b.business_unit_id is null
          or not exists (select 1 from me where me.business_unit_id is not null)
          or b.business_unit_id = (select me.business_unit_id from me))

  union all
  select 'PREP', p.id, coalesce(nullif(btrim(p.service), ''), 'Prep plan'),
         format('%s ticked off so far', (select count(*) from public.prep_ticks k where k.plan_id = p.id and k.done)),
         null::timestamptz, 'OPEN'
    from public.production_plans p
   where p.org_id = p_org and p.planned_for = p_on and public.can_read_section('PRODUCTION', p_org)
$$;
