-- ---------------------------------------------------------------------------
-- IAM-006: an invitation is sent and withdrawn through server functions,
-- with a reason, and logged like any other access change
-- ---------------------------------------------------------------------------
-- 0158 put role changes and removals behind functions that carry a reason
-- and logged them. Invitations were left as they were: Settings inserted a
-- row into organization_invitations directly, RLS and 0081's guard decided
-- whether that was allowed, and nothing recorded it. 0057 already calls an
-- invitation an access grant — it is the key a stranger uses to become a
-- member — so it belongs in the same log, for the same reason.
--
-- The client also wrote invited_by and invited_by_email itself. Nothing
-- checked them, so an admin could send an invitation that said it came from
-- the owner. The inviter is now stamped by the database from the signed-in
-- user, whatever the client sent.
--
-- A signed-in user's direct insert, withdrawal or delete with no reason is
-- refused, which is what makes invite_member and revoke_invitation the way
-- in. hcos.change_reason can be set only inside a database function:
-- PostgREST exposes the public schema, not pg_catalog's set_config, and a
-- setting made in one request does not survive to the next. Accepting an
-- invitation (0081) is the invitee's own act and needs no reason; it is
-- logged as JOINED by 0158 when the membership is created.
-- ---------------------------------------------------------------------------

alter table public.permission_changes alter column subject_user_id drop not null;
alter table public.permission_changes add column subject_email text;
alter table public.permission_changes drop constraint permission_changes_change_check;
alter table public.permission_changes add constraint permission_changes_change_check
  check (change in ('JOINED', 'ROLE', 'REMOVED', 'GRANT', 'REVOKE', 'INVITED', 'UNINVITED'));
-- A member's change names the member; an invitation names an address that
-- may not have an account yet. One or the other, never neither.
alter table public.permission_changes add constraint permission_changes_names_somebody
  check (subject_user_id is not null or subject_email is not null);

/*
 * Before the write: the inviter is whoever is signed in, and a person's
 * invitation, withdrawal or deletion needs a reason. Anything else — the
 * invitee accepting (0081), a migration or fixture with nobody signed in —
 * passes, and 0081's guard still decides whether it is allowed.
 */
create or replace function public.invitation_needs_reason()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    new.invited_by := auth.uid();
    new.invited_by_email := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  end if;
  if (tg_op in ('INSERT', 'DELETE')
      or (tg_op = 'UPDATE' and old.revoked_at is null and new.revoked_at is not null))
     and public.current_change_reason() is null
     and exists (select 1 from public.organizations o
                  where o.id = coalesce(new.organization_id, old.organization_id)) then
    raise exception 'say why: an invitation gives somebody a way in, so it needs a reason'
      using errcode = 'check_violation',
            hint = 'Use invite_member or revoke_invitation with a reason.';
  end if;
  return coalesce(new, old);
end $$;

create trigger organization_invitations_needs_reason
  before insert or update or delete on public.organization_invitations
  for each row execute function public.invitation_needs_reason();

create or replace function public.log_invitation_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  why text := coalesce(public.current_change_reason(), 'system change (no signed-in user)');
  actor_email text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
begin
  if tg_op = 'INSERT' then
    insert into public.permission_changes (org_id, actor_user_id, actor_email, subject_email, change, after_value, reason)
    values (new.organization_id, auth.uid(), actor_email, new.email, 'INVITED', new.role::text, why);
  elsif tg_op = 'UPDATE' and old.revoked_at is null and new.revoked_at is not null then
    insert into public.permission_changes (org_id, actor_user_id, actor_email, subject_email, change, before_value, reason)
    values (new.organization_id, auth.uid(), actor_email, new.email, 'UNINVITED', old.role::text, why);
  elsif tg_op = 'DELETE'
        and old.accepted_at is null and old.revoked_at is null
        and exists (select 1 from public.organizations o where o.id = old.organization_id) then
    -- Deleting an open invitation withdraws it just as surely as revoking it.
    insert into public.permission_changes (org_id, actor_user_id, actor_email, subject_email, change, before_value, reason)
    values (old.organization_id, auth.uid(), actor_email, old.email, 'UNINVITED', old.role::text, why);
  end if;
  return null;
end $$;

create trigger organization_invitations_log_change
  after insert or update or delete on public.organization_invitations
  for each row execute function public.log_invitation_change();

/*
 * Security invoker, as in 0158: the reason is the only thing these add, so
 * RLS (owners and admins invite) and 0081's guard (Administration edit
 * rights; only an owner invites an owner) still decide.
 */
create or replace function public.invite_member(p_email text, p_role public.org_role, p_reason text)
returns uuid language plpgsql set search_path = '' as $$
declare home uuid := public.auth_default_org_id(); made uuid;
begin
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'say why: an invitation needs a reason' using errcode = 'check_violation';
  end if;
  if nullif(btrim(coalesce(p_email, '')), '') is null then
    raise exception 'an invitation needs an email address' using errcode = 'check_violation';
  end if;
  perform set_config('hcos.change_reason', p_reason, true);
  insert into public.organization_invitations (organization_id, email, role)
  values (home, lower(btrim(p_email)), p_role)
  returning id into made;
  perform set_config('hcos.change_reason', '', true);
  return made;
end $$;

create or replace function public.revoke_invitation(p_id uuid, p_reason text)
returns void language plpgsql set search_path = '' as $$
declare n int;
begin
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'say why: withdrawing an invitation needs a reason' using errcode = 'check_violation';
  end if;
  perform set_config('hcos.change_reason', p_reason, true);
  update public.organization_invitations set revoked_at = now()
   where id = p_id and revoked_at is null and accepted_at is null;
  get diagnostics n = row_count;
  perform set_config('hcos.change_reason', '', true);
  if n = 0 then
    raise exception 'that invitation is not open, or you may not withdraw it' using errcode = 'insufficient_privilege';
  end if;
end $$;

revoke execute on function public.invite_member(text, public.org_role, text),
  public.revoke_invitation(uuid, text),
  public.invitation_needs_reason(), public.log_invitation_change()
  from public, anon;
grant execute on function public.invite_member(text, public.org_role, text),
  public.revoke_invitation(uuid, text)
  to authenticated;
