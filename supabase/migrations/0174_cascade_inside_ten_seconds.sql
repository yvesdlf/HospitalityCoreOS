-- ---------------------------------------------------------------------------
-- CST-004: a price change reaching 1,000 dishes is saved inside 10 seconds
-- ---------------------------------------------------------------------------
-- Measured, not guessed. apply_cascade writing 1,000 dishes of 10 lines each
-- took 9.2 s locally, with the function profile showing where:
--
--   auth_section_level   43,000 calls   4.2 s
--   derive_may_contain   32,005 calls   1.1 s (1.6 s with what calls it)
--
-- 1. auth_section_level(section, org, unit) is a SQL function marked
--    SECURITY DEFINER with its own search_path, so Postgres can neither
--    inline it nor keep its plan: every call planned two subqueries afresh,
--    about 0.1 ms each, four times per line written (the row guard and the
--    write policies). As plpgsql its statements are planned once per session.
--    The rule is 0062's, unchanged: an owner of the venue writes; otherwise
--    the better of the unscoped grant and this unit's grant; otherwise NONE.
--    The 2,100-odd access checks in supabase/tests are what say it is
--    unchanged.
--
-- 2. may_contain_on_commit (0171) refreshed a card's may-contain list once
--    per line row: ten lines, ten identical derivations at commit. The line
--    path now refreshes a card once per statement that fires it. The paths
--    that carry a change upward (a preparation's own row, a product) are
--    untouched, so a preparation whose list changes later in the same commit
--    still refreshes every card above it.
--
-- 3. apply_cascade inserted each line in its own statement inside a plpgsql
--    loop. Each card's lines now go in with one INSERT ... SELECT, which
--    fires the same row triggers on the same rows; the body is 0173's with
--    its three loops written that way and nothing else changed.
--
-- Measured on the same machine under the same load, two runs each:
--   before 9.2-9.5 s; with 1 and 2, 7.2-7.8 s; with 3 as well, about 6.5 s.
-- The row guard (require_section_write and the policies) is most of what
-- is left: it runs per line, and it is the control, so it stays.
-- ---------------------------------------------------------------------------

create or replace function public.auth_section_level(p_section text, p_org uuid, p_unit uuid)
returns public.access_level
language plpgsql
stable security definer
set search_path to ''
as $function$
begin
  if exists (select 1 from public.organization_members m
              where m.user_id = auth.uid()
                and m.organization_id = p_org
                and m.role = 'OWNER') then
    return 'WRITE'::public.access_level;
  end if;
  /*
   * The better of the unscoped grant and the grant for this unit, not the
   * more specific. WRITE sorts after READ sorts after NONE in the enum, so
   * max() is the rule and the enum is already written in that order.
   */
  return coalesce(
    (select max(a.level)
       from public.member_access a
      where a.user_id = auth.uid()
        and a.section_code = p_section
        and a.org_id = p_org
        and (a.business_unit_id is null
             or (p_unit is not null and a.business_unit_id = p_unit))),
    'NONE'::public.access_level);
end
$function$;

create or replace function public.may_contain_on_commit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record := case when tg_op = 'DELETE' then old else new end;
  j jsonb := to_jsonb(r);
  parent record;
  card uuid;
  seen_key text;
begin
  case tg_table_name
    when 'recipe_lines', 'sub_recipe_lines' then
      -- Once per card per statement: every line of a card asks the same
      -- question, and at commit the answer cannot differ between them. The
      -- trigger is initially deferred, so it fires at COMMIT or at SET
      -- CONSTRAINTS, each its own statement. A function that ran SET
      -- CONSTRAINTS itself and then wrote more lines would defeat this; none
      -- does, and 112 would go red if one started to.
      card := case tg_table_name when 'recipe_lines' then (j ->> 'recipe_id')::uuid
                                 else (j ->> 'sub_recipe_id')::uuid end;
      seen_key := 'hcos.may_contain_' || replace(card::text, '-', '');
      if current_setting(seen_key, true) is distinct from statement_timestamp()::text then
        perform set_config(seen_key, statement_timestamp()::text, true);
        perform public.refresh_may_contain(
          case tg_table_name when 'recipe_lines' then 'recipes' else 'sub_recipes' end, card);
      end if;
    when 'recipes', 'sub_recipes' then
      -- Its own row: a value written by hand, or a contains that moved.
      perform public.refresh_may_contain(tg_table_name, (j ->> 'id')::uuid);
      if tg_table_name = 'sub_recipes' then
        for parent in select distinct recipe_id as id from public.recipe_lines where sub_recipe_id = (j ->> 'id')::uuid loop
          perform public.refresh_may_contain('recipes', parent.id);
        end loop;
        for parent in select distinct sub_recipe_id as id from public.sub_recipe_lines where child_sub_recipe_id = (j ->> 'id')::uuid loop
          perform public.refresh_may_contain('sub_recipes', parent.id);
        end loop;
      end if;
    when 'products' then
      for parent in select distinct recipe_id as id from public.recipe_lines where product_id = (j ->> 'id')::uuid loop
        perform public.refresh_may_contain('recipes', parent.id);
      end loop;
      for parent in select distinct sub_recipe_id as id from public.sub_recipe_lines where product_id = (j ->> 'id')::uuid loop
        perform public.refresh_may_contain('sub_recipes', parent.id);
      end loop;
  end case;
  return null;
end $function$;

-- ── 3 · apply_cascade writes a card's lines in one statement ───────────────

create or replace function public.apply_cascade(
  p_sub_recipes jsonb default '[]'::jsonb,
  p_recipes jsonb default '[]'::jsonb,
  p_primary jsonb default null::jsonb)
returns void
language plpgsql
as $$
declare
  item jsonb;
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

      insert into public.sub_recipe_lines (
          sub_recipe_id, line_number, product_id, child_sub_recipe_id,
          nett_qty, nett_unit, ref_percent, gross_qty, gross_unit, group_label
        ) select
          primary_id,
          (e.ln ->> 'line_number')::int,
          nullif(e.ln ->> 'product_id', '')::uuid,
          nullif(e.ln ->> 'sub_recipe_id', '')::uuid,
          (e.ln ->> 'nett_qty')::numeric,
          e.ln ->> 'nett_unit',
          (e.ln ->> 'ref_percent')::numeric,
          (e.ln ->> 'gross_qty')::numeric,
          e.ln ->> 'gross_unit',
          e.ln ->> 'group_label'
        from jsonb_array_elements(coalesce(p_primary -> 'lines', '[]'::jsonb)) as e(ln);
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

    insert into public.sub_recipe_lines (
        sub_recipe_id, line_number, product_id, child_sub_recipe_id,
        nett_qty, nett_unit, ref_percent, gross_qty, gross_unit, group_label
      ) select
        (item ->> 'id')::uuid,
        (e.ln ->> 'line_number')::int,
        nullif(e.ln ->> 'product_id', '')::uuid,
        nullif(e.ln ->> 'sub_recipe_id', '')::uuid,
        (e.ln ->> 'nett_qty')::numeric,
        e.ln ->> 'nett_unit',
        (e.ln ->> 'ref_percent')::numeric,
        (e.ln ->> 'gross_qty')::numeric,
        e.ln ->> 'gross_unit',
          e.ln ->> 'group_label'
      from jsonb_array_elements(coalesce(item -> 'lines', '[]'::jsonb)) as e(ln);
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

    insert into public.recipe_lines (
        recipe_id, line_number, product_id, sub_recipe_id,
        nett_qty, nett_unit, ref_percent, gross_qty, gross_unit, group_label
      ) select
        (item ->> 'id')::uuid,
        (e.ln ->> 'line_number')::int,
        nullif(e.ln ->> 'product_id', '')::uuid,
        nullif(e.ln ->> 'sub_recipe_id', '')::uuid,
        (e.ln ->> 'nett_qty')::numeric,
        e.ln ->> 'nett_unit',
        (e.ln ->> 'ref_percent')::numeric,
        (e.ln ->> 'gross_qty')::numeric,
        e.ln ->> 'gross_unit',
          e.ln ->> 'group_label'
      from jsonb_array_elements(coalesce(item -> 'lines', '[]'::jsonb)) as e(ln);
    perform public.write_line_costs('recipes', (item ->> 'id')::uuid, item -> 'lines');
  end loop;
end $$;
