-- ---------------------------------------------------------------------------
-- AUD-002 · Every save of a product, recipe, sub-recipe or menu is a
-- numbered, immutable snapshot
-- ---------------------------------------------------------------------------
-- `field_changes` (0090s) says which field changed from what to what. It
-- cannot answer "what did this recipe say on the 3rd", because a recipe is
-- its header and its lines, and the lines are not audited fields. A version
-- is the whole thing as it stood when somebody saved it.
--
-- One version per entity per transaction. A recipe save is a header update
-- and several line writes, often in separate statements; a row trigger would
-- take a version per statement and the history would show five half-saved
-- recipes for one press of Save. So the trigger is a deferred constraint
-- trigger: it runs at commit, when the whole save is in, and the first one to
-- fire for an entity in that transaction takes the snapshot and the rest find
-- it already taken. "That transaction" is the transaction and the statement
-- that fired them, so a test that saves twice in one transaction with SET
-- CONSTRAINTS ALL IMMEDIATE gets two versions, as two commits would.
--
-- A save that changes nothing a person could read (the optimistic-lock
-- counter, updated_at, a cost recalculated elsewhere) is not a version.
--
-- Costs are not in the snapshot because they are not on these rows (0166):
-- anybody who can read a recipe can read its versions without learning what
-- it costs.
--
-- Deleting a recipe leaves its versions. There is no foreign key to the
-- entity, on purpose: the history of a thing that was deleted is the history
-- somebody will most want.
-- ---------------------------------------------------------------------------

create table public.entity_versions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  entity_type text not null check (entity_type in ('products', 'recipes', 'sub_recipes', 'menus')),
  entity_id uuid not null,
  version_no integer not null check (version_no > 0),
  snapshot jsonb not null,
  saved_by uuid,
  saved_by_email text,
  saved_at timestamptz not null default now(),
  -- The save this version belongs to: the transaction, and the statement in
  -- it that ran the deferred triggers (COMMIT, or SET CONSTRAINTS ... IMMEDIATE).
  xact bigint not null default txid_current(),
  taken_at timestamptz not null default statement_timestamp(),
  unique (entity_type, entity_id, version_no)
);
create index entity_versions_entity on public.entity_versions (entity_type, entity_id, version_no desc);

comment on table public.entity_versions is
  'Full snapshot of a product, recipe, sub-recipe or menu at each save; numbered from 1 per entity; never updated or deleted.';

alter table public.entity_versions enable row level security;
/*
 * Readable on the same terms as the thing itself: the catalogue is shared
 * with every member (section_read_rules lists it as shared), menus need Menu.
 */
create policy entity_versions_read on public.entity_versions for select to authenticated
  using (case entity_type
           when 'menus' then public.can_read_section('MENU', org_id)
           else org_id in (select public.auth_org_ids())
         end);
grant select on public.entity_versions to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because)
values ('entity_versions', null,
        'follows the entity: catalogue versions are read like the catalogue, menu versions need MENU (in the policy)')
on conflict (table_name) do nothing;

/*
 * Immutable even to the table owner, which ignores grants. The one delete
 * allowed is the organisation's own cascade, when the venue no longer exists.
 */
create or replace function public.entity_versions_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'a version is a record of what was saved and cannot be changed'
    using errcode = 'insufficient_privilege';
end $$;
create trigger entity_versions_immutable before update or delete on public.entity_versions
  for each row execute function public.entity_versions_immutable();

-- ── The snapshot ───────────────────────────────────────────────────────────

/*
 * Columns that move without anybody changing what the thing says. Left in
 * the snapshot, so the version shows them; left out of the comparison.
 */
create or replace function public.version_comparable(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select (p - 'version' - 'updated_at')
         || case when p ? 'lines'
                 then jsonb_build_object('lines',
                        coalesce((select jsonb_agg(l - 'id' order by l ->> 'line_number', l ->> 'sort_order', l ->> 'id')
                                    from jsonb_array_elements(p -> 'lines') l), '[]'::jsonb))
                 else '{}'::jsonb end;
$$;

create or replace function public.entity_snapshot(p_type text, p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'products' then (select to_jsonb(p) from public.products p where p.id = p_id)
    when 'recipes' then (
      select to_jsonb(r) || jsonb_build_object('lines', coalesce(
               (select jsonb_agg(to_jsonb(l) - 'org_id' - 'recipe_id' order by l.line_number)
                  from public.recipe_lines l where l.recipe_id = r.id), '[]'::jsonb))
        from public.recipes r where r.id = p_id)
    when 'sub_recipes' then (
      select to_jsonb(s) || jsonb_build_object('lines', coalesce(
               (select jsonb_agg(to_jsonb(l) - 'org_id' - 'sub_recipe_id' order by l.line_number)
                  from public.sub_recipe_lines l where l.sub_recipe_id = s.id), '[]'::jsonb))
        from public.sub_recipes s where s.id = p_id)
    when 'menus' then (
      select to_jsonb(m) || jsonb_build_object('lines', coalesce(
               (select jsonb_agg(to_jsonb(i) - 'org_id' - 'menu_id' order by i.sort_order, i.id)
                  from public.menu_items i where i.menu_id = m.id), '[]'::jsonb))
        from public.menus m where m.id = p_id)
  end;
$$;

create or replace function public.take_entity_version(p_type text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  snap jsonb;
  last record;
begin
  -- Two saves of one recipe committing together would otherwise both read
  -- version 4 as the latest and both write 5.
  perform pg_advisory_xact_lock(hashtextextended(p_type || ':' || p_id::text, 0));

  select v.version_no, v.snapshot, v.xact, v.taken_at into last
    from public.entity_versions v
   where v.entity_type = p_type and v.entity_id = p_id
   order by v.version_no desc limit 1;

  if last.xact = txid_current() and last.taken_at = statement_timestamp() then
    return;  -- this save already has its version
  end if;

  snap := public.entity_snapshot(p_type, p_id);
  if snap is null then
    return;  -- deleted in this transaction; the last version stands
  end if;
  if last.snapshot is not null
     and public.version_comparable(last.snapshot) = public.version_comparable(snap) then
    return;
  end if;

  insert into public.entity_versions (org_id, entity_type, entity_id, version_no, snapshot,
                                      saved_by, saved_by_email)
  values ((snap ->> 'org_id')::uuid, p_type, p_id, coalesce(last.version_no, 0) + 1, snap,
          auth.uid(), nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''));
end $$;
revoke all on function public.take_entity_version(text, uuid) from public, anon, authenticated;

create or replace function public.version_on_commit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  id uuid;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  id := case tg_argv[1]
          when 'self' then r.id
          when 'recipe_id' then (to_jsonb(r) ->> 'recipe_id')::uuid
          when 'sub_recipe_id' then (to_jsonb(r) ->> 'sub_recipe_id')::uuid
          when 'menu_id' then (to_jsonb(r) ->> 'menu_id')::uuid
        end;
  if id is not null then
    perform public.take_entity_version(tg_argv[0], id);
  end if;
  return null;
end $$;

create constraint trigger products_version after insert or update on public.products
  deferrable initially deferred for each row execute function public.version_on_commit('products', 'self');
create constraint trigger recipes_version after insert or update on public.recipes
  deferrable initially deferred for each row execute function public.version_on_commit('recipes', 'self');
create constraint trigger recipe_lines_version after insert or update or delete on public.recipe_lines
  deferrable initially deferred for each row execute function public.version_on_commit('recipes', 'recipe_id');
create constraint trigger sub_recipes_version after insert or update on public.sub_recipes
  deferrable initially deferred for each row execute function public.version_on_commit('sub_recipes', 'self');
create constraint trigger sub_recipe_lines_version after insert or update or delete on public.sub_recipe_lines
  deferrable initially deferred for each row execute function public.version_on_commit('sub_recipes', 'sub_recipe_id');
create constraint trigger menus_version after insert or update on public.menus
  deferrable initially deferred for each row execute function public.version_on_commit('menus', 'self');
create constraint trigger menu_items_version after insert or update or delete on public.menu_items
  deferrable initially deferred for each row execute function public.version_on_commit('menus', 'menu_id');

/*
 * Everything that exists when this runs gets its version 1, so the first
 * edit after it has something to differ from. A function body would be the
 * place for starting data (AGENTS.md §6), but this is not a default for new
 * venues: a venue created later has no rows to snapshot, and its first save
 * is its version 1.
 */
insert into public.entity_versions (org_id, entity_type, entity_id, version_no, snapshot)
select (s ->> 'org_id')::uuid, t, i, 1, s
  from (
    select 'products' t, id i, public.entity_snapshot('products', id) s from public.products
    union all select 'recipes', id, public.entity_snapshot('recipes', id) from public.recipes
    union all select 'sub_recipes', id, public.entity_snapshot('sub_recipes', id) from public.sub_recipes
    union all select 'menus', id, public.entity_snapshot('menus', id) from public.menus
  ) x
 where s ->> 'org_id' is not null;

-- ── IAM-001 finding 5 ─────────────────────────────────────────────────────
-- 0166 updated a read-rule row for product_supplier_costs that never
-- existed, so 25_section_reads could not see the table.
insert into public.section_read_rules (table_name, section_code)
values ('product_supplier_costs', 'COSTS')
on conflict (table_name) do update set section_code = excluded.section_code;
