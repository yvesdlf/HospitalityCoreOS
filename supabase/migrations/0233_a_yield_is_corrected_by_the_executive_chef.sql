-- ---------------------------------------------------------------------------
-- A weighed yield can be changed, by the executive chef, and every change is
-- kept with when it was made and by whom
-- ---------------------------------------------------------------------------
-- yves's direction (2026-12-15), answering PR 95's sign-off: "everything
-- should be able to be edited when required, however permission of executive
-- chef is needed and the changes need to be time stamped". 0231 made a yield
-- write-once; this opens it to the executive chef and keeps the history.
--
-- The executive chef is who 0160 already says approves recipes: the person
-- named as approver for the KITCHEN department, or their deputy. A venue that
-- has named nobody falls back to ADMIN or above, as 0160 does, or nothing
-- could be corrected at all. kitchen_approver_ok repeats that rule rather
-- than reading it out of 0160's trigger body; test 160 pins it so the two
-- cannot quietly drift apart.
--
-- The change goes through correct_batch_yield only. Nobody has an update
-- grant on production_yields, and a trigger writes the history on any update
-- that does happen (by the owner of the schema, say), so a change without a
-- dated record of it is not possible from any role the app uses.
-- ---------------------------------------------------------------------------

create or replace function public.kitchen_approver_ok(p_org uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  approver text;
  deputy text;
  caller_role text;
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select lower(a.approver_email), lower(a.deputy_email) into approver, deputy
    from public.department_approvers a
    join public.departments d on d.id = a.department_id
   where a.org_id = p_org and d.code = 'KITCHEN';
  if approver is not null then
    return me <> '' and me in (approver, coalesce(deputy, ''));
  end if;
  select m.role::text into caller_role from public.organization_members m
   where m.organization_id = p_org and m.user_id = auth.uid();
  -- Not a member at all is a no, not a null that a caller might read as anything.
  return coalesce(caller_role in ('ADMIN', 'OWNER'), false);
end;
$$;
revoke all on function public.kitchen_approver_ok(uuid) from public, anon;
grant execute on function public.kitchen_approver_ok(uuid) to authenticated;

create table public.production_yield_changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  yield_id uuid not null references public.production_yields(id) on delete restrict,
  old_qty numeric(18,5) not null,
  new_qty numeric(18,5) not null,
  reason text not null,
  changed_by_email text,
  changed_at timestamptz not null default now()
);
alter table public.production_yield_changes enable row level security;
create policy production_yield_changes_read on public.production_yield_changes for select to authenticated
  using (public.can_read_section('PRODUCTION', org_id));
grant select on public.production_yield_changes to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because)
values ('production_yield_changes', 'PRODUCTION', null)
on conflict (table_name) do nothing;

-- The history is written by the database on every change, whoever makes it.
create or replace function public.log_yield_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.yield_qty is distinct from old.yield_qty then
    insert into public.production_yield_changes (org_id, yield_id, old_qty, new_qty, reason, changed_by_email)
    values (old.org_id, old.id, old.yield_qty, new.yield_qty,
            coalesce(nullif(current_setting('hcos.yield_change_reason', true), ''), 'no reason given'),
            coalesce(auth.jwt() ->> 'email', current_user));
  end if;
  -- Which batch, whose unit and who first weighed it do not change.
  new.production_record_id := old.production_record_id;
  new.org_id := old.org_id;
  new.unit := old.unit;
  new.measured_by_email := old.measured_by_email;
  new.measured_at := old.measured_at;
  return new;
end;
$$;
create trigger production_yields_log_change before update on public.production_yields
  for each row execute function public.log_yield_change();

create or replace function public.correct_batch_yield(p_record uuid, p_qty numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  y record;
begin
  select * into y from public.production_yields where production_record_id = p_record;
  if y.id is null then
    raise exception 'that batch has not been weighed yet; weigh it first' using errcode = 'P0002';
  end if;
  if not public.can_write_section('PRODUCTION', y.org_id) then
    raise exception 'permission denied: no write access to Production' using errcode = '42501';
  end if;
  if not public.kitchen_approver_ok(y.org_id) then
    raise exception 'only the executive chef (the kitchen''s approver) or their deputy can change a weighed yield'
      using errcode = '42501',
            hint = 'The kitchen''s approver is set in Administration, under departments.';
  end if;
  if p_qty is null or p_qty < 0 then
    raise exception 'a yield is zero or more' using errcode = '22023';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say why the yield is being changed' using errcode = '22023';
  end if;
  perform set_config('hcos.yield_change_reason', trim(p_reason), true);
  update public.production_yields set yield_qty = p_qty where id = y.id;
  perform set_config('hcos.yield_change_reason', '', true);
end;
$$;
revoke all on function public.correct_batch_yield(uuid, numeric, text) from public, anon;
grant execute on function public.correct_batch_yield(uuid, numeric, text) to authenticated;

-- The variance view says when a figure was changed, so a corrected yield is
-- never mistaken for the first weighing.
create or replace view public.production_yield_variance with (security_invoker = true) as
select r.id as production_record_id,
       r.org_id,
       r.sub_recipe_id,
       r.preparation_name,
       r.occurred_at,
       r.unit,
       r.batches,
       r.quantity_made as expected_qty,
       y.yield_qty as actual_qty,
       y.yield_qty - r.quantity_made as variance_qty,
       case when r.quantity_made > 0 and y.yield_qty is not null
            then round((y.yield_qty - r.quantity_made) / r.quantity_made * 100, 1) end as variance_percent,
       r.recipe_changed_since,
       y.measured_by_email,
       y.measured_at,
       (select count(*) from public.production_yield_changes c where c.yield_id = y.id)::int as changes,
       (select max(c.changed_at) from public.production_yield_changes c where c.yield_id = y.id) as last_changed_at
  from public.production_records_effective r
  left join public.production_yields y on y.production_record_id = r.id;
