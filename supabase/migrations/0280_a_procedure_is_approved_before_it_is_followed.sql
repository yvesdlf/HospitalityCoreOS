-- ---------------------------------------------------------------------------
-- DOC-003: the SOP library. Versions, approval before publishing, and
-- acknowledgements
-- ---------------------------------------------------------------------------
-- An out-of-date procedure taught confidently is worse than none (0034's
-- note on courses). So:
--
--   sops               one procedure: which section owns it, a code, a title,
--                      and whether it is critical (critical ones are read and
--                      acknowledged, SPEC "Critical SOPs need acknowledgement").
--   sop_versions       its text, version by version. Written as a draft,
--                      sent for approval, approved or sent back. An approved
--                      version is never changed again; the next approval
--                      supersedes it, and both stay readable. That is what an
--                      inspector asks for: what the procedure said on a date.
--   sop_acknowledgements  a member's "I have read version N". Staff without
--                      a membership acknowledge through the staff portal,
--                      by the existing staff_documents flow, which an approved
--                      version can be issued into.
--
-- Who may do what, decided on yves's behalf:
--   read:     anyone who can read the owning section.
--   write:    anyone who can write it (drafts only).
--   approve:  for kitchen sections (Recipes, Hygiene, Production, Inventory,
--             Menu, Traceability) the executive chef or deputy, as every other
--             kitchen sign-off (kitchen_approver_ok); for the rest an admin or
--             owner. Never the person who wrote the version (AGENTS §5).
--
-- Data model (sops, sop_versions, sop_acknowledgements): decided on yves's
-- behalf under the 2026-12-18 sign-off of "everything marked needed".
-- ---------------------------------------------------------------------------

create table if not exists public.sops (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  section_code  text not null references public.app_sections (code),
  code          text not null,
  title         text not null,
  critical      boolean not null default false,
  created_at    timestamptz not null default now(),
  created_by    uuid default auth.uid(),
  retired_at    timestamptz,
  constraint sops_code check (btrim(code) <> '' and length(code) <= 20),
  constraint sops_title check (btrim(title) <> '' and length(title) <= 160)
);
create unique index if not exists sops_code_once on public.sops (org_id, lower(code));

create table if not exists public.sop_versions (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  sop_id            uuid not null references public.sops (id) on delete cascade,
  version_no        integer not null,
  body              text not null default '',
  status            text not null default 'DRAFT'
                    check (status in ('DRAFT', 'PENDING', 'APPROVED', 'SUPERSEDED')),
  author_id         uuid default auth.uid(),
  author_email      text default (auth.jwt() ->> 'email'),
  submitted_at      timestamptz,
  decided_by        uuid,
  decided_by_email  text,
  decided_at        timestamptz,
  decision_note     text,
  approved_at       timestamptz,
  staff_document_id uuid references public.staff_documents (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint sop_versions_once unique (sop_id, version_no),
  constraint sop_versions_body check (length(body) <= 50000)
);
-- One draft at a time, so "the next version" is never two competing texts.
create unique index if not exists sop_versions_one_open on public.sop_versions (sop_id)
  where status in ('DRAFT', 'PENDING');

create table if not exists public.sop_acknowledgements (
  version_id       uuid not null references public.sop_versions (id) on delete cascade,
  org_id           uuid not null references public.organizations (id) on delete cascade,
  user_id          uuid not null default auth.uid(),
  user_email       text default (auth.jwt() ->> 'email'),
  acknowledged_at  timestamptz not null default now(),
  primary key (version_id, user_id)
);

alter table public.sops enable row level security;
alter table public.sop_versions enable row level security;
alter table public.sop_acknowledgements enable row level security;
revoke all on public.sops, public.sop_versions, public.sop_acknowledgements from anon, authenticated;
grant select, insert on public.sops to authenticated;
grant update (title, critical, retired_at) on public.sops to authenticated;
grant select, insert on public.sop_versions to authenticated;
grant update (body) on public.sop_versions to authenticated;
grant select, insert on public.sop_acknowledgements to authenticated;

create or replace function public.sop_section(p_sop uuid)
returns text language sql stable security definer set search_path = '' as $$
  select section_code from public.sops where id = p_sop;
$$;

drop policy if exists sops_read on public.sops;
create policy sops_read on public.sops for select to authenticated
  using (public.can_read_section(section_code, org_id));
drop policy if exists sops_insert on public.sops;
create policy sops_insert on public.sops for insert to authenticated
  with check (public.can_write_section(section_code, org_id));
drop policy if exists sops_update on public.sops;
create policy sops_update on public.sops for update to authenticated
  using (public.can_write_section(section_code, org_id))
  with check (public.can_write_section(section_code, org_id));

drop policy if exists sop_versions_read on public.sop_versions;
create policy sop_versions_read on public.sop_versions for select to authenticated
  using (public.can_read_section(public.sop_section(sop_id), org_id));
drop policy if exists sop_versions_insert on public.sop_versions;
create policy sop_versions_insert on public.sop_versions for insert to authenticated
  with check (public.can_write_section(public.sop_section(sop_id), org_id) and status = 'DRAFT');
drop policy if exists sop_versions_update on public.sop_versions;
create policy sop_versions_update on public.sop_versions for update to authenticated
  using (public.can_write_section(public.sop_section(sop_id), org_id) and status = 'DRAFT')
  with check (public.can_write_section(public.sop_section(sop_id), org_id) and status = 'DRAFT');

drop policy if exists sop_acks_read on public.sop_acknowledgements;
create policy sop_acks_read on public.sop_acknowledgements for select to authenticated
  using (user_id = auth.uid()
         or public.can_write_section(public.sop_section((select v.sop_id from public.sop_versions v where v.id = version_id)), org_id));
drop policy if exists sop_acks_insert on public.sop_acknowledgements;
create policy sop_acks_insert on public.sop_acknowledgements for insert to authenticated
  with check (user_id = auth.uid()
              and public.can_read_section(public.sop_section((select v.sop_id from public.sop_versions v where v.id = version_id)), org_id)
              and exists (select 1 from public.sop_versions v where v.id = version_id and v.status = 'APPROVED'));

-- The venue and the version's number are the database's, not the caller's.
create or replace function public.sop_version_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select s.org_id into new.org_id from public.sops s where s.id = new.sop_id;
  select coalesce(max(v.version_no), 0) + 1 into new.version_no from public.sop_versions v where v.sop_id = new.sop_id;
  new.status := 'DRAFT';
  new.author_id := auth.uid();
  new.author_email := auth.jwt() ->> 'email';
  new.submitted_at := null; new.decided_by := null; new.decided_by_email := null;
  new.decided_at := null; new.decision_note := null; new.approved_at := null; new.staff_document_id := null;
  return new;
end $$;
drop trigger if exists sop_versions_defaults on public.sop_versions;
create trigger sop_versions_defaults before insert on public.sop_versions
  for each row execute function public.sop_version_defaults();

create or replace function public.sop_ack_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select v.org_id into new.org_id from public.sop_versions v where v.id = new.version_id;
  new.user_id := auth.uid();
  new.user_email := auth.jwt() ->> 'email';
  new.acknowledged_at := now();
  return new;
end $$;
drop trigger if exists sop_acks_defaults on public.sop_acknowledgements;
create trigger sop_acks_defaults before insert on public.sop_acknowledgements
  for each row execute function public.sop_ack_defaults();


-- A draft's text is the only thing a plain update may change, and only while
-- it is a draft (the policy). Everything else moves through the functions.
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
  if (new.status, new.version_no, new.sop_id, new.org_id, new.author_id, new.approved_at, new.decided_by)
     is distinct from (old.status, old.version_no, old.sop_id, old.org_id, old.author_id, old.approved_at, old.decided_by) then
    raise exception 'only the text of a draft can be edited directly' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists sop_versions_guard on public.sop_versions;
create trigger sop_versions_guard before update on public.sop_versions
  for each row execute function public.sop_version_guard();

create or replace function public.sop_approver_ok(p_sop uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when s.section_code in ('RECIPES', 'HYGIENE', 'PRODUCTION', 'INVENTORY', 'MENU', 'TRACEABILITY')
              then public.kitchen_approver_ok(s.org_id)
              else public.auth_is_admin(s.org_id) end
    from public.sops s where s.id = p_sop;
$$;

-- Who gets told a version is waiting: the same people sop_approver_ok lets in.
create or replace function public.sop_approver_users(p_sop uuid)
returns table (user_id uuid) language sql stable security definer set search_path = '' as $$
  select r.user_id from public.sops s, public.recipe_approver_users(s.org_id) r
   where s.id = p_sop and s.section_code in ('RECIPES', 'HYGIENE', 'PRODUCTION', 'INVENTORY', 'MENU', 'TRACEABILITY')
  union
  select m.user_id from public.sops s join public.organization_members m on m.organization_id = s.org_id
   where s.id = p_sop and s.section_code not in ('RECIPES', 'HYGIENE', 'PRODUCTION', 'INVENTORY', 'MENU', 'TRACEABILITY')
     and m.role in ('ADMIN', 'OWNER');
$$;
revoke all on function public.sop_approver_users(uuid) from public, anon, authenticated;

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
  update public.sop_versions set status = 'PENDING', submitted_at = now() where id = p_version;
  perform set_config('hcos.sop_decision', '', true);
  select * into s from public.sops where id = v.sop_id;
  for a in select distinct u.user_id from public.sop_approver_users(v.sop_id) u where u.user_id is distinct from auth.uid() loop
    insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
    values (v.org_id, 'SOP_SUBMITTED', format('%s v%s is waiting for your approval', s.title, v.version_no),
            format('%s sent version %s of %s (%s) for approval.', coalesce(auth.jwt() ->> 'email', 'Someone'), v.version_no, s.title, s.code),
            'sop', s.id, a.user_id);
  end loop;
end $$;
revoke all on function public.submit_sop_version(uuid) from public, anon;
grant execute on function public.submit_sop_version(uuid) to authenticated;

-- p_approve false sends it back to draft; a reason is then required.
create or replace function public.decide_sop_version(p_version uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v record; s record;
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
  if v.author_id = auth.uid() then
    raise exception 'the person who wrote this version cannot approve it'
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
  if v.author_id is not null and v.author_id is distinct from auth.uid() then
    insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
    values (v.org_id, 'SOP_DECIDED',
            format('%s v%s was %s', s.title, v.version_no, case when p_approve then 'approved' else 'sent back' end),
            format('%s %s version %s of %s.%s', coalesce(auth.jwt() ->> 'email', 'Someone'),
                   case when p_approve then 'approved' else 'sent back' end, v.version_no, s.title,
                   coalesce(' Note: ' || nullif(btrim(coalesce(p_note, '')), ''), '')),
            'sop', s.id, v.author_id);
  end if;
end $$;
revoke all on function public.decide_sop_version(uuid, boolean, text) from public, anon;
grant execute on function public.decide_sop_version(uuid, boolean, text) to authenticated;

/*
 * Issuing an approved version to staff for acknowledgement is an HR act, as
 * every staff document is (People write, 0041). It reuses that flow, so the
 * portal, the read receipts and "who has not acknowledged" are the same ones.
 */
create or replace function public.issue_sop_to_staff(p_version uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v record; s record; doc uuid;
begin
  select * into v from public.sop_versions where id = p_version;
  if v.id is null or v.status <> 'APPROVED' then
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
revoke all on function public.issue_sop_to_staff(uuid) from public, anon;
grant execute on function public.issue_sop_to_staff(uuid) to authenticated;

insert into public.notification_kind_sections (kind, section, note) values
  ('SOP_SUBMITTED', 'HYGIENE', 'A procedure version is waiting for your approval (0280). Addressed to one person.'),
  ('SOP_DECIDED', 'HYGIENE', 'A procedure version you wrote was approved or sent back (0280). Addressed to one person.')
on conflict (kind) do nothing;
