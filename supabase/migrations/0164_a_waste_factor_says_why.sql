-- ---------------------------------------------------------------------------
-- PRD-003: a change to a product's Ref% (waste factor) says why
-- ---------------------------------------------------------------------------
-- Ref% is the share of what is bought that never reaches the plate: the
-- trim on a fennel bulb, the bones in a chicken. A recipe line copies it
-- when the product is picked, and the line keeps its own from then on (the
-- chef may override trim per line; engine/cascade.ts leaves it alone). So the
-- product's figure is what every new line starts from: moving it from 10 to
-- 30 makes every dish written from now on cost that fennel a fifth more, and
-- nothing in the price list changed. 0126 logs who moved it and when. It
-- does not say why, and "why is the fennel dearer in the new dish" is the
-- question a venue asks.
--
-- Not covered here: a recipe line's own Ref%, which is what re-costs an
-- existing dish. It is edited inside a recipe save and is a separate ticket.
--
-- The reason travels in the same write as the change. A product is saved
-- through apply_cascade (0117), which writes any key that names a column,
-- so the reason is a column: `ref_percent_reason`. It is write-only. The
-- trigger below takes it, writes it to the ledger with the change, and
-- clears it, so the column is always empty at rest. That is the point: a
-- reason left on the row would be sent back by the next save, and a stale
-- reason would then pass for a new one.
--
-- A signed-in user's change needs a reason. Imports, seeds and migrations
-- run with nobody signed in and pass, as in 0158 and 0160. Creating a
-- product needs none: 0126 already records who created it, and a first
-- value is not a change.
--
-- Over 50 % is warned about on screen, not refused. A whole fish to fillet
-- can lose more than half, so a high figure is sometimes right; it is also
-- the figure most often typed as yield by mistake (yield 70 % entered as
-- Ref% 70 %), which is why the screen asks the person to look.
-- ---------------------------------------------------------------------------

alter table public.products add column ref_percent_reason text;
comment on column public.products.ref_percent_reason is
  'Write-only. The reason for a change to ref_percent, sent with it; moved to ref_percent_changes and cleared (0164).';

create table public.ref_percent_changes (
  id               uuid primary key default uuid_generate_v4(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  -- No key on the product, as in 0126: a deleted product keeps its history.
  product_id       uuid not null,
  old_value        numeric(5, 2),
  new_value        numeric(5, 2),
  reason           text not null check (btrim(reason) <> ''),
  changed_by       uuid,
  changed_by_email text,
  changed_at       timestamptz not null default now()
);

create index ref_percent_changes_product on public.ref_percent_changes (org_id, product_id, changed_at desc);

alter table public.ref_percent_changes enable row level security;
-- The gate 0126 gives the catalogue's edit history: the people who may
-- write the catalogue read who changed it. Nobody writes it over the API.
create policy ref_percent_changes_read on public.ref_percent_changes
  for select to authenticated
  using (public.can_write_section('RECIPES', org_id));
revoke all on public.ref_percent_changes from anon, authenticated;
grant select on public.ref_percent_changes to authenticated;

create or replace function public.ref_percent_changes_are_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE'
     and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'the waste factor history cannot be %',
    case tg_op when 'UPDATE' then 'rewritten' else 'deleted' end
    using hint = 'It is append-only. A correction is a new change, with its own reason.';
end $$;

create trigger ref_percent_changes_append_only
  before update or delete on public.ref_percent_changes
  for each row execute function public.ref_percent_changes_are_append_only();

create or replace function public.ref_percent_needs_reason()
returns trigger language plpgsql security definer set search_path = '' as $$
declare why text := nullif(btrim(coalesce(new.ref_percent_reason, '')), '');
begin
  new.ref_percent_reason := null;
  if tg_op = 'INSERT' or auth.uid() is null
     or new.ref_percent is not distinct from old.ref_percent then
    return new;
  end if;
  if why is null then
    raise exception 'say why the waste factor changed for %: every new recipe line starts from it', old.name
      using errcode = 'check_violation',
            hint = 'Send ref_percent_reason with the change.';
  end if;
  insert into public.ref_percent_changes
    (org_id, product_id, old_value, new_value, reason, changed_by, changed_by_email)
  values (new.org_id, new.id, old.ref_percent, new.ref_percent, why, auth.uid(),
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''));
  return new;
end $$;

create trigger products_ref_percent_reason
  before insert or update on public.products
  for each row execute function public.ref_percent_needs_reason();

revoke execute on function public.ref_percent_needs_reason(),
  public.ref_percent_changes_are_append_only() from public, anon, authenticated;
