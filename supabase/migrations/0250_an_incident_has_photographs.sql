-- ---------------------------------------------------------------------------
-- INC-003: photographs on an incident
-- ---------------------------------------------------------------------------
-- The incident log (0104) has had types, severity and a follow-up owner
-- since it was built, and no screen. This adds the one thing its acceptance
-- names that the table could not hold: photographs, of the spill, the label,
-- the damaged door.
--
-- A photograph is seen by exactly whoever can see the incident: the parent
-- check is an EXISTS on incidents run as the caller, so an injury's photos
-- stay behind People (or the person it happened to) like the injury itself
-- (0104's policy). Adding one needs Hygiene write, the section the incident
-- table is guarded by.
--
-- Kept six years: an incident is the record a claim is answered with, and
-- six years is the general limitation period for a claim in contract or
-- tort (Limitation Act 1980 ss 2, 5; personal injury is three years from
-- knowledge, s 11, which six years covers in the ordinary case). A venue
-- may change it.
-- ---------------------------------------------------------------------------

create or replace function public.can_see_attachment(p_type text, p_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    case p_type
      when 'WORK_ORDER'     then exists (select 1 from public.work_orders w where w.id = p_id)
      when 'HACCP_RECORD'   then exists (select 1 from public.haccp_records h where h.id = p_id)
      when 'STOCK_MOVEMENT' then exists (select 1 from public.stock_movements m where m.id = p_id)
      when 'REQUEST'        then exists (select 1 from public.requests r where r.id = p_id)
      when 'GOODS_RECEIPT'  then exists (select 1 from public.goods_receipts g where g.id = p_id)
      when 'CHECKLIST_RUN'  then exists (select 1 from public.checklist_runs c where c.id = p_id)
      when 'INCIDENT'       then exists (select 1 from public.incidents i where i.id = p_id)
    end, false);
$$;

create or replace function public.attachment_parent_org(p_type text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'WORK_ORDER'     then (select w.org_id from public.work_orders w where w.id = p_id)
    when 'HACCP_RECORD'   then (select h.org_id from public.haccp_records h where h.id = p_id)
    when 'STOCK_MOVEMENT' then (select m.org_id from public.stock_movements m where m.id = p_id)
    when 'REQUEST'        then (select r.org_id from public.requests r where r.id = p_id)
    when 'GOODS_RECEIPT'  then (select g.org_id from public.goods_receipts g where g.id = p_id)
    when 'CHECKLIST_RUN'  then (select c.org_id from public.checklist_runs c where c.id = p_id)
    when 'INCIDENT'       then (select i.org_id from public.incidents i where i.id = p_id)
  end;
$$;

create or replace function public.attachment_parent_section(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type
    when 'WORK_ORDER'     then 'MAINTENANCE'
    when 'HACCP_RECORD'   then 'HYGIENE'
    when 'STOCK_MOVEMENT' then 'INVENTORY'
    when 'REQUEST'        then 'REQUESTS'
    when 'GOODS_RECEIPT'  then 'PURCHASING'
    when 'CHECKLIST_RUN'  then 'HYGIENE'
    when 'INCIDENT'       then 'HYGIENE'
  end;
$$;

create or replace function public.seed_incident_media(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.attachment_retention (org_id, parent_type, kind, keep_days)
  values (p_org, 'INCIDENT', 'IMAGE', 2190),
         (p_org, 'INCIDENT', 'VIDEO', 2190)
  on conflict (org_id, parent_type, kind) do nothing;
end;
$$;
revoke execute on function public.seed_incident_media(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
values (104, 'seed_incident_media', 'Retention for incident photographs, six years. 0250.')
on conflict do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_incident_media(o.id);
  end loop;
end $$;
