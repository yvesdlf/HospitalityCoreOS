-- ---------------------------------------------------------------------------
-- 0280 follow-ups, found reviewing it before the next ticket
-- ---------------------------------------------------------------------------
-- 1. Segregation of duties had a hole. decide_sop_version refused only the
--    version's author, but any section writer may edit a draft and send it.
--    So an executive chef could send the cook's draft back, rewrite it, send
--    it again and approve it, and the record would say the cook wrote it.
--    Now the last person to change the text and the person who sent it are
--    both recorded, and neither (nor the author) may approve.
-- 2. Issuing to staff copies the text into a staff document, so issuing now
--    also needs read on the procedure's own section, not only People write.
-- 3. The SOP notices were mapped to Hygiene, and notices are visible only to
--    readers of their kind's section. A housekeeping supervisor without
--    Hygiene would never see that their procedure was approved. The notices
--    are addressed to one person, so that person reads them in any venue they
--    belong to.
-- ---------------------------------------------------------------------------

alter table public.sop_versions add column if not exists last_edited_by uuid;
alter table public.sop_versions add column if not exists last_edited_by_email text;
alter table public.sop_versions add column if not exists submitted_by uuid;
alter table public.sop_versions add column if not exists submitted_by_email text;

create or replace function public.sop_version_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('hcos.sop_decision', true) = 'on' then
    new.updated_at := now();
    return new;
  end if;
  if old.status <> 'DRAFT' then
    raise exception 'version % of this procedure is % and cannot be changed', old.version_no, lower(old.status)
      using errcode = 'check_violation', hint = 'Start a new version instead.';
  end if;
  if (new.status, new.version_no, new.sop_id, new.org_id, new.author_id, new.approved_at, new.decided_by,
      new.last_edited_by, new.submitted_by)
     is distinct from (old.status, old.version_no, old.sop_id, old.org_id, old.author_id, old.approved_at, old.decided_by,
      old.last_edited_by, old.submitted_by) then
    raise exception 'only the text of a draft can be edited directly' using errcode = 'check_violation';
  end if;
  if new.body is distinct from old.body then
    new.last_edited_by := auth.uid();
    new.last_edited_by_email := auth.jwt() ->> 'email';
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.sop_version_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select s.org_id into new.org_id from public.sops s where s.id = new.sop_id;
  select coalesce(max(v.version_no), 0) + 1 into new.version_no from public.sop_versions v where v.sop_id = new.sop_id;
  new.status := 'DRAFT';
  new.author_id := auth.uid();
  new.author_email := auth.jwt() ->> 'email';
  new.last_edited_by := auth.uid();
  new.last_edited_by_email := auth.jwt() ->> 'email';
  new.submitted_by := null; new.submitted_by_email := null;
  new.submitted_at := null; new.decided_by := null; new.decided_by_email := null;
  new.decided_at := null; new.decision_note := null; new.approved_at := null; new.staff_document_id := null;
  return new;
end $$;

create or replace function public.submit_sop_version(p_version uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v record; s record; a record;
begin
  select * into v from public.sop_versions where id = p_version;
  if v.id is null or not public.can_write_section(public.sop_section(v.sop_id), v.org_id) then
    raise exception 'that procedure is not here, or you may not change it' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'DRAFT' then
    raise exception 'only a draft can be sent for approval' using errcode = 'check_violation';
  end if;
  if btrim(v.body) = '' then
    raise exception 'write the procedure before sending it for approval' using errcode = 'check_violation';
  end if;
  perform set_config('hcos.sop_decision', 'on', true);
  update public.sop_versions
     set status = 'PENDING', submitted_at = now(), submitted_by = auth.uid(), submitted_by_email = auth.jwt() ->> 'email'
   where id = p_version;
  perform set_config('hcos.sop_decision', '', true);
  select * into s from public.sops where id = v.sop_id;
  -- Not told: anyone who could not approve it anyway because they wrote,
  -- edited or sent it.
  for a in select distinct u.user_id from public.sop_approver_users(v.sop_id) u
            where u.user_id is distinct from auth.uid()
              and u.user_id is distinct from v.author_id
              and u.user_id is distinct from v.last_edited_by loop
    insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
    values (v.org_id, 'SOP_SUBMITTED', format('%s v%s is waiting for your approval', s.title, v.version_no),
            format('%s sent version %s of %s (%s) for approval.', coalesce(auth.jwt() ->> 'email', 'Someone'), v.version_no, s.title, s.code),
            'sop', s.id, a.user_id);
  end loop;
end $$;

create or replace function public.decide_sop_version(p_version uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v record; s record; who uuid;
begin
  select * into v from public.sop_versions where id = p_version;
  if v.id is null or not public.can_read_section(public.sop_section(v.sop_id), v.org_id) then
    raise exception 'that procedure is not here' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'PENDING' then
    raise exception 'this version is not waiting for approval' using errcode = 'check_violation';
  end if;
  if not public.sop_approver_ok(v.sop_id) then
    raise exception 'only the executive chef or deputy (kitchen procedures) or an admin (the rest) approves a procedure'
      using errcode = 'insufficient_privilege';
  end if;
  if auth.uid() in (v.author_id, v.last_edited_by, v.submitted_by) then
    raise exception 'the person who wrote, last edited or sent this version cannot approve it'
      using errcode = 'insufficient_privilege', hint = 'Segregation of duties: ask someone else to approve.';
  end if;
  if not p_approve and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'say what needs changing when sending a version back' using errcode = 'check_violation';
  end if;
  perform set_config('hcos.sop_decision', 'on', true);
  if p_approve then
    update public.sop_versions set status = 'SUPERSEDED'
     where sop_id = v.sop_id and status = 'APPROVED';
    update public.sop_versions
       set status = 'APPROVED', approved_at = now(), decided_at = now(), decided_by = auth.uid(),
           decided_by_email = auth.jwt() ->> 'email', decision_note = nullif(btrim(coalesce(p_note, '')), '')
     where id = p_version;
  else
    update public.sop_versions
       set status = 'DRAFT', decided_at = now(), decided_by = auth.uid(),
           decided_by_email = auth.jwt() ->> 'email', decision_note = btrim(p_note)
     where id = p_version;
  end if;
  perform set_config('hcos.sop_decision', '', true);
  select * into s from public.sops where id = v.sop_id;
  -- The author and whoever sent it both hear the answer.
  for who in select distinct x from unnest(array[v.author_id, v.submitted_by]) x
              where x is not null and x is distinct from auth.uid() loop
    insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
    values (v.org_id, 'SOP_DECIDED',
            format('%s v%s was %s', s.title, v.version_no, case when p_approve then 'approved' else 'sent back' end),
            format('%s %s version %s of %s.%s', coalesce(auth.jwt() ->> 'email', 'Someone'),
                   case when p_approve then 'approved' else 'sent back' end, v.version_no, s.title,
                   coalesce(' Note: ' || nullif(btrim(coalesce(p_note, '')), ''), '')),
            'sop', s.id, who);
  end loop;
end $$;

create or replace function public.issue_sop_to_staff(p_version uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v record; s record; doc uuid;
begin
  select * into v from public.sop_versions where id = p_version;
  if v.id is null or not public.can_read_section(public.sop_section(v.sop_id), v.org_id) then
    raise exception 'that procedure is not here' using errcode = 'insufficient_privilege';
  end if;
  if v.status <> 'APPROVED' then
    raise exception 'only the approved version of a procedure is issued' using errcode = 'check_violation';
  end if;
  if not public.can_write_section('PEOPLE', v.org_id) then
    raise exception 'issuing to staff needs edit access to People' using errcode = 'insufficient_privilege';
  end if;
  if v.staff_document_id is not null then
    return v.staff_document_id;
  end if;
  select * into s from public.sops where id = v.sop_id;
  insert into public.staff_documents (org_id, kind, title, body, requires_acknowledgement, published_at, published_by_email)
  values (v.org_id, 'POLICY', format('%s v%s: %s', s.code, v.version_no, s.title), v.body, true, now(), auth.jwt() ->> 'email')
  returning id into doc;
  insert into public.staff_document_recipients (org_id, document_id, employee_id)
  select v.org_id, doc, e.id from public.employees e
   where e.org_id = v.org_id and e.employment_status::text in ('PROBATION', 'ACTIVE', 'NOTICE')
  on conflict do nothing;
  perform set_config('hcos.sop_decision', 'on', true);
  update public.sop_versions set staff_document_id = doc where id = p_version;
  perform set_config('hcos.sop_decision', '', true);
  return doc;
end $$;

drop policy if exists notifications_sop_addressed on public.notifications;
create policy notifications_sop_addressed on public.notifications for select to authenticated
  using (kind in ('SOP_SUBMITTED', 'SOP_DECIDED') and audience_user_id = auth.uid()
         and org_id in (select public.auth_org_ids()));
drop policy if exists notifications_sop_addressed_update on public.notifications;
create policy notifications_sop_addressed_update on public.notifications for update to authenticated
  using (kind in ('SOP_SUBMITTED', 'SOP_DECIDED') and audience_user_id = auth.uid()
         and org_id in (select public.auth_org_ids()));
