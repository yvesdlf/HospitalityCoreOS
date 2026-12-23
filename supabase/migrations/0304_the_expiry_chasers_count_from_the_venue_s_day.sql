-- ---------------------------------------------------------------------------
-- The expiry chasers count days from the venue's own date
-- ---------------------------------------------------------------------------
-- The rule since 2026-12-21 (DECISIONS): a date derived from a moment uses
-- the venue's own time zone. 0082 makes current_date right inside an API
-- request, because each request's session is set to the venue's zone. These
-- four run from pg_cron in UTC, so for a venue east of UTC every chase ran
-- with yesterday's date until 00:00 UTC. A certificate expiring tomorrow in
-- Bali read as two days away, and the 7-day notice came a day late.
--
-- Restated from the live definitions, not from their migration texts, with
-- current_date replaced by public.venue_today(org) per row and nothing else
-- changed. The marks in expiry_alerts_sent are keyed on the expiry date and
-- the threshold, not on today, so nothing already sent moves.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.chase_certificate_expiries()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  x record;
  reached integer;
  n integer := 0;
  subj text;
  body text;
begin
  for x in
    select c.id, c.org_id, c.kind, c.expires_on, e.id as employee_id,
           btrim(e.first_name || ' ' || e.last_name) as who
      from public.employee_certifications c
      join public.employees e on e.id = c.employee_id
     where c.expires_on is not null
       and c.expires_on >= public.venue_today(c.org_id)
       and e.employment_status in ('PROBATION', 'ACTIVE', 'NOTICE')
  loop
    reached := case when x.expires_on - public.venue_today(x.org_id) <= 7 then 7
                    when x.expires_on - public.venue_today(x.org_id) <= 30 then 30
                    when x.expires_on - public.venue_today(x.org_id) <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent s
                           where s.subject_type = 'employee_certificate' and s.subject_id = x.id
                             and s.for_date = x.expires_on and s.threshold <= reached);
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select 'employee_certificate', x.id, x.expires_on, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    subj := format('%s: %s runs out in %s days', x.who, x.kind, x.expires_on - public.venue_today(x.org_id));
    body := format('The certificate expires on %s. After that the rota will not accept them for a role that needs it.', x.expires_on);
    perform public.notify(x.org_id, 'CERTIFICATE_EXPIRING', subj, body,
                          'ADMIN'::public.org_role, null, 'employee_certification', x.id);
    perform public.notify_recipients(x.org_id, 'CERTIFICATE_EXPIRING',
      format('Your %s runs out in %s days', x.kind, x.expires_on - public.venue_today(x.org_id)),
      format('It expires on %s. Book the renewal before then.', x.expires_on),
      p_employee => x.employee_id, p_entity_type => 'employee_certification', p_entity_id => x.id);
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.chase_document_expiries()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d record;
  reached integer;
  n integer := 0;
begin
  for d in
    select doc.id, doc.org_id, doc.title, doc.expires_on, a.name as asset_name
      from public.asset_documents doc
      join public.assets a on a.id = doc.asset_id and a.status <> 'DISPOSED'
     where doc.expires_on is not null
       and doc.expires_on >= public.venue_today(doc.org_id)
       -- A renewal uploaded beside it answers it.
       and not exists (select 1 from public.asset_documents later
                        where later.asset_id = doc.asset_id and later.kind = doc.kind
                          and later.id <> doc.id and later.expires_on > doc.expires_on)
  loop
    reached := case when d.expires_on - public.venue_today(d.org_id) <= 7 then 7
                    when d.expires_on - public.venue_today(d.org_id) <= 30 then 30
                    when d.expires_on - public.venue_today(d.org_id) <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent s
                           where s.subject_type = 'asset_document' and s.subject_id = d.id
                             and s.for_date = d.expires_on and s.threshold <= reached);
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select 'asset_document', d.id, d.expires_on, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    perform public.notify(
      d.org_id, 'DOCUMENT_EXPIRING'::public.notification_kind,
      format('%s for %s expires in %s days', d.title, d.asset_name, d.expires_on - public.venue_today(d.org_id)),
      format('It runs out on %s. Book the renewal, then upload the new one to the asset.', d.expires_on),
      'ADMIN'::public.org_role, null, 'asset_documents', d.id);
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.chase_expiries()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  x record;
  reached integer;
  n integer := 0;
begin
  for x in
    select 'asset_warranty'::text as kind, a.id, a.org_id, a.warranty_until as on_date, a.name as what
      from public.assets a
     where a.warranty_until is not null and a.status <> 'DISPOSED'
    union all
    select 'contract_end', c.id, c.org_id, c.ends_on, c.title
      from public.contracts c
     where c.ends_on is not null and c.status in ('ACTIVE', 'EXPIRING')
    union all
    select 'contract_notice', c.id, c.org_id, c.notice_by, c.title
      from public.contracts c
     where c.notice_by is not null and c.auto_renews and c.status in ('ACTIVE', 'EXPIRING')
  loop
    -- Past dates tell nobody: the moment has gone, and the lists show it.
    continue when x.on_date < public.venue_today(x.org_id);
    reached := case when x.on_date - public.venue_today(x.org_id) <= 7 then 7
                    when x.on_date - public.venue_today(x.org_id) <= 30 then 30
                    when x.on_date - public.venue_today(x.org_id) <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent s
                           where s.subject_type = x.kind and s.subject_id = x.id
                             and s.for_date = x.on_date and s.threshold <= reached);
    -- This threshold and every wider one: a notice at 7 days stands for the
    -- 30- and 90-day ones that were never sent.
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select x.kind, x.id, x.on_date, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    perform public.notify(
      x.org_id,
      case when x.kind = 'asset_warranty' then 'WARRANTY_EXPIRING' else 'CONTRACT_EXPIRING' end::public.notification_kind,
      case x.kind
        when 'asset_warranty' then format('Warranty on %s ends in %s days', x.what, x.on_date - public.venue_today(x.org_id))
        when 'contract_end'   then format('%s ends in %s days', x.what, x.on_date - public.venue_today(x.org_id))
        else format('Give notice on %s within %s days or it renews', x.what, x.on_date - public.venue_today(x.org_id)) end,
      case x.kind
        when 'asset_warranty' then format('The warranty runs out on %s. Raise any claim before then.', x.on_date)
        when 'contract_end'   then format('The contract ends on %s.', x.on_date)
        else format('The notice date is %s. After it, the contract renews by itself.', x.on_date) end,
      'OWNER'::public.org_role,
      null,
      case when x.kind = 'asset_warranty' then 'assets' else 'contracts' end,
      x.id);
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.chase_record_document_expiries()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d record;
  reached integer;
  n integer := 0;
begin
  for d in
    select doc.id, doc.org_id, doc.title, doc.expires_on, doc.parent_type,
           coalesce(s.name, p.name, r.name) as parent_name
      from public.documents doc
      left join public.suppliers s on doc.parent_type = 'SUPPLIER' and s.id = doc.parent_id
      left join public.products p on doc.parent_type = 'PRODUCT' and p.id = doc.parent_id
      left join public.recipes r on doc.parent_type = 'RECIPE' and r.id = doc.parent_id
     where doc.expires_on is not null
       and doc.expires_on >= public.venue_today(doc.org_id)
       and not exists (select 1 from public.documents later
                        where later.parent_type = doc.parent_type and later.parent_id = doc.parent_id
                          and later.kind = doc.kind and later.id <> doc.id and later.expires_on > doc.expires_on)
  loop
    reached := case when d.expires_on - public.venue_today(d.org_id) <= 7 then 7
                    when d.expires_on - public.venue_today(d.org_id) <= 30 then 30
                    when d.expires_on - public.venue_today(d.org_id) <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent x
                           where x.subject_type = 'record_document' and x.subject_id = d.id
                             and x.for_date = d.expires_on and x.threshold <= reached);
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select 'record_document', d.id, d.expires_on, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    perform public.notify(
      d.org_id,
      (case when d.parent_type = 'SUPPLIER' then 'SUPPLIER_DOCUMENT_EXPIRING' else 'CATALOGUE_DOCUMENT_EXPIRING' end)::public.notification_kind,
      format('%s for %s expires in %s days', d.title, coalesce(d.parent_name, 'a record'), d.expires_on - public.venue_today(d.org_id)),
      format('It runs out on %s. Ask for the renewal, then file the new one beside it.', d.expires_on),
      null, null, 'documents', d.id);
    n := n + 1;
  end loop;
  return n;
end $function$;
