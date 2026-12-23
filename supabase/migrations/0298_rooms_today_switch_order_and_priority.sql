-- ---------------------------------------------------------------------------
-- Housekeeping gaps from Gap Brief Part 2 §1 and §4.1 (HSK-006, -007, -009, -010)
-- ---------------------------------------------------------------------------
-- HSK-006, a per-venue switch (§1: "can be switched off per organization").
--   venue_modules holds it, and every change is kept in venue_module_events.
--   Only an owner flips it. While housekeeping is off, no new cleaning task
--   can be made, so no attendant is sent a room. The data stays, and so do
--   the boards, for anyone who opens them. The screens hide the section.
--   Whether it is also priced separately is yves's call (DECISIONS,
--   2026-12-23); this is only the switch.
--
-- HSK-007, out of order versus out of service (§4.1). A room that cannot be
--   sold because something is broken is out of order. A room held back for a
--   deep clean or a closure is out of service. Both stay the one
--   OUT_OF_SERVICE state that every rule already treats as not sellable, and
--   `out_of_order` says which. Adding an enum value would have meant
--   revisiting every function that lists the states.
--   Leaving OUT_OF_SERVICE clears the flag, so it cannot outlive its state.
--
-- HSK-009 and HSK-010, today's movements and priority (§4.1). Occupancy was
--   already per room (arrival, departure, stayover). Today's guest flags are
--   new: VIP, early arrival, late checkout. They belong to a day, so
--   `guest_flags_on` records the day, and the board shows them only on that
--   day. Yesterday's VIP is not today's.
--   The occupancy stamp used to come from the browser (operations.ts sent
--   occupancy_set_at). A stamp the client sends is a claim, not a record.
--   Both stamps are now made here.
-- ---------------------------------------------------------------------------

-- ── HSK-006 ────────────────────────────────────────────────────────────────
create table if not exists public.venue_modules (
  org_id            uuid not null references public.organizations (id) on delete cascade,
  module            text not null check (module in ('HOUSEKEEPING')),
  enabled           boolean not null,
  changed_by_email  text,
  changed_at        timestamptz not null default now(),
  primary key (org_id, module)
);
alter table public.venue_modules enable row level security;
revoke all on public.venue_modules from anon, authenticated;
grant select on public.venue_modules to authenticated;
drop policy if exists venue_modules_read on public.venue_modules;
create policy venue_modules_read on public.venue_modules for select to authenticated
  using (org_id in (select public.auth_org_ids()));

create table if not exists public.venue_module_events (
  id                bigint generated always as identity primary key,
  org_id            uuid not null references public.organizations (id) on delete cascade,
  module            text not null,
  enabled           boolean not null,
  changed_by_email  text,
  reason            text,
  changed_at        timestamptz not null default now()
);
alter table public.venue_module_events enable row level security;
revoke all on public.venue_module_events from anon, authenticated;
grant select on public.venue_module_events to authenticated;
drop policy if exists venue_module_events_read on public.venue_module_events;
create policy venue_module_events_read on public.venue_module_events for select to authenticated
  using (org_id in (select public.auth_org_ids()));

create or replace function public.refuse_venue_module_event_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'the record of switching a module on or off is append-only';
end $$;
drop trigger if exists zz_venue_module_events_append_only on public.venue_module_events;
create trigger zz_venue_module_events_append_only before update or delete on public.venue_module_events
  for each row execute function public.refuse_venue_module_event_edit();

create or replace function public.module_enabled(p_org uuid, p_module text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select m.enabled from public.venue_modules m where m.org_id = p_org and m.module = p_module), true)
$$;
grant execute on function public.module_enabled(uuid, text) to authenticated;

create or replace function public.set_venue_module(p_org uuid, p_module text, p_enabled boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare who text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
begin
  if not public.auth_is_owner(p_org) then
    raise exception 'only an owner of this venue switches a module on or off' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'say whether the module is on or off' using errcode = '23514';
  end if;
  insert into public.venue_modules (org_id, module, enabled, changed_by_email, changed_at)
  values (p_org, upper(p_module), p_enabled, who, now())
  on conflict (org_id, module) do update
     set enabled = excluded.enabled, changed_by_email = excluded.changed_by_email, changed_at = now();
  insert into public.venue_module_events (org_id, module, enabled, changed_by_email, reason)
  values (p_org, upper(p_module), p_enabled, who, nullif(btrim(coalesce(p_reason, '')), ''));
end $$;
revoke all on function public.set_venue_module(uuid, text, boolean, text) from public, anon;
grant execute on function public.set_venue_module(uuid, text, boolean, text) to authenticated;

create or replace function public.refuse_task_while_housekeeping_off() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not public.module_enabled(new.org_id, 'HOUSEKEEPING') then
    raise exception 'housekeeping is switched off for this venue; an owner switches it back on in Settings'
      using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists housekeeping_tasks_module_on on public.housekeeping_tasks;
create trigger housekeeping_tasks_module_on before insert on public.housekeeping_tasks
  for each row execute function public.refuse_task_while_housekeeping_off();

-- ── HSK-007, -009, -010: on the room ───────────────────────────────────────
alter table public.rooms
  add column if not exists out_of_order boolean not null default false,
  add column if not exists guest_flags text[] not null default '{}',
  add column if not exists guest_flags_on date,
  add column if not exists guest_flags_set_by_email text;

alter table public.rooms drop constraint if exists rooms_guest_flags_known;
alter table public.rooms add constraint rooms_guest_flags_known
  check (guest_flags <@ array['VIP', 'EARLY_ARRIVAL', 'LATE_CHECKOUT']::text[]);

create or replace function public.stamp_room_day() returns trigger
language plpgsql set search_path = '' as $$
declare who text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
begin
  if new.state <> 'OUT_OF_SERVICE' then
    new.out_of_order := false;
  end if;
  if tg_op = 'INSERT' or new.occupancy is distinct from old.occupancy then
    new.occupancy_set_at := now();
    new.occupancy_set_by_email := coalesce(who, new.occupancy_set_by_email);
  elsif new.occupancy_set_at is distinct from old.occupancy_set_at
        or new.occupancy_set_by_email is distinct from old.occupancy_set_by_email then
    -- An unchanged occupancy keeps the stamp it had.
    new.occupancy_set_at := old.occupancy_set_at;
    new.occupancy_set_by_email := old.occupancy_set_by_email;
  end if;
  if tg_op = 'INSERT' or new.guest_flags is distinct from old.guest_flags then
    new.guest_flags := coalesce((select array_agg(distinct f order by f) from unnest(new.guest_flags) f), '{}');
    new.guest_flags_on := case when cardinality(new.guest_flags) > 0 then public.venue_today(new.org_id) end;
    new.guest_flags_set_by_email := coalesce(who, new.guest_flags_set_by_email);
  else
    new.guest_flags_on := old.guest_flags_on;
    new.guest_flags_set_by_email := old.guest_flags_set_by_email;
  end if;
  return new;
end $$;
drop trigger if exists rooms_stamp_day on public.rooms;
create trigger rooms_stamp_day before insert or update on public.rooms
  for each row execute function public.stamp_room_day();

-- The board, with the three new facts appended (a view may only gain columns
-- at the end). Priority sorts nothing here; the screen sorts.
create or replace view public.housekeeping_board with (security_invoker = true) as
 SELECT r.id AS room_id,
    r.org_id,
    r.room_number,
    r.floor,
    r.state,
    r.state_changed_at,
    r.occupancy,
    r.occupancy_set_at,
    r.out_of_service_reason,
    rt.code AS room_type,
    rt.name AS room_type_name,
    l.id AS location_id,
    l.name AS location_name,
    t.id AS task_id,
    t.kind AS task_kind,
    t.status AS task_status,
    t.standard_minutes,
    t.actual_minutes,
    ((e.first_name || ' '::text) || e.last_name) AS attendant,
    ( SELECT count(*) AS count
           FROM work_orders w
          WHERE ((w.location_id = r.location_id) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_open,
    ( SELECT count(*) AS count
           FROM work_orders w
          WHERE ((w.location_id = r.location_id) AND (w.priority = ANY (ARRAY['EMERGENCY'::work_order_priority, 'HIGH'::work_order_priority])) AND (w.status <> ALL (ARRAY['VERIFIED'::work_order_status, 'CANCELLED'::work_order_status])))) AS jobs_blocking,
    r.out_of_order,
    CASE WHEN r.guest_flags_on = venue_today(r.org_id) THEN r.guest_flags ELSE '{}'::text[] END AS guest_flags
   FROM ((((rooms r
     JOIN locations l ON ((l.id = r.location_id)))
     LEFT JOIN room_types rt ON ((rt.id = r.room_type_id)))
     LEFT JOIN housekeeping_tasks t ON (((t.room_id = r.id) AND (t.task_date = venue_today(r.org_id)) AND (t.status <> ALL (ARRAY['CANCELLED'::housekeeping_task_status, 'REJECTED'::housekeeping_task_status])))))
     LEFT JOIN employees e ON ((e.id = t.assigned_to)))
  WHERE (r.org_id IN ( SELECT auth_org_ids() AS auth_org_ids));

select public.agent_guard_all();
