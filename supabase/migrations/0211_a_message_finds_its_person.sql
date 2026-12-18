-- ---------------------------------------------------------------------------
-- NOT-001: a notification is addressed to a person, a role, or whoever is
-- duty manager now
-- ---------------------------------------------------------------------------
-- notify() (0027) could address a role or a supplier, and the staff portal
-- added an employee (employee_id). Two recipients were missing:
--
--   one member, by user: "your leave was approved" is for the person who
--     asked, not for every chef. audience_user_id names them, and the read
--     and update policies now hide it from every other member;
--   the duty manager: whoever is on a published shift right now in a job
--     role marked is_duty_manager. 0189 sent "duty manager" alerts to every
--     ADMIN because nobody could say who was on; the rota can now.
--     Nobody on duty falls back to ADMIN, as 0189 decided: an alert told to
--     every manager is better than one told to nobody.
--
-- notify_recipients() is the one entry point for all four. It takes exactly
-- one recipient and refuses otherwise, so a caller cannot send to "nobody"
-- by passing nulls. notify() is left as it is: its callers keep working.
--
-- A message to one person is not sent to the venue's shared channels: their
-- default recipient is a group number, and a personal message there is a
-- leak. Those deliveries are recorded as SKIPPED with the reason.
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column if not exists audience_user_id uuid references auth.users(id) on delete cascade;
create index if not exists idx_notifications_user
  on public.notifications(audience_user_id, created_at desc) where audience_user_id is not null;

alter table public.job_roles
  add column if not exists is_duty_manager boolean not null default false;

alter policy notifications_read on public.notifications
  using ((supplier_id is null
          and public.can_read_section(public.notification_section(kind), org_id)
          and (audience_user_id is null or audience_user_id = auth.uid()))
         or (supplier_id is not null and supplier_id = public.auth_supplier_id()));
alter policy notifications_update on public.notifications
  using ((supplier_id is null
          and public.can_read_section(public.notification_section(kind), org_id)
          and (audience_user_id is null or audience_user_id = auth.uid()))
         or (supplier_id is not null and supplier_id = public.auth_supplier_id()));

/** Members on a published shift in a duty-manager role at that moment. */
create or replace function public.duty_managers_on(p_org uuid, p_at timestamptz default now())
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct e.user_id
    from public.shifts s
    join public.job_roles j on j.id = s.job_role_id
    join public.employees e on e.id = s.employee_id
   where s.org_id = p_org
     and s.status = 'PUBLISHED'
     and j.is_duty_manager
     and e.user_id is not null
     and s.starts_at <= p_at and p_at < s.ends_at
     -- Still a member: a manager who has left is not told the walk-in failed.
     and exists (select 1 from public.organization_members m
                  where m.organization_id = p_org and m.user_id = e.user_id);
$$;

create or replace function public.notify_recipients(
  p_org uuid, p_kind public.notification_kind, p_subject text, p_body text,
  p_user uuid default null,
  p_role public.org_role default null,
  p_employee uuid default null,
  p_duty_manager boolean default false,
  p_entity_type text default null, p_entity_id uuid default null
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen int := (p_user is not null)::int + (p_role is not null)::int
              + (p_employee is not null)::int + (coalesce(p_duty_manager, false))::int;
  told int := 0;
  u uuid;
begin
  if chosen <> 1 then
    raise exception 'a notification needs exactly one recipient: a user, a role, an employee or the duty manager (got %)', chosen
      using errcode = '22023';
  end if;

  if p_user is not null then
    if not exists (select 1 from public.organization_members m
                    where m.organization_id = p_org and m.user_id = p_user) then
      raise exception 'that person is not a member of this venue' using errcode = '22023';
    end if;
    insert into public.notifications (org_id, kind, subject, body, audience_user_id, entity_type, entity_id)
    values (p_org, p_kind, p_subject, p_body, p_user, p_entity_type, p_entity_id);
    return 1;
  end if;

  if p_employee is not null then
    insert into public.notifications (org_id, kind, subject, body, employee_id, entity_type, entity_id)
    select p_org, p_kind, p_subject, p_body, e.id, p_entity_type, p_entity_id
      from public.employees e where e.id = p_employee and e.org_id = p_org;
    get diagnostics told = row_count;
    if told = 0 then
      raise exception 'that employee is not at this venue' using errcode = '22023';
    end if;
    return told;
  end if;

  if p_role is not null then
    insert into public.notifications (org_id, kind, subject, body, audience_role, entity_type, entity_id)
    values (p_org, p_kind, p_subject, p_body, p_role, p_entity_type, p_entity_id);
    return 1;
  end if;

  for u in select * from public.duty_managers_on(p_org) loop
    insert into public.notifications (org_id, kind, subject, body, audience_user_id, entity_type, entity_id)
    values (p_org, p_kind, p_subject, p_body, u, p_entity_type, p_entity_id);
    told := told + 1;
  end loop;
  if told = 0 then
    insert into public.notifications (org_id, kind, subject, body, audience_role, entity_type, entity_id)
    values (p_org, p_kind, p_subject, p_body, 'ADMIN', p_entity_type, p_entity_id);
    told := 1;
  end if;
  return told;
end;
$$;

-- Internal, like notify() since 0123: raised by triggers, not by browsers.
revoke execute on function public.notify_recipients(uuid, public.notification_kind, text, text, uuid, public.org_role, uuid, boolean, text, uuid)
  from public, anon, authenticated;
revoke execute on function public.duty_managers_on(uuid, timestamptz) from public, anon, authenticated;

/* A personal message does not go to the venue's group number. */
create or replace function public.message_deliveries_personal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.notifications n
              where n.id = new.notification_id and n.audience_user_id is not null) then
    new.destination := null;
    new.status := 'SKIPPED';
    new.last_error := 'addressed to one person; not sent to a shared channel';
  end if;
  return new;
end;
$$;

drop trigger if exists message_deliveries_personal on public.message_deliveries;
create trigger message_deliveries_personal before insert on public.message_deliveries
  for each row execute function public.message_deliveries_personal();

/*
 * A critical HACCP breach goes to the duty manager on shift (0189 said it
 * would, once the rota could say who that is). Restated whole from 0189,
 * where it is defined once and not since; the only change is the CRITICAL
 * branch when the venue routes it to ADMIN. Nobody on duty still tells every
 * manager, through notify_recipients' fallback.
 */
create or replace function public.tell_haccp_breach(
  p_org uuid, p_severity public.haccp_severity, p_what text, p_detail text,
  p_body text, p_entity_type text, p_entity_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  who public.org_role;
  subject text;
  kind public.notification_kind;
begin
  select r.audience_role into who from public.haccp_alert_routes r
   where r.org_id = p_org and r.severity = p_severity;
  if who is null then
    return;
  end if;
  kind := case when p_severity = 'CRITICAL' then 'HACCP_CRITICAL' else 'HACCP_BREACH' end;
  subject := initcap(p_severity::text) || ' breach: ' || p_what
      || coalesce(' — ' || nullif(btrim(p_detail), ''), '');
  if p_severity = 'CRITICAL' and who = 'ADMIN' then
    perform public.notify_recipients(p_org, kind, subject, p_body,
      p_duty_manager => true, p_entity_type => p_entity_type, p_entity_id => p_entity_id);
  else
    perform public.notify(p_org, kind, subject, p_body, who, null, p_entity_type, p_entity_id);
  end if;
end $$;
revoke all on function public.tell_haccp_breach(uuid, public.haccp_severity, text, text, text, text, uuid)
  from public, anon, authenticated;
