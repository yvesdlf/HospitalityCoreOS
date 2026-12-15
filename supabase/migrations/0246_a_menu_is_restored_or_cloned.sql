-- ---------------------------------------------------------------------------
-- MNU-005: put a menu back as it was, or start next season from this one
-- ---------------------------------------------------------------------------
-- Menus are already versioned on every change (entity_versions, 0177): the
-- snapshot is the menu row plus its dishes. Two things were missing.
--
-- Restore puts the dishes and the menu's name, note and dates back as a
-- chosen version had them. It does not rewrite history: the restore is
-- itself a change, so it becomes the newest version, and the version it
-- replaced stays readable beside it. A dish that is still on the menu keeps
-- its id, so its modifiers and per-outlet prices stay with it. A dish the
-- old version did not have is taken off, and a dish only the old version had
-- comes back with its old id; the snapshot never held modifiers or outlet
-- prices, so those do not come back with it, and the function says how many
-- dishes that applies to rather than leaving it to be noticed later.
--
-- Clone copies a menu, its sections, dishes, modifiers and outlet prices
-- into a new menu with its own name, outlet and dates, for next season.
--
-- Both are security invoker: every row they write passes the same Menu
-- section guard, tenant triggers and policies as a write from the screen,
-- so neither is a way round who may edit menus.
-- ---------------------------------------------------------------------------

create or replace function public.restore_menu_version(p_menu uuid, p_version integer)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  snap jsonb;
  m public.menus;
  removed integer;
  returned integer;
begin
  select * into m from public.menus where id = p_menu;
  if m.id is null then
    raise exception 'menu not found' using errcode = 'P0002';
  end if;
  select v.snapshot into snap from public.entity_versions v
   where v.entity_type = 'menus' and v.entity_id = p_menu and v.version_no = p_version;
  if snap is null then
    raise exception 'that menu has no version %', p_version using errcode = 'P0002';
  end if;

  update public.menus
     set name = snap ->> 'name', note = snap ->> 'note',
         active_from = (snap ->> 'active_from')::date, active_to = (snap ->> 'active_to')::date
   where id = p_menu;

  delete from public.menu_items i
   where i.menu_id = p_menu
     and not exists (select 1 from jsonb_array_elements(snap -> 'lines') l where (l ->> 'id')::uuid = i.id);
  get diagnostics removed = row_count;

  update public.menu_items i
     set display_name = r.display_name, recipe_id = r.recipe_id, selling_price = r.selling_price,
         tax_rate_id = r.tax_rate_id, category = r.category, pos_item_code = r.pos_item_code,
         is_available = r.is_available, sort_order = r.sort_order,
         -- A section deleted since keeps the dish, unsectioned.
         section_id = (select s.id from public.menu_sections s where s.id = r.section_id and s.menu_id = p_menu)
    from jsonb_populate_recordset(null::public.menu_items, snap -> 'lines') r
   where i.id = r.id and i.menu_id = p_menu;

  insert into public.menu_items (id, org_id, menu_id, recipe_id, display_name, selling_price, tax_rate_id,
                                 category, pos_item_code, is_available, sort_order, section_id)
  select r.id, m.org_id, p_menu, r.recipe_id, r.display_name, r.selling_price, r.tax_rate_id,
         r.category, r.pos_item_code, r.is_available, r.sort_order,
         (select s.id from public.menu_sections s where s.id = r.section_id and s.menu_id = p_menu)
    from jsonb_populate_recordset(null::public.menu_items, snap -> 'lines') r
   where not exists (select 1 from public.menu_items i where i.id = r.id);
  get diagnostics returned = row_count;

  return jsonb_build_object('removed', removed, 'returned_without_modifiers', returned);
end $$;
revoke all on function public.restore_menu_version(uuid, integer) from public, anon;
grant execute on function public.restore_menu_version(uuid, integer) to authenticated;

create or replace function public.clone_menu(p_menu uuid, p_name text, p_unit uuid default null,
                                             p_from date default null, p_to date default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  m public.menus;
  new_id uuid := gen_random_uuid();
begin
  select * into m from public.menus where id = p_menu;
  if m.id is null then
    raise exception 'menu not found' using errcode = 'P0002';
  end if;

  insert into public.menus (id, org_id, business_unit_id, code, name, note, active_from, active_to)
  values (new_id, m.org_id, coalesce(p_unit, m.business_unit_id), null, p_name,
          nullif(concat_ws(' ', m.note, format('(cloned from %s)', m.name)), ''), p_from, p_to);

  create temporary table if not exists _clone_map (old_id uuid primary key, new_id uuid not null) on commit drop;
  truncate _clone_map;

  with s as (select s.*, gen_random_uuid() as nid from public.menu_sections s where s.menu_id = p_menu),
       ins as (insert into public.menu_sections (id, org_id, menu_id, name, sort_order)
               select nid, m.org_id, new_id, name, sort_order from s returning id)
  insert into _clone_map select s.id, s.nid from s;

  with i as (select i.*, gen_random_uuid() as nid from public.menu_items i where i.menu_id = p_menu),
       ins as (insert into public.menu_items (id, org_id, menu_id, recipe_id, display_name, selling_price, tax_rate_id,
                                              category, pos_item_code, is_available, sort_order, section_id)
               select nid, m.org_id, new_id, recipe_id, display_name, selling_price, tax_rate_id, category,
                      pos_item_code, is_available, sort_order, (select c.new_id from _clone_map c where c.old_id = i.section_id)
                 from i returning id)
  insert into _clone_map select i.id, i.nid from i;

  insert into public.menu_item_modifiers (org_id, menu_item_id, name, product_id, sub_recipe_id, quantity, quantity_unit, price_delta)
  select m.org_id, c.new_id, x.name, x.product_id, x.sub_recipe_id, x.quantity, x.quantity_unit, x.price_delta
    from public.menu_item_modifiers x join _clone_map c on c.old_id = x.menu_item_id;

  insert into public.menu_item_overrides (org_id, menu_item_id, business_unit_id, price, is_available, note)
  select m.org_id, c.new_id, o.business_unit_id, o.price, o.is_available, o.note
    from public.menu_item_overrides o join _clone_map c on c.old_id = o.menu_item_id;

  return new_id;
end $$;
revoke all on function public.clone_menu(uuid, text, uuid, date, date) from public, anon;
grant execute on function public.clone_menu(uuid, text, uuid, date, date) to authenticated;
