-- ---------------------------------------------------------------------------
-- RCP-002: a line on a card can carry a group label ("Sauce", "Garnish")
-- ---------------------------------------------------------------------------
-- yves, 2026-12-11: "keep recipe labels, remove optional lines". A group is a
-- label on the line, not a table of its own: the grid shows a heading where
-- the label changes and a subtotal under it, and the label travels with the
-- line into version snapshots (0170 copies the whole row) and duplicates.
-- Every line is costed; there is no optional line that a total leaves out.
--
-- A blank label and a label with stray spaces are refused rather than
-- trimmed here: "Sauce " and "Sauce" would print as one heading and count as
-- two groups, and a silent correction is the kind of write that hides who
-- typed what. The screen trims before saving, so a person never meets this.
-- ---------------------------------------------------------------------------

alter table public.recipe_lines
  add column group_label text
  constraint recipe_lines_group_label_tidy
  check (group_label is null or (group_label = btrim(group_label) and length(group_label) between 1 and 40));

alter table public.sub_recipe_lines
  add column group_label text
  constraint sub_recipe_lines_group_label_tidy
  check (group_label is null or (group_label = btrim(group_label) and length(group_label) between 1 and 40));

comment on column public.recipe_lines.group_label is
  'Heading the line is shown under on the card, e.g. Sauce. Null: no group. Costed like any other line.';
comment on column public.sub_recipe_lines.group_label is
  'Heading the line is shown under on the card, e.g. Sauce. Null: no group. Costed like any other line.';

-- ---------------------------------------------------------------------------
-- The cascade carries the label
-- ---------------------------------------------------------------------------
-- apply_cascade (0166) saves a card by deleting its lines and inserting them
-- again from the JSON the screen sends, naming each column. A column it does
-- not name is lost on every save: without this, a label would last until the
-- first cost change upstream re-saved the card. The body below is 0166's,
-- with group_label added to its three line inserts and nothing else changed;
-- 111 saves a labelled card through it and reads the label back, so a later
-- rewrite that drops it goes red.
-- ---------------------------------------------------------------------------

create or replace function public.apply_cascade(
  p_sub_recipes jsonb default '[]'::jsonb,
  p_recipes jsonb default '[]'::jsonb,
  p_primary jsonb default null::jsonb)
returns void
language plpgsql
as $$
declare
  item jsonb;
  line jsonb;
  n int;
  primary_table text;
  primary_id uuid;
  expected_version integer;
begin
  if p_primary is not null then
    primary_table := case p_primary ->> 'entity'
                       when 'product' then 'products'
                       when 'sub_recipe' then 'sub_recipes'
                     end;
    if primary_table is null then
      raise exception 'a cascade cannot be started by a %', p_primary ->> 'entity';
    end if;

    primary_id := (p_primary ->> 'id')::uuid;
    expected_version := nullif(p_primary ->> 'expected_version', '')::integer;

    n := public.apply_partial_update(
           primary_table, primary_id,
           coalesce(p_primary -> 'row', '{}'::jsonb), expected_version);

    if n = 0 then
      if expected_version is not null then
        raise exception 'this % was changed by somebody else',
          replace(p_primary ->> 'entity', '_', ' ')
          using errcode = '40001';
      end if;
      raise exception '% % not writable', p_primary ->> 'entity', primary_id
        using errcode = 'insufficient_privilege';
    end if;

    perform public.write_costs(primary_table, primary_id,
                               coalesce(p_primary -> 'row', '{}'::jsonb));

    if primary_table = 'sub_recipes' and p_primary ? 'lines' then
      delete from public.sub_recipe_lines where sub_recipe_id = primary_id;

      for line in select * from jsonb_array_elements(coalesce(p_primary -> 'lines', '[]'::jsonb))
      loop
        insert into public.sub_recipe_lines (
          sub_recipe_id, line_number, product_id, child_sub_recipe_id,
          nett_qty, nett_unit, ref_percent, gross_qty, gross_unit, group_label
        ) values (
          primary_id,
          (line ->> 'line_number')::int,
          nullif(line ->> 'product_id', '')::uuid,
          nullif(line ->> 'sub_recipe_id', '')::uuid,
          (line ->> 'nett_qty')::numeric,
          line ->> 'nett_unit',
          (line ->> 'ref_percent')::numeric,
          (line ->> 'gross_qty')::numeric,
          line ->> 'gross_unit',
          line ->> 'group_label'
        );
      end loop;
      perform public.write_line_costs('sub_recipes', primary_id, p_primary -> 'lines');
    end if;
  end if;

  -- ── Sub-recipes ──────────────────────────────────────────────────────────
  for item in select * from jsonb_array_elements(p_sub_recipes)
  loop
    update public.sub_recipes s
       set allergens     = coalesce(
                             (select array_agg(value::text)
                                from jsonb_array_elements_text(item -> 'allergens')),
                             s.allergens
                           ),
           version       = s.version + 1
     where s.id = (item ->> 'id')::uuid;

    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'sub_recipe % not writable', item ->> 'id'
        using errcode = 'insufficient_privilege';
    end if;

    perform public.write_costs('sub_recipes', (item ->> 'id')::uuid, item);

    delete from public.sub_recipe_lines
     where sub_recipe_id = (item ->> 'id')::uuid;

    for line in select * from jsonb_array_elements(coalesce(item -> 'lines', '[]'::jsonb))
    loop
      insert into public.sub_recipe_lines (
        sub_recipe_id, line_number, product_id, child_sub_recipe_id,
        nett_qty, nett_unit, ref_percent, gross_qty, gross_unit, group_label
      ) values (
        (item ->> 'id')::uuid,
        (line ->> 'line_number')::int,
        nullif(line ->> 'product_id', '')::uuid,
        nullif(line ->> 'sub_recipe_id', '')::uuid,
        (line ->> 'nett_qty')::numeric,
        line ->> 'nett_unit',
        (line ->> 'ref_percent')::numeric,
        (line ->> 'gross_qty')::numeric,
        line ->> 'gross_unit',
          line ->> 'group_label'
      );
    end loop;
    perform public.write_line_costs('sub_recipes', (item ->> 'id')::uuid, item -> 'lines');
  end loop;

  -- ── Recipes ──────────────────────────────────────────────────────────────
  for item in select * from jsonb_array_elements(p_recipes)
  loop
    update public.recipes r
       set menu_price           = (item ->> 'menu_price')::numeric,
           price_incl_tax       = (item ->> 'price_incl_tax')::numeric,
           allergens            = coalesce(
                                    (select array_agg(value::text)
                                       from jsonb_array_elements_text(item -> 'allergens')),
                                    r.allergens
                                  ),
           version              = r.version + 1
     where r.id = (item ->> 'id')::uuid;

    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'recipe % not writable', item ->> 'id'
        using errcode = 'insufficient_privilege';
    end if;

    perform public.write_costs('recipes', (item ->> 'id')::uuid, item);

    delete from public.recipe_lines
     where recipe_id = (item ->> 'id')::uuid;

    for line in select * from jsonb_array_elements(coalesce(item -> 'lines', '[]'::jsonb))
    loop
      insert into public.recipe_lines (
        recipe_id, line_number, product_id, sub_recipe_id,
        nett_qty, nett_unit, ref_percent, gross_qty, gross_unit, group_label
      ) values (
        (item ->> 'id')::uuid,
        (line ->> 'line_number')::int,
        nullif(line ->> 'product_id', '')::uuid,
        nullif(line ->> 'sub_recipe_id', '')::uuid,
        (line ->> 'nett_qty')::numeric,
        line ->> 'nett_unit',
        (line ->> 'ref_percent')::numeric,
        (line ->> 'gross_qty')::numeric,
        line ->> 'gross_unit',
          line ->> 'group_label'
      );
    end loop;
    perform public.write_line_costs('recipes', (item ->> 'id')::uuid, item -> 'lines');
  end loop;
end $$;
