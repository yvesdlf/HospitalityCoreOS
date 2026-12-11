-- ---------------------------------------------------------------------------
-- PRD-002: conversions chain (ea > bunch > g), and the missing-conversions
-- report agrees with the screen about which lines are costable
-- ---------------------------------------------------------------------------
-- engine/unit-conversion.ts refused any route that needed two steps. "1 box =
-- 5 bunch" and "1 bunch = 80 g" were both on record, and a line in boxes
-- against a product priced per gram still could not be costed. Bunch to kg
-- was refused the same way, even though it only needs the product's own row
-- and then physics. The engine now finds the shortest chain of single steps:
-- physics within a dimension, the product's own rows in either direction, and
-- density across mass and volume.
--
-- recipe_lines_needing_conversion (0090) is the report the brief asked for,
-- and it is meant to agree with the recipe screen's warning. It encoded the
-- direct routes in its WHERE clause, so with chains in the engine it would
-- list lines the screen can cost. It now asks unit_factor, which walks the
-- same graph in SQL. The aliases are the engine's ALIASES, letter for letter,
-- because a unit spelt "Ltr" must resolve the same way on both sides.
-- ---------------------------------------------------------------------------

create or replace function public.normalise_unit(p_unit text)
returns text language sql immutable set search_path = '' as $$
  select case u
    when 'gr' then 'g' when 'gram' then 'g' when 'grams' then 'g' when 'gramme' then 'g' when 'grammes' then 'g'
    when 'kgs' then 'kg' when 'kilo' then 'kg' when 'kilos' then 'kg' when 'kilogram' then 'kg' when 'kilograms' then 'kg'
    when 'milligram' then 'mg' when 'milligrams' then 'mg'
    when 'milliliter' then 'ml' when 'millilitre' then 'ml' when 'milliliters' then 'ml' when 'millilitres' then 'ml'
    when 'centiliter' then 'cl' when 'centilitre' then 'cl'
    when 'lt' then 'l' when 'ltr' then 'l' when 'liter' then 'l' when 'litre' then 'l' when 'liters' then 'l' when 'litres' then 'l'
    else u end
  from (select lower(btrim(coalesce(p_unit, ''))) as u) x
$$;

/*
 * How many `p_to` in one `p_from` for this product, or null where nothing
 * connects them. The same resolution as convertUnit: same unit, then the
 * shortest chain of steps, at most four. No preference within a chain length
 * is needed here, only whether a path exists and its factor, and every path
 * between two units gives the same factor unless the venue's rows contradict
 * each other. A row relating two units physics already relates is never a
 * step, as in the engine.
 */
create or replace function public.unit_factor(p_product uuid, p_from text, p_to text)
returns numeric language sql stable set search_path = '' as $$
  with recursive
  base(unit, dim, in_base) as (values
    ('mg', 'mass', 0.001::numeric), ('g', 'mass', 1), ('kg', 'mass', 1000),
    ('ml', 'volume', 1), ('cl', 'volume', 10), ('l', 'volume', 1000)),
  dens as (select p.density_g_per_ml as d from public.products p
            where p.id = p_product and p.density_g_per_ml > 0),
  rows_ as (
    select public.normalise_unit(c.from_unit) as f, public.normalise_unit(c.to_unit) as t, c.factor
      from public.product_unit_conversions c
     where c.product_id = p_product and c.factor > 0
       and not exists (select 1 from base b1, base b2
                        where b1.unit = public.normalise_unit(c.from_unit)
                          and b2.unit = public.normalise_unit(c.to_unit) and b1.dim = b2.dim)),
  edge(f, t, factor) as (
    select a.unit, b.unit, a.in_base / b.in_base from base a join base b on a.dim = b.dim and a.unit <> b.unit
    union all
    select a.unit, b.unit,
           case when a.dim = 'volume' then a.in_base * dens.d / b.in_base
                else a.in_base / dens.d / b.in_base end
      from base a join base b on a.dim <> b.dim cross join dens
    union all select f, t, factor from rows_
    union all select t, f, 1 / factor from rows_),
  walk(unit, factor, steps, path) as (
    select public.normalise_unit(p_from), 1::numeric, 0, array[public.normalise_unit(p_from)]
    union all
    select e.t, w.factor * e.factor, w.steps + 1, w.path || e.t
      from walk w join edge e on e.f = w.unit
     where w.steps < 4 and not e.t = any(w.path) and w.unit <> public.normalise_unit(p_to))
  select case
    when public.normalise_unit(p_from) = '' or public.normalise_unit(p_to) = '' then null
    when public.normalise_unit(p_from) = public.normalise_unit(p_to) then 1
    else (select w.factor from walk w where w.unit = public.normalise_unit(p_to)
           order by w.steps limit 1)
  end
$$;

grant execute on function public.normalise_unit(text), public.unit_factor(uuid, text, text) to authenticated;

create or replace view recipe_lines_needing_conversion
with (security_invoker = true) as
  select
    rl.org_id,
    rl.recipe_id,
    r.name           as recipe_name,
    rl.id            as recipe_line_id,
    rl.line_number,
    rl.product_id,
    p.name           as product_name,
    rl.nett_unit     as line_unit,
    p.gross_unit     as product_unit,
    p.density_g_per_ml
  from recipe_lines rl
  join recipes r  on r.id = rl.recipe_id
  join products p on p.id = rl.product_id
 where rl.product_id is not null
   and public.unit_factor(rl.product_id, rl.nett_unit, p.gross_unit) is null;
