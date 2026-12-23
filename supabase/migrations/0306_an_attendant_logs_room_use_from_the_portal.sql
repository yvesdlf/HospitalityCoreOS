-- ---------------------------------------------------------------------------
-- An attendant logs minibar, linen and amenities from the staff portal
-- ---------------------------------------------------------------------------
-- 0302 put room use on the board, which only members see. The person in the
-- room with the minibar open is an attendant on the staff portal, and portal
-- users are not members (rule 7). So the door is opened the usual way, keyed
-- to auth_employee_id(): an attendant may log use only against a room on
-- their own sheet today, and nothing else. What they log is the same
-- room_consumption line as from the board, under the same append-only rules,
-- and Inventory still posts it.
--
-- The items offered are the venue's housekeeping items: products on a room
-- type's consumables list, products already logged as room use, and
-- products whose category reads as minibar, amenities or linen. A portal
-- user cannot read the product catalogue, and should not need to.
-- ---------------------------------------------------------------------------

create or replace function public.room_use_items_for_me()
returns table (product_id uuid, name text, unit text, suggested text)
language sql stable security definer set search_path = '' as $$
  with me as (select public.auth_employee_org() as org)
  select p.id, p.name, coalesce(p.stock_unit, p.total_unit, p.nett_unit),
         case when p.category ilike '%minibar%' or p.category ilike '%beverage%' then 'MINIBAR'
              when p.category ilike '%linen%' then 'LINEN'
              else 'AMENITY' end
    from public.products p, me
   where me.org is not null and p.org_id = me.org
     and (exists (select 1 from public.housekeeping_consumables c where c.product_id = p.id and c.active)
          or exists (select 1 from public.room_consumption x where x.product_id = p.id)
          or p.category ilike any (array['%minibar%', '%amenit%', '%linen%']))
   order by p.name;
$$;
revoke all on function public.room_use_items_for_me() from public, anon;
grant execute on function public.room_use_items_for_me() to authenticated;

create or replace function public.log_my_room_use(p_task uuid, p_product uuid, p_category text, p_quantity numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t public.housekeeping_tasks;
  me uuid := public.auth_employee_id();
  id uuid;
begin
  select * into t from public.housekeeping_tasks where housekeeping_tasks.id = p_task;
  if me is null or t.id is null or t.assigned_to is distinct from me or t.room_id is null
     or t.task_date <> public.venue_today(t.org_id) then
    raise exception 'you can log use only for a room on your own sheet today' using errcode = '42501';
  end if;
  if p_category not in ('MINIBAR', 'LINEN', 'AMENITY') then
    raise exception 'say whether it was minibar, linen or an amenity' using errcode = '23514';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 100 then
    raise exception 'a quantity between 0 and 100' using errcode = '23514';
  end if;
  if not exists (select 1 from public.room_use_items_for_me() i where i.product_id = p_product) then
    raise exception 'that is not one of this venue''s housekeeping items' using errcode = '23514';
  end if;
  insert into public.room_consumption (org_id, room_id, task_id, product_id, category, quantity, note)
  values (t.org_id, t.room_id, t.id, p_product, p_category, p_quantity, 'from the staff portal')
  returning room_consumption.id into id;
  return id;
end $$;
revoke all on function public.log_my_room_use(uuid, uuid, text, numeric) from public, anon;
grant execute on function public.log_my_room_use(uuid, uuid, text, numeric) to authenticated;
