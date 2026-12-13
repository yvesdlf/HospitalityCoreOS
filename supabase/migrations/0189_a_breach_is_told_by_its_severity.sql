-- ---------------------------------------------------------------------------
-- HAC-006: a HACCP breach is graded, and who is told depends on the grade
-- ---------------------------------------------------------------------------
-- Until now a failed check told nobody. The walk-in read 9 °C at six in the
-- morning, the record said so, and it sat in the list until somebody opened
-- the hygiene page. The spec: critical, high, medium and low route
-- differently, and a critical breach reaches the duty manager whatever their
-- quiet hours say (852/2004 Art 5: a CCP out of its limit needs corrective
-- action when it happens, not at the next shift).
--
--   haccp_forms.breach_severity  the grade a breach on this sheet carries.
--                                A CCP sheet starts CRITICAL, any other
--                                MEDIUM; the venue changes it per sheet.
--   haccp_records.severity       stamped from the sheet when the record is a
--                                breach, including one the limits caught
--                                rather than one somebody ticked. Not
--                                lowered afterwards.
--   haccp_alert_routes           per venue, per grade: who is told. Starts
--                                CRITICAL and HIGH to managers (ADMIN),
--                                MEDIUM to chefs, LOW on the record only.
--                                CRITICAL always tells somebody.
--   cooling                      a batch finished as a breach, or a stage
--                                that passes its deadline unread, is
--                                critical: cooling is a CCP in every plan.
--                                The overdue stage is found by a sweep every
--                                five minutes, told once per stage.
--
-- "Duty manager" is the ADMIN audience: there is no rota-aware "who is on
-- now" yet, and a critical breach told to every manager is better than one
-- told to a guess (DECISIONS.md).
-- ---------------------------------------------------------------------------

create type public.haccp_severity as enum ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- ── the grade on the sheet ──────────────────────────────────────────────────

alter table public.haccp_forms add column breach_severity public.haccp_severity;

create or replace function public.haccp_form_default_severity()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  -- A trigger rather than a column default, because the default depends on
  -- is_ccp, and so that a sheet that arrives by import is graded too.
  if new.breach_severity is null then
    new.breach_severity := case when new.is_ccp then 'CRITICAL' else 'MEDIUM' end;
  end if;
  return new;
end $$;

create trigger haccp_forms_default_severity before insert or update on public.haccp_forms
  for each row execute function public.haccp_form_default_severity();

update public.haccp_forms set breach_severity = case when is_ccp then 'CRITICAL'::public.haccp_severity
                                                     else 'MEDIUM'::public.haccp_severity end
 where breach_severity is null;
alter table public.haccp_forms alter column breach_severity set not null;

-- ── the grade on the record ─────────────────────────────────────────────────

alter table public.haccp_records add column severity public.haccp_severity;

-- "grade" sorts after haccp_records_decide_breach, so a breach the limits
-- caught is a breach by the time it is graded.
create or replace function public.grade_haccp_breach()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'UPDATE' and new.breach is not distinct from old.breach then
    if new.severity is distinct from old.severity then
      raise exception 'The grade of a breach cannot be changed once it is recorded.'
        using errcode = 'check_violation',
              hint = 'Change the sheet''s grade for breaches still to come.';
    end if;
    return new;
  end if;
  new.severity := case when new.breach
                       then (select f.breach_severity from public.haccp_forms f where f.id = new.form_id) end;
  return new;
end $$;
revoke all on function public.grade_haccp_breach() from public, anon, authenticated;

-- Breaches already on file take their sheet's grade as it stands today,
-- before the trigger exists that would refuse the change.
update public.haccp_records r set severity = f.breach_severity
  from public.haccp_forms f where f.id = r.form_id and r.breach and r.severity is null;

create trigger haccp_records_grade_breach before insert or update on public.haccp_records
  for each row execute function public.grade_haccp_breach();

-- ── who is told ─────────────────────────────────────────────────────────────

create table public.haccp_alert_routes (
  org_id         uuid not null references public.organizations(id) on delete cascade,
  severity       public.haccp_severity not null,
  -- Null: on the record and the hygiene page, and nobody is sent anything.
  audience_role  public.org_role,
  note           text,
  updated_at     timestamptz not null default now(),
  primary key (org_id, severity),
  constraint haccp_alert_routes_critical_tells_somebody
    check (severity <> 'CRITICAL' or audience_role is not null)
);

alter table public.haccp_alert_routes enable row level security;
revoke all on public.haccp_alert_routes from anon, authenticated;
grant select on public.haccp_alert_routes to authenticated;
grant update (audience_role, note) on public.haccp_alert_routes to authenticated;
create policy haccp_alert_routes_read on public.haccp_alert_routes for select to authenticated
  using (org_id in (select public.auth_org_ids()));
create policy haccp_alert_routes_update on public.haccp_alert_routes for update to authenticated
  using (public.auth_is_admin(org_id)) with check (public.auth_is_admin(org_id));

create or replace function public.touch_haccp_alert_route()
returns trigger language plpgsql set search_path to '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger haccp_alert_routes_touch before update on public.haccp_alert_routes
  for each row execute function public.touch_haccp_alert_route();

create or replace function public.seed_haccp_alert_routes(p_org uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into public.haccp_alert_routes (org_id, severity, audience_role, note) values
    (p_org, 'CRITICAL', 'ADMIN', 'A CCP out of its limit. Reaches the managers through quiet hours.'),
    (p_org, 'HIGH',     'ADMIN', null),
    (p_org, 'MEDIUM',   'CHEF',  null),
    (p_org, 'LOW',      null,    'On the record and the hygiene page only.')
  on conflict (org_id, severity) do nothing;
  insert into public.notification_kind_rules (org_id, kind, always_deliver, note) values
    (p_org, 'HACCP_CRITICAL', true, 'A critical HACCP breach. Waiting until morning is the failure.'),
    (p_org, 'HACCP_BREACH', false, null)
  on conflict (org_id, kind) do nothing;
end $$;
revoke all on function public.seed_haccp_alert_routes(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
select coalesce(max(ordinal), 0) + 1, 'seed_haccp_alert_routes',
       'Who is told about a HACCP breach of each grade (0189)'
  from public.organization_seeders
on conflict (function_name) do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_haccp_alert_routes(o.id);
  end loop;
end $$;

insert into public.notification_kind_sections (kind, section, note) values
  ('HACCP_CRITICAL', 'HYGIENE', 'A HACCP breach (0189).'),
  ('HACCP_BREACH', 'HYGIENE', 'A HACCP breach (0189).');

/*
 * One place that turns a grade into a notice, for the sheets and for
 * cooling, so the two cannot route differently.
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
begin
  select r.audience_role into who from public.haccp_alert_routes r
   where r.org_id = p_org and r.severity = p_severity;
  if who is null then
    return;
  end if;
  perform public.notify(
    p_org,
    case when p_severity = 'CRITICAL' then 'HACCP_CRITICAL' else 'HACCP_BREACH' end::public.notification_kind,
    initcap(p_severity::text) || ' breach: ' || p_what
      || coalesce(' — ' || nullif(btrim(p_detail), ''), ''),
    p_body, who, null, p_entity_type, p_entity_id);
end $$;
revoke all on function public.tell_haccp_breach(uuid, public.haccp_severity, text, text, text, text, uuid)
  from public, anon, authenticated;

create or replace function public.haccp_breach_notice()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  title text;
begin
  if not new.breach or new.severity is null or (tg_op = 'UPDATE' and old.breach) then
    return null;
  end if;
  select f.title into title from public.haccp_forms f where f.id = new.form_id;
  perform public.tell_haccp_breach(
    new.org_id, new.severity, coalesce(title, 'a HACCP sheet'), new.breach_detail,
    concat_ws(E'\n',
      'Recorded by ' || coalesce(new.completed_by_email, 'unknown')
        || coalesce(' at ' || nullif(btrim(new.location), ''), '') || ' for ' || new.covers_date || '.',
      'Done about it: ' || coalesce(nullif(btrim(new.corrective_action), ''), 'nothing recorded') || '.',
      'It needs countersigning by somebody else.'),
    'haccp_records', new.id);
  return null;
end $$;
revoke all on function public.haccp_breach_notice() from public, anon, authenticated;

create trigger haccp_records_breach_notice after insert or update on public.haccp_records
  for each row execute function public.haccp_breach_notice();

-- ── cooling ─────────────────────────────────────────────────────────────────

create or replace function public.cooling_breach_notice()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not new.breach or old.breach then
    return null;
  end if;
  perform public.tell_haccp_breach(
    new.org_id, 'CRITICAL', 'cooling ' || new.product_description, new.breach_detail,
    'Done about it: ' || coalesce(nullif(btrim(new.corrective_action), ''), 'nothing recorded') || '.',
    'cooling_logs', new.id);
  return null;
end $$;
revoke all on function public.cooling_breach_notice() from public, anon, authenticated;

create trigger cooling_logs_breach_notice after update on public.cooling_logs
  for each row execute function public.cooling_breach_notice();

/*
 * A stage that passes its deadline unread is a breach (0185) that nobody has
 * written yet: the batch is still open, so no trigger fires until somebody
 * finishes it, which is exactly the person who is not looking. Told once per
 * batch per stage.
 */
create table public.cooling_overdue_told (
  cooling_log_id  uuid not null references public.cooling_logs(id) on delete cascade,
  stage           public.cooling_stage not null,
  told_at         timestamptz not null default now(),
  primary key (cooling_log_id, stage)
);
alter table public.cooling_overdue_told enable row level security;
revoke all on public.cooling_overdue_told from anon, authenticated;

create or replace function public.chase_overdue_cooling()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  s record;
  n integer := 0;
begin
  for s in
    select c.* from public.cooling_status c
     where c.overdue
       and not exists (select 1 from public.cooling_overdue_told t
                        where t.cooling_log_id = c.cooling_log_id and t.stage = c.next_stage)
  loop
    insert into public.cooling_overdue_told (cooling_log_id, stage) values (s.cooling_log_id, s.next_stage);
    perform public.tell_haccp_breach(
      s.org_id, 'CRITICAL', 'cooling ' || s.product_description,
      format('the %s reading was due at %s and has not been taken',
             case s.next_stage when 'TWO_HOUR' then 'two-hour' else 'six-hour' end,
             to_char(s.next_due_at at time zone coalesce((select o.timezone from public.organizations o where o.id = s.org_id), 'UTC'),
                     'HH24:MI')),
      'Take the reading now. If it is over the limit, the batch is reheated or discarded, and that is recorded when it is finished.',
      'cooling_logs', s.cooling_log_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.chase_overdue_cooling() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('chase-overdue-cooling');
exception when others then
  null;   -- Not scheduled yet, the normal case on a fresh database.
end $$;
select cron.schedule('chase-overdue-cooling', '*/5 * * * *',
  $job$ select public.chase_overdue_cooling() $job$);
