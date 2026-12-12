-- ---------------------------------------------------------------------------
-- WSP-008: candidate or staff details go into an invite only with the
-- owner's say-so
-- ---------------------------------------------------------------------------
-- The workspace spec's hard limit: "Candidate or staff personal data is
-- never put in invites without explicit owner authorisation." yves agreed
-- (12 December) to record that sign-off before the invite feature exists,
-- so the feature is gated from its first line.
--
-- A calendar invite leaves the building: it is copied into every invitee's
-- calendar, their provider's, and whoever they forward it to. A candidate's
-- name and the role they applied for, in an invite to a hiring manager's
-- personal calendar, is personal data sent to a processor the venue may
-- never have assessed (GDPR Art 28) and cannot recall.
--
-- So: one row per sign-off, per kind of person (candidates, staff), made by
-- an owner of this venue. It is a record, not a switch: nobody edits it or
-- deletes it, and withdrawing it is a second fact on the same row (who and
-- when). Signing off again after a withdrawal is a new row, so the history
-- of who allowed what, and when, stays readable.
--
-- people_data_in_invites_allowed() is the gate. Anything that builds an
-- invite (WSP-004) calls require_people_data_in_invites() before putting a
-- candidate's or employee's details in it; 118 proves the gate refuses
-- until an owner signs, and refuses again once they withdraw.
-- ---------------------------------------------------------------------------

create table public.people_data_invite_authorisations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  scope text not null check (scope in ('CANDIDATES', 'STAFF')),
  note text,
  granted_by uuid not null default auth.uid(),
  granted_by_email text default (auth.jwt() ->> 'email'),
  granted_at timestamptz not null default now(),
  revoked_by uuid,
  revoked_by_email text,
  revoked_at timestamptz
);

-- One standing sign-off per kind of person; a withdrawn one can be replaced.
create unique index people_data_invite_authorisations_one_standing
  on public.people_data_invite_authorisations (org_id, scope) where revoked_at is null;

/*
 * An owner here, by name of the organisation (AGENTS.md section 1: a check
 * on organization_members that does not name the organisation is wrong).
 * Administrators are deliberately not enough: the spec says owner.
 */
create or replace function public.auth_is_owner(org uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.organization_members m
     where m.user_id = (select auth.uid())
       and m.organization_id = org
       and m.role = 'OWNER');
$$;

/*
 * The row is a record. On insert it is stamped with who signed and when,
 * whatever the caller sent. On update the only change allowed is the
 * withdrawal, once, stamped the same way.
 */
create or replace function public.people_data_authorisation_is_a_record()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'INSERT' then
    new.granted_by := auth.uid();
    new.granted_by_email := nullif(auth.jwt() ->> 'email', '');
    new.granted_at := now();
    new.revoked_by := null;
    new.revoked_by_email := null;
    new.revoked_at := null;
    if new.granted_by is null then
      raise exception 'a sign-off needs a person to have made it'
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  if old.revoked_at is not null then
    raise exception 'this sign-off was withdrawn on %; sign off again rather than reviving it',
      to_char(old.revoked_at, 'YYYY-MM-DD')
      using errcode = 'check_violation';
  end if;
  if (new.id, new.org_id, new.scope, new.note, new.granted_by, new.granted_by_email, new.granted_at)
     is distinct from
     (old.id, old.org_id, old.scope, old.note, old.granted_by, old.granted_by_email, old.granted_at) then
    raise exception 'a sign-off is a record and is not edited; withdraw it and sign off again'
      using errcode = 'check_violation';
  end if;
  if new.revoked_at is null then
    return old;  -- nothing to change
  end if;
  new.revoked_by := auth.uid();
  new.revoked_by_email := nullif(auth.jwt() ->> 'email', '');
  new.revoked_at := now();
  return new;
end $$;

create trigger people_data_invite_authorisations_record
  before insert or update on public.people_data_invite_authorisations
  for each row execute function public.people_data_authorisation_is_a_record();

alter table public.people_data_invite_authorisations enable row level security;

-- People managers can see whether invites may carry people's details.
create policy people_data_invite_authorisations_read on public.people_data_invite_authorisations
  for select to authenticated using (public.can_read_section('PEOPLE', org_id));
create policy people_data_invite_authorisations_insert on public.people_data_invite_authorisations
  for insert to authenticated with check (public.auth_is_owner(org_id));
create policy people_data_invite_authorisations_update on public.people_data_invite_authorisations
  for update to authenticated using (public.auth_is_owner(org_id)) with check (public.auth_is_owner(org_id));
-- No delete policy and no delete grant: the history is the point.
revoke all on public.people_data_invite_authorisations from anon;
grant select, insert, update on public.people_data_invite_authorisations to authenticated;

delete from public.section_read_rules where table_name = 'people_data_invite_authorisations';
insert into public.section_read_rules (table_name, section_code)
values ('people_data_invite_authorisations', 'PEOPLE');

create or replace function public.people_data_in_invites_allowed(p_org uuid, p_scope text)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.people_data_invite_authorisations a
     where a.org_id = p_org and a.scope = p_scope and a.revoked_at is null);
$$;

create or replace function public.require_people_data_in_invites(p_org uuid, p_scope text)
returns void
language plpgsql
stable security definer
set search_path to ''
as $$
begin
  if not public.people_data_in_invites_allowed(p_org, p_scope) then
    raise exception 'An owner of this venue has not allowed % details in invites. An invite can still be sent without them, or an owner can allow it in Settings.',
      case p_scope when 'CANDIDATES' then 'candidates''' else 'staff' end
      using errcode = 'insufficient_privilege';
  end if;
end $$;

grant execute on function public.people_data_in_invites_allowed(uuid, text) to authenticated;
grant execute on function public.require_people_data_in_invites(uuid, text) to authenticated;
