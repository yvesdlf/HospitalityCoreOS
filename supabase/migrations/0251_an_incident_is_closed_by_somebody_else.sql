-- ---------------------------------------------------------------------------
-- INC-004: an incident is closed through approval, and withdrawn with a reason
-- ---------------------------------------------------------------------------
-- Visibility by type has been the policy since 0104: injury and illness
-- (GDPR Art 9 health data) read as People or by the person concerned; the
-- rest as Hygiene or Administration. What was missing is the close-out.
-- Until now whoever wrote the action could also close the incident, so the
-- person who caused a problem could record what they did about it and
-- declare it finished.
--
-- Now a close is asked for and decided by somebody else, using the
-- approval engine's own policy table: approval_policies rows with document
-- type INCIDENT say which role may approve, by severity (LOW 0 .. CRITICAL
-- 3 in min_amount). By default a chef may close a low or moderate incident
-- and an administrator a serious or critical one. The approver may be
-- neither the person who asked for the close nor the incident's owner
-- (AGENTS.md §5).
--
-- The decisions are a ledger (AGENTS.md §4): requested, approved, rejected,
-- each with who, their role, and when, never updated or deleted. A rejection
-- says why and sends the incident back to investigating. The approval
-- engine's own approval_events table is not used because it is Purchasing's:
-- its read policy and section guard would show incidents to buyers and
-- refuse a head chef.
--
-- The whole flow is one insert into incident_close_decisions; its trigger
-- (definer) moves the incident. A direct update to CLOSED from the API is
-- refused.
--
-- Data model change (incident_close_decisions, incidents.close_requested_*):
-- awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

alter table public.incidents
  add column if not exists close_requested_by uuid references auth.users(id) on delete set null,
  add column if not exists close_requested_by_email text,
  add column if not exists close_requested_at timestamptz;

create or replace function public.incident_severity_rank(p public.incident_severity)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p when 'LOW' then 0 when 'MODERATE' then 1 when 'SERIOUS' then 2 when 'CRITICAL' then 3 end;
$$;

create table if not exists public.incident_close_decisions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  decision text not null check (decision in ('REQUESTED', 'APPROVED', 'REJECTED')),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_role public.org_role,
  note text,
  -- clock_timestamp, not now(): a request, a rejection and a second request
  -- can share a transaction, and the ledger has to say in which order.
  occurred_at timestamptz not null default clock_timestamp()
);
create index if not exists idx_incident_close_decisions on public.incident_close_decisions (incident_id, occurred_at);

alter table public.incident_close_decisions enable row level security;
-- Seen by whoever can see the incident: the EXISTS runs under incidents' own
-- policy, so an injury's close-out is as private as the injury.
create policy incident_close_decisions_read on public.incident_close_decisions for select to authenticated
  using (exists (select 1 from public.incidents i where i.id = incident_id));
create policy incident_close_decisions_insert on public.incident_close_decisions for insert to authenticated
  with check (exists (select 1 from public.incidents i where i.id = incident_id)
              and public.can_write_section('HYGIENE', org_id));
grant select, insert on public.incident_close_decisions to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('incident_close_decisions', null, 'read as the incident it belongs to is — see incidents')
on conflict (table_name) do nothing;

create or replace function public.decide_incident_close()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inc public.incidents;
  owner_user uuid;
  needed public.org_role;
  rank_of jsonb := '{"VIEWER":0,"CHEF":1,"ADMIN":2,"OWNER":3}'::jsonb;
begin
  select * into inc from public.incidents where id = new.incident_id for update;
  if inc.id is null then
    raise exception 'incident not found' using errcode = 'P0002';
  end if;
  new.org_id := inc.org_id;
  new.actor_id := auth.uid();
  new.actor_email := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  if new.actor_id is null then
    raise exception 'a close-out decision is made by a signed-in person';
  end if;
  select m.role into new.actor_role from public.organization_members m
   where m.organization_id = inc.org_id and m.user_id = new.actor_id;
  if new.actor_role is null then
    raise exception 'you are not a member of this venue' using errcode = '42501';
  end if;
  new.note := nullif(btrim(coalesce(new.note, '')), '');

  if new.decision = 'REQUESTED' then
    if inc.status not in ('OPEN', 'INVESTIGATING') then
      raise exception 'only an open incident can be put forward for closing; this one is %', lower(inc.status::text);
    end if;
    if inc.owner_employee_id is null or btrim(coalesce(inc.action_taken, '')) = '' then
      raise exception 'name an owner and say what was done before asking to close it';
    end if;
    update public.incidents
       set status = 'ACTIONED', close_requested_by = new.actor_id,
           close_requested_by_email = new.actor_email, close_requested_at = now()
     where id = inc.id;
    return new;
  end if;

  if inc.status <> 'ACTIONED' then
    raise exception 'nobody has asked to close this incident' using errcode = '22023';
  end if;
  if new.actor_id = inc.close_requested_by
     or (new.actor_email is not null and new.actor_email = lower(coalesce(inc.close_requested_by_email, ''))) then
    raise exception 'the person who asked to close it cannot decide it'
      using hint = 'Somebody else closes it, so the record is checked by a second person.';
  end if;
  select e.user_id into owner_user from public.employees e where e.id = inc.owner_employee_id;
  if owner_user is not null and owner_user = new.actor_id then
    raise exception 'the owner of the follow-up cannot close their own incident';
  end if;

  if new.decision = 'REJECTED' then
    if new.note is null then
      raise exception 'say why it is not ready to close';
    end if;
    update public.incidents set status = 'INVESTIGATING' where id = inc.id;
    return new;
  end if;

  select p.required_role into needed from public.approval_policies p
   where p.org_id = inc.org_id and p.document_type = 'INCIDENT'
     and p.min_amount <= public.incident_severity_rank(inc.severity)
   order by p.min_amount desc limit 1;
  if needed is not null and (rank_of ->> new.actor_role::text)::int < (rank_of ->> needed::text)::int then
    raise exception 'closing a % incident needs the % role', lower(inc.severity::text), needed
      using hint = 'Set by the venue''s approval policy for incidents.';
  end if;
  update public.incidents set status = 'CLOSED', closed_by_email = new.actor_email, closed_at = now() where id = inc.id;
  return new;
end $$;
revoke all on function public.decide_incident_close() from public, anon, authenticated;
create trigger incident_close_decisions_decide before insert on public.incident_close_decisions
  for each row execute function public.decide_incident_close();

/*
 * The guard on the incident itself. A person's own update may not close it
 * (only the decision above may, running as its definer), and a withdrawal
 * says why. Its own trigger rather than a rewrite of enforce_incident, which
 * sorts after it and still requires an action and an owner on any close.
 */
-- Security invoker on purpose: inside a definer function current_user is the
-- owner, so the "is this a person's own update" test would always say no.
create or replace function public.incident_close_is_decided()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'CLOSED' and old.status is distinct from 'CLOSED'
     and current_user in ('authenticated', 'anon') then
    raise exception 'an incident is closed by approval, not by editing it'
      using hint = 'Ask to close it; somebody else approves.';
  end if;
  if new.status = 'WITHDRAWN' and old.status is distinct from 'WITHDRAWN'
     and btrim(coalesce(new.withdrawn_reason, '')) = '' then
    raise exception 'say why it is being withdrawn';
  end if;
  if old.status in ('CLOSED', 'WITHDRAWN') and new.status is distinct from old.status then
    raise exception 'a % incident stays %', lower(old.status::text), lower(old.status::text);
  end if;
  return new;
end $$;
create trigger incidents_y_close_is_decided before update on public.incidents
  for each row execute function public.incident_close_is_decided();

create or replace function public.seed_incident_approvals(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.approval_policies (org_id, document_type, min_amount, required_role)
  values (p_org, 'INCIDENT', 0, 'CHEF'), (p_org, 'INCIDENT', 2, 'ADMIN')
  on conflict do nothing;
end;
$$;
revoke execute on function public.seed_incident_approvals(uuid) from public, anon, authenticated;
insert into public.organization_seeders (ordinal, function_name, note)
values (105, 'seed_incident_approvals', 'Who closes an incident, by severity. 0251.')
on conflict do nothing;
do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_incident_approvals(o.id);
  end loop;
end $$;
