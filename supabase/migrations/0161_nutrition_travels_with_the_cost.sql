-- ---------------------------------------------------------------------------
-- NUT-001: nutrition cascades through preparations the way cost does
-- ---------------------------------------------------------------------------
-- A product's price change reaches every preparation and dish built on it:
-- engine/cascade.ts walks the graph and apply_cascade (0117) writes the
-- result in one transaction. Nutrition did not travel with it. A preparation
-- stored the figures from the last time somebody opened and saved it, so
-- correcting a product's fat content changed nothing downstream until each
-- dish happened to be re-saved by hand. The cascade now derives nutrition as
-- well, and this writes it.
--
-- A wrapper, not a new version of apply_cascade. That function is two hundred
-- lines that carry the version check and the primary row (0117), and AGENTS.md
-- §2 records what rewriting such a function to add a line has cost here
-- before. This calls it unchanged and then writes the nutrition the same
-- items carry, in the same transaction, so cost and nutrition cannot land
-- apart. Security invoker, like apply_cascade: RLS and the section guards
-- decide what the caller may write.
-- ---------------------------------------------------------------------------

create or replace function public.apply_cascade_with_nutrition(
  p_sub_recipes jsonb default '[]'::jsonb,
  p_recipes     jsonb default '[]'::jsonb,
  p_primary     jsonb default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  item jsonb;
  n jsonb;
begin
  perform public.apply_cascade(p_sub_recipes, p_recipes, p_primary);

  for item in select * from jsonb_array_elements(coalesce(p_sub_recipes, '[]'::jsonb)) loop
    n := item -> 'nutrition';
    continue when n is null;
    update public.sub_recipes s
       set fat_g = (n ->> 'fat_g')::numeric,         carbs_g = (n ->> 'carbs_g')::numeric,
           protein_g = (n ->> 'protein_g')::numeric, vit_a_mg = (n ->> 'vit_a_mg')::numeric,
           vit_c_mg = (n ->> 'vit_c_mg')::numeric,   calcium_mg = (n ->> 'calcium_mg')::numeric,
           iron_mg = (n ->> 'iron_mg')::numeric,     sodium_mg = (n ->> 'sodium_mg')::numeric,
           kcal = (n ->> 'kcal')::numeric
     where s.id = (item ->> 'id')::uuid;
  end loop;

  for item in select * from jsonb_array_elements(coalesce(p_recipes, '[]'::jsonb)) loop
    n := item -> 'nutrition';
    continue when n is null;
    update public.recipes r
       set fat_g = (n ->> 'fat_g')::numeric,         carbs_g = (n ->> 'carbs_g')::numeric,
           protein_g = (n ->> 'protein_g')::numeric, vit_a_mg = (n ->> 'vit_a_mg')::numeric,
           vit_c_mg = (n ->> 'vit_c_mg')::numeric,   calcium_mg = (n ->> 'calcium_mg')::numeric,
           iron_mg = (n ->> 'iron_mg')::numeric,     sodium_mg = (n ->> 'sodium_mg')::numeric,
           kcal = (n ->> 'kcal')::numeric
     where r.id = (item ->> 'id')::uuid;
  end loop;
end $$;

revoke execute on function public.apply_cascade_with_nutrition(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.apply_cascade_with_nutrition(jsonb, jsonb, jsonb) to authenticated;
