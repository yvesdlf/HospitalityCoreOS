-- ---------------------------------------------------------------------------
-- PRO-004: what a batch actually yielded, against what the recipe says
-- ---------------------------------------------------------------------------
-- A batch is recorded when it is made (0060). What it yields is known later,
-- once it has cooled and been weighed or portioned, often by somebody else,
-- so the yield is its own record rather than a column filled in on the
-- batch afterwards: production_records do not change once written, and this
-- keeps it that way.
--
-- One yield per batch, written once. A wrong weighing is put right the way a
-- wrong batch is: by correcting the batch (0060's corrects_id), which takes
-- the old batch, and its yield with it, out of every figure.
--
-- Expected is the batch as recorded: batches x the preparation's batch yield
-- at that version. A yield of zero is allowed: a batch that burnt yielded
-- nothing, and that is exactly the variance worth seeing.
-- ---------------------------------------------------------------------------

create table public.production_yields (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  production_record_id uuid not null unique references public.production_records(id) on delete restrict,
  yield_qty numeric(18,5) not null check (yield_qty >= 0),
  unit text not null,
  note text,
  measured_by_email text,
  measured_at timestamptz not null default now()
);

alter table public.production_yields enable row level security;

create policy production_yields_read on public.production_yields for select to authenticated
  using (public.can_read_section('PRODUCTION', org_id));
create policy production_yields_insert on public.production_yields for insert to authenticated
  with check (public.auth_can_write(org_id));

-- Insert and read only: a weighing is a record, not a draft.
grant select, insert on public.production_yields to authenticated;

create or replace function public.enforce_production_yield()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec record;
begin
  select org_id, unit into rec from public.production_records where id = new.production_record_id;
  if rec.org_id is null then
    raise exception 'no such batch' using errcode = 'P0002';
  end if;
  new.org_id := rec.org_id;
  if new.unit is distinct from rec.unit then
    raise exception 'a yield is weighed in the batch''s own unit (%), not %', rec.unit, new.unit
      using errcode = '22023';
  end if;
  if exists (select 1 from public.production_records c where c.corrects_id = new.production_record_id) then
    raise exception 'that batch has been corrected; weigh the yield against the correction'
      using errcode = '22023';
  end if;
  new.measured_by_email := auth.jwt() ->> 'email';
  new.measured_at := now();
  return new;
end;
$$;

create trigger production_yields_enforce before insert on public.production_yields
  for each row execute function public.enforce_production_yield();
create trigger production_yields_section_guard before insert or update or delete on public.production_yields
  for each row execute function public.require_section_write('PRODUCTION');

create view public.production_yield_variance with (security_invoker = true) as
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
       y.measured_at
  from public.production_records_effective r
  left join public.production_yields y on y.production_record_id = r.id;
grant select on public.production_yield_variance to authenticated;
