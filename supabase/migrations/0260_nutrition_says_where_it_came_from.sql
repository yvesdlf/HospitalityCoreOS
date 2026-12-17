-- ---------------------------------------------------------------------------
-- NUT-005: a product's nutrition says where it came from
-- ---------------------------------------------------------------------------
-- Figures imported from USDA FoodData Central are a reference for a generic
-- food. They are not the label of the thing on the shelf. A reader of a
-- recipe's nutrition needs to know which figures are which. So a product
-- carries:
--
--   nutrition_source       MANUAL or USDA, null while nothing is recorded
--   nutrition_source_ref   for USDA, the FDC id it came from
--   nutrition_sourced_at, nutrition_sourced_by_email   stamped here
--
-- The flag cannot drift from the figures. A trigger decides it whenever a
-- figure changes:
--   - the write claims USDA and names an FDC id (a new id, or USDA where it
--     was not): it is USDA;
--   - anything else that changes a figure makes it MANUAL, whatever was
--     sent, because somebody typed it. A USDA flag left on hand-edited
--     figures would be a confident statement that is no longer true.
-- When no figure changes, the flag and its stamps are kept as they were,
-- so a client cannot relabel figures it did not touch.
--
-- Data model change: awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

alter table public.products
  add column if not exists nutrition_source text check (nutrition_source in ('MANUAL', 'USDA')),
  add column if not exists nutrition_source_ref text,
  add column if not exists nutrition_sourced_at timestamptz,
  add column if not exists nutrition_sourced_by_email text;

create or replace function public.decide_nutrition_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed boolean;
begin
  if tg_op = 'INSERT' then
    changed := coalesce(new.kcal, 0) <> 0 or coalesce(new.fat_g, 0) <> 0 or coalesce(new.carbs_g, 0) <> 0
            or coalesce(new.protein_g, 0) <> 0 or coalesce(new.sodium_mg, 0) <> 0;
  else
    changed := (new.kcal, new.fat_g, new.carbs_g, new.protein_g, new.sodium_mg,
                new.vit_a_mg, new.vit_c_mg, new.calcium_mg, new.iron_mg)
       is distinct from (old.kcal, old.fat_g, old.carbs_g, old.protein_g, old.sodium_mg,
                old.vit_a_mg, old.vit_c_mg, old.calcium_mg, old.iron_mg);
  end if;

  if not changed then
    if tg_op = 'INSERT' then
      new.nutrition_source := null; new.nutrition_source_ref := null;
      new.nutrition_sourced_at := null; new.nutrition_sourced_by_email := null;
    else
      new.nutrition_source := old.nutrition_source; new.nutrition_source_ref := old.nutrition_source_ref;
      new.nutrition_sourced_at := old.nutrition_sourced_at; new.nutrition_sourced_by_email := old.nutrition_sourced_by_email;
    end if;
    return new;
  end if;

  -- A USDA claim is one this write makes: a new FDC id, or USDA where it was
  -- not. A row that merely still carries the old flag is not a claim.
  if new.nutrition_source = 'USDA' and btrim(coalesce(new.nutrition_source_ref, '')) <> ''
     and (tg_op = 'INSERT' or old.nutrition_source is distinct from 'USDA'
          or btrim(new.nutrition_source_ref) is distinct from old.nutrition_source_ref) then
    new.nutrition_source_ref := btrim(new.nutrition_source_ref);
  else
    new.nutrition_source := 'MANUAL';
    new.nutrition_source_ref := null;
  end if;
  new.nutrition_sourced_at := now();
  new.nutrition_sourced_by_email := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  return new;
end $$;
revoke all on function public.decide_nutrition_source() from public, anon, authenticated;
drop trigger if exists products_nutrition_source on public.products;
create trigger products_nutrition_source before insert or update on public.products
  for each row execute function public.decide_nutrition_source();

comment on column public.products.nutrition_source is
  'MANUAL or USDA, decided by decide_nutrition_source whenever a figure changes (NUT-005).';
