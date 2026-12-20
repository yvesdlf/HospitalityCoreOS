-- ---------------------------------------------------------------------------
-- RCP: the approver hears a dish is waiting, and its author hears the answer
-- ---------------------------------------------------------------------------
-- yves's fix list (20 Dec 2026): a recipe sent for approval told nobody. The
-- approver had no notice and no queue; the person who sent it saw a toast
-- and, later, the status history. Only RECIPE_EDITED existed (0237).
--
-- On every status event:
--   - to PENDING: RECIPE_SUBMITTED to the kitchen's approver and deputy (the
--     same two who may approve it, 0160 / kitchen_approver_ok), or, where the
--     venue has named nobody, to each ADMIN and OWNER, since those are then
--     the ones who can approve. Never to the person who sent it.
--   - out of PENDING: RECIPE_DECIDED to whoever sent it, saying approved or
--     sent back, with the note. Never when they decided it themselves.
-- Each notice is addressed to one person (audience_user_id), so the
-- Recipes-section rule on notifications still applies on top.
--
-- approval_contacts(org) tells the screen who approves, so a person sending a
-- dish can see where it goes, and that nobody is named where nobody is.
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('RECIPE_SUBMITTED', 'RECIPES', 'A recipe is waiting for your approval (0277).'),
  ('RECIPE_DECIDED', 'RECIPES', 'A recipe you sent for approval was approved or sent back (0277).')
on conflict (kind) do nothing;

create or replace function public.recipe_approver_users(p_org uuid)
returns table (user_id uuid, email text, named boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with named as (
    select lower(a.approver_email) as approver, lower(a.deputy_email) as deputy
      from public.department_approvers a join public.departments d on d.id = a.department_id
     where a.org_id = p_org and d.code = 'KITCHEN' and a.approver_email is not null
  )
  select m.user_id, lower(u.email), true
    from named n
    join auth.users u on lower(u.email) in (n.approver, coalesce(n.deputy, ''))
    join public.organization_members m on m.user_id = u.id and m.organization_id = p_org
  union all
  select m.user_id, lower(u.email), false
    from public.organization_members m join auth.users u on u.id = m.user_id
   where m.organization_id = p_org and m.role in ('ADMIN', 'OWNER')
     and not exists (select 1 from named);
$$;
revoke all on function public.recipe_approver_users(uuid) from public, anon, authenticated;

-- Who a dish goes to, for the screen. Emails only, and only to a member who
-- can read Recipes.
create or replace function public.approval_contacts(p_org uuid)
returns table (email text, named boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select r.email, r.named from public.recipe_approver_users(p_org) r
   where public.can_read_section('RECIPES', p_org)
   order by r.email;
$$;
revoke all on function public.approval_contacts(uuid) from public, anon;
grant execute on function public.approval_contacts(uuid) to authenticated;

create or replace function public.recipe_status_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec record;
  who text := coalesce(new.actor_email, auth.jwt() ->> 'email', 'Someone');
  actor uuid := coalesce(new.actor_id, auth.uid());
  submitter uuid;
  a record;
begin
  select id, org_id, name into rec from public.recipes where id = new.recipe_id;
  if rec.id is null then
    return null;
  end if;

  if new.to_status = 'PENDING' and new.from_status is distinct from 'PENDING' then
    for a in select distinct r.user_id from public.recipe_approver_users(rec.org_id) r
              where r.user_id is distinct from actor loop
      insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
      values (rec.org_id, 'RECIPE_SUBMITTED', format('%s is waiting for your approval', rec.name),
              format('%s sent %s for approval.%s', who, rec.name,
                     coalesce(' Note: ' || new.note, '')),
              'recipe', rec.id, a.user_id);
    end loop;
  elsif new.from_status = 'PENDING' and new.to_status <> 'PENDING' then
    select e.actor_id into submitter from public.recipe_status_events e
     where e.recipe_id = new.recipe_id and e.to_status = 'PENDING' and e.id <> new.id
     order by e.created_at desc limit 1;
    if submitter is not null and submitter is distinct from actor then
      insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
      values (rec.org_id, 'RECIPE_DECIDED',
              format('%s was %s', rec.name, case when new.to_status = 'ACTUAL' then 'approved' else 'sent back' end),
              format('%s %s %s.%s', who,
                     case when new.to_status = 'ACTUAL' then 'approved' else 'sent back' end, rec.name,
                     coalesce(' Note: ' || new.note, '')),
              'recipe', rec.id, submitter);
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.recipe_status_notice() from public, anon, authenticated;

drop trigger if exists recipe_status_events_notice on public.recipe_status_events;
create trigger recipe_status_events_notice after insert on public.recipe_status_events
  for each row execute function public.recipe_status_notice();
