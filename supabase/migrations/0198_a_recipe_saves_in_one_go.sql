-- ---------------------------------------------------------------------------
-- A recipe saves in one transaction
-- ---------------------------------------------------------------------------
-- Found by AUD-004's test of a restore through the real Save. The recipe
-- editor saved in three requests: the header, then DELETE every line, then
-- INSERT the new set. Three commits, so:
--
--   - one Save wrote three versions (0170), the middle one a dish with no
--     lines, which version compare then shows as something a chef did;
--   - when the INSERT was refused (a line naming a product deleted since),
--     the DELETE had already committed. The dish was left with no lines and
--     the editor had already said "Recipe updated".
--
-- Sub-recipes and products stopped doing this in 0117 by going through
-- apply_cascade. A recipe is not the start of a cascade (nothing is built
-- from a dish), so rather than teach apply_cascade a third entity, this is
-- the same three steps as one function. Invoker: every policy and trigger
-- on recipes and recipe_lines applies exactly as it did to the requests.
-- ---------------------------------------------------------------------------

create or replace function public.save_recipe(
  p_id uuid,
  p_row jsonb,
  p_expected_version integer default null,
  p_lines jsonb default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  assignments text;
  n integer;
begin
  /*
   * The row's own columns only. Costs left this table in 0166 and arrive in
   * the same row, so anything that is not a column here is for write_costs.
   * id and org_id are never assigned: a save does not move a dish. Nor is
   * version: the save moves it on by one itself, so the lock holds whatever
   * the caller sent (the first draft took the client's number, and a row
   * without one left the version where it was, so a stale screen got in).
   */
  select string_agg(format('%I = (jsonb_populate_record(null::public.recipes, $1)).%I', k, k), ', ')
    into assignments
    from jsonb_object_keys(coalesce(p_row, '{}'::jsonb)) as k
   where k not in ('id', 'org_id', 'version')
     and exists (select 1 from information_schema.columns c
                  where c.table_schema = 'public' and c.table_name = 'recipes' and c.column_name = k);

  -- Nothing of its own to write is still a save at this version (0166).
  assignments := concat_ws(', ', assignments, 'version = version + 1');

  if p_expected_version is null then
    execute format('update public.recipes set %s where id = $2', assignments)
      using p_row, p_id;
  else
    execute format('update public.recipes set %s where id = $2 and version = $3', assignments)
      using p_row, p_id, p_expected_version;
  end if;
  get diagnostics n = row_count;

  if n = 0 then
    if p_expected_version is not null then
      raise exception 'this recipe was changed by somebody else' using errcode = '40001';
    end if;
    raise exception 'recipe % not writable', p_id using errcode = 'insufficient_privilege';
  end if;

  perform public.write_costs('recipes', p_id, coalesce(p_row, '{}'::jsonb));

  if p_lines is not null then
    delete from public.recipe_lines where recipe_id = p_id;
    insert into public.recipe_lines (
        recipe_id, line_number, product_id, sub_recipe_id,
        nett_qty, nett_unit, ref_percent, gross_qty, gross_unit, group_label
      ) select
        p_id,
        (e.ln ->> 'line_number')::int,
        nullif(e.ln ->> 'product_id', '')::uuid,
        nullif(e.ln ->> 'sub_recipe_id', '')::uuid,
        (e.ln ->> 'nett_qty')::numeric,
        e.ln ->> 'nett_unit',
        (e.ln ->> 'ref_percent')::numeric,
        (e.ln ->> 'gross_qty')::numeric,
        e.ln ->> 'gross_unit',
        e.ln ->> 'group_label'
      from jsonb_array_elements(p_lines) as e(ln);
    perform public.write_line_costs('recipes', p_id, p_lines);
  end if;
end $$;

revoke all on function public.save_recipe(uuid, jsonb, integer, jsonb) from public, anon;
grant execute on function public.save_recipe(uuid, jsonb, integer, jsonb) to authenticated;

-- ── A dish may cost more than ten times its price ──────────────────────────
/*
 * Found by the same test, as soon as the save stopped hiding failures.
 * numeric(6,3) holds up to 999.999 %, and a dish whose menu price is not
 * set yet, or was typed short ("5" for 50,000), costs thousands of percent
 * of it. On the three-request save, write_costs failed after the header and
 * lines had committed, so the dish saved with stale cost figures and a toast.
 * As one transaction it would not save at all, over a figure that is true.
 * The percentage is a ratio of two stored amounts, so a wider column is the
 * honest record. cost_snapshot_lines (0197) is numeric(9,4) already.
 */
alter table public.recipe_costs
  alter column food_cost_percent type numeric(9,3),
  alter column gross_profit_percent type numeric(9,3);
