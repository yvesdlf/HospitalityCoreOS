-- ---------------------------------------------------------------------------
-- PPL-001: a staff certificate that is about to lapse is chased
-- ---------------------------------------------------------------------------
-- CERTIFICATE_EXPIRING has been a notification kind since 0027, with its own
-- preference row (0105), and nothing has ever sent it. The People screen
-- worked out which certificates were lapsing each time somebody looked, so a
-- food handler's certificate (852/2004 Annex II Ch XII) or a work permit ran
-- out unless somebody happened to open the tab that week. Meanwhile the rota
-- refuses an uncertified person on the day itself (0026), which is the latest
-- possible moment to find out.
--
-- chase_certificate_expiries() runs each morning, after the other chasers,
-- on the same 90/30/7-day thresholds and the same expiry_alerts_sent ledger.
-- A notice at 7 days stands for the wider ones never sent. It tells:
--   the venue's ADMINs, under PEOPLE, since they renew or reroster;
--   the person, through the staff portal (0211), because it is usually
--   theirs to book the course or the visa appointment.
-- People who have left are not chased, and nor are dates already past: the
-- list shows those and the rota refuses them.
--
-- The restricted fields half of PPL-001 was already in place:
-- employee_private (0041) holds birth date, national ID, tax ID, bank
-- account and emergency contact, readable by the person and by OWNER/ADMIN
-- with People access. Tests 23, 26 and 29 cover it.
-- ---------------------------------------------------------------------------

alter table public.expiry_alerts_sent drop constraint expiry_alerts_sent_subject_type_check;
alter table public.expiry_alerts_sent add constraint expiry_alerts_sent_subject_type_check
  check (subject_type in ('asset_warranty', 'contract_end', 'contract_notice', 'asset_document',
                          'record_document', 'employee_certificate'));

create or replace function public.chase_certificate_expiries()
returns integer language plpgsql security definer set search_path = '' as $$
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
       and c.expires_on >= current_date
       and e.employment_status in ('PROBATION', 'ACTIVE', 'NOTICE')
  loop
    reached := case when x.expires_on - current_date <= 7 then 7
                    when x.expires_on - current_date <= 30 then 30
                    when x.expires_on - current_date <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent s
                           where s.subject_type = 'employee_certificate' and s.subject_id = x.id
                             and s.for_date = x.expires_on and s.threshold <= reached);
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select 'employee_certificate', x.id, x.expires_on, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    subj := format('%s: %s runs out in %s days', x.who, x.kind, x.expires_on - current_date);
    body := format('The certificate expires on %s. After that the rota will not accept them for a role that needs it.', x.expires_on);
    perform public.notify(x.org_id, 'CERTIFICATE_EXPIRING', subj, body,
                          'ADMIN'::public.org_role, null, 'employee_certification', x.id);
    perform public.notify_recipients(x.org_id, 'CERTIFICATE_EXPIRING',
      format('Your %s runs out in %s days', x.kind, x.expires_on - current_date),
      format('It expires on %s. Book the renewal before then.', x.expires_on),
      p_employee => x.employee_id, p_entity_type => 'employee_certification', p_entity_id => x.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.chase_certificate_expiries() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('chase-certificate-expiries');
exception when others then
  null;
end $$;
select cron.schedule('chase-certificate-expiries', '30 6 * * *', $job$ select public.chase_certificate_expiries() $job$);
