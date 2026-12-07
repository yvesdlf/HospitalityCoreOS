-- ---------------------------------------------------------------------------
-- IAM-005 found it: a VIEWER granted WRITE on Pay could add a pay rate
-- ---------------------------------------------------------------------------
-- VIEWER is read-only. The screen says so (useCanWrite), and the write
-- policies from 0004 on recipes, products, prices and orders check the role.
-- But the access grid takes any level for anybody. Pay's policies (0064) ask
-- only the grid, so an owner who ticked WRITE on Pay for a viewer gave that
-- viewer the power to set wages. supabase/tests/102 showed it: the viewer's
-- row came back "payroll:W".
--
-- The fix belongs in the grid, not in Pay's policy. Every section added from
-- here on would otherwise need to remember the same check, and the next one
-- would not. A viewer's grant is capped at READ when it is written, and a
-- member demoted to VIEWER keeps READ where they had WRITE. A grant above
-- READ for a viewer is refused with a reason a person can act on. A demotion
-- caps silently because it is the system following from the role change. The
-- cap is logged by 0158 with the reason given for that role change.
-- ---------------------------------------------------------------------------

create or replace function public.viewer_grant_is_read_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.level = 'WRITE' and exists (
       select 1 from public.organization_members m
        where m.organization_id = new.org_id and m.user_id = new.user_id and m.role = 'VIEWER') then
    raise exception 'a viewer is read-only: change their role before granting edit rights'
      using errcode = 'check_violation',
            hint = 'Make them a chef or an admin in Settings, then grant the section.';
  end if;
  return new;
end $$;

create trigger member_access_viewer_reads
  before insert or update of level on public.member_access
  for each row execute function public.viewer_grant_is_read_only();

create or replace function public.viewer_keeps_read_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'VIEWER' and old.role is distinct from 'VIEWER' then
    update public.member_access a set level = 'READ'
     where a.org_id = new.organization_id and a.user_id = new.user_id and a.level = 'WRITE';
  end if;
  return null;
end $$;

create trigger organization_members_viewer_reads
  after update of role on public.organization_members
  for each row execute function public.viewer_keeps_read_only();

revoke execute on function public.viewer_grant_is_read_only(), public.viewer_keeps_read_only()
  from public, anon, authenticated;

-- Anything already in that state.
update public.member_access a set level = 'READ'
  from public.organization_members m
 where m.organization_id = a.org_id and m.user_id = a.user_id
   and m.role = 'VIEWER' and a.level = 'WRITE';
