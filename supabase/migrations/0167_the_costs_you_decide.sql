-- ---------------------------------------------------------------------------
-- IAM-003, part 3 · A superior can see whose costing they decide
-- ---------------------------------------------------------------------------
-- 0165 lets the person someone reports to grant them Costs. But the access
-- grid (member_access_grid) is readable only with Administration, and so is
-- member_access itself, so a head chef who is not an administrator could
-- write the grant and had no way to see what any of their team held. The
-- rule existed in the database and nobody could use it from a screen.
--
-- This answers exactly one question for the caller: the people whose Costs
-- grant they may write, and what each holds now. Somebody's direct reports,
-- or, for an owner, every member with an employee record. It reads through
-- the same `direct_superior_of` the guard uses, so the list and the guard
-- cannot disagree about who is whose.
-- ---------------------------------------------------------------------------

create or replace function public.costs_grants_i_decide()
returns table (user_id uuid, employee_id uuid, full_name text, level public.access_level)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select (select auth.uid()) as uid, public.auth_default_org_id() as org
  )
  select e.user_id, e.id,
         btrim(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, '')),
         coalesce((select a.level from public.member_access a
                    where a.org_id = me.org and a.user_id = e.user_id
                      and a.section_code = 'COSTS' and a.business_unit_id is null),
                  'NONE'::public.access_level)
    from me
    join public.employees e on e.org_id = me.org
    join public.organization_members m
      on m.organization_id = me.org and m.user_id = e.user_id
   where e.user_id is not null
     and e.user_id <> me.uid
     -- An owner already reads WRITE everywhere; granting one is meaningless.
     and m.role <> 'OWNER'
     and (public.direct_superior_of(me.org, e.user_id) = me.uid
          or exists (select 1 from public.organization_members o
                      where o.organization_id = me.org and o.user_id = me.uid
                        and o.role = 'OWNER'))
   order by 3;
$$;

revoke all on function public.costs_grants_i_decide() from anon;
grant execute on function public.costs_grants_i_decide() to authenticated;
