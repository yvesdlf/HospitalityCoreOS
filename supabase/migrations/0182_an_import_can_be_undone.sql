-- ---------------------------------------------------------------------------
-- AI-001: a workbook import is remembered, so it can be undone
-- ---------------------------------------------------------------------------
-- yves, 12 December, on the open decisions: "proceed with the best solution".
--
-- The workbook import (PRD-005) creates products, preparations and dishes in
-- one go, a few dozen at a time. Until now the only way back from importing
-- the wrong file was deleting each of them by hand, and nothing said which
-- they were. The ticket's acceptance asks for rollback.
--
--   import_batches       one row per import: what file, who, when; and, once
--                        undone, who undid it, when and what happened.
--   import_batch_items   one row per record the import created, and beside
--                        it, unreadable, a fingerprint of the record as the
--                        import left it.
--
-- Why a fingerprint and not the version column: recipes.version moves only
-- when the cascade re-costs (0005), not when somebody renames a dish or
-- changes its lines, and updated_at is now() and so cannot tell two writes in
-- one transaction apart. The first draft compared versions, and the test
-- that renames a dish after importing it watched undo delete the renamed
-- dish. The fingerprint is the row, less updated_at and version, plus its
-- lines for a dish or preparation and its price for a product, so a change
-- to any of them counts.
--
-- Undo removes only what is exactly as the import left it. A dish somebody
-- has since edited is somebody's work, not the import's, and is kept and
-- listed. So is anything the rest of the system now depends on: a product a
-- dish outside the import uses, one with stock or purchasing history. Those
-- refusals already live on the tables (0176, 0177, the foreign keys); undo
-- does not reimplement them, it tries each delete as the caller and reports
-- the refusal by name. Nothing is deleted that the caller could not delete
-- by hand, because the function runs as the caller (security invoker).
--
-- Order is the reverse of creation: dishes, then preparations newest first
-- (a preparation is created after the ones it uses), then products. Each
-- delete is its own subtransaction, so one refusal does not undo the others.
--
-- An import is undone once. What undo kept stays, with the report saying why.
-- Both tables append: items are never edited or deleted, and a batch only
-- gains its undo stamp.
-- ---------------------------------------------------------------------------

create table public.import_batches (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  kind             text not null default 'WORKBOOK' check (kind in ('WORKBOOK')),
  source_name      text,
  created_by       uuid default auth.uid(),
  created_by_email text,
  created_at       timestamptz not null default now(),
  undone_at        timestamptz,
  undone_by        uuid,
  undone_by_email  text,
  undo_report      jsonb
);
create index on public.import_batches (org_id, created_at desc);

create table public.import_batch_items (
  batch_id     uuid not null references public.import_batches(id) on delete cascade,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  seq          bigint generated always as identity,
  record_kind  text not null check (record_kind in ('PRODUCT', 'SUB_RECIPE', 'RECIPE')),
  record_id    uuid not null,
  record_name  text,
  primary key (batch_id, record_kind, record_id)
);

-- Kept apart, with no grant to anybody: a hash of a row with a price in it is
-- a way to test guesses at the price. Only the definer functions below read
-- or write it, so an item cannot claim an older fingerprint and have undo
-- remove a record somebody has since changed. (The first draft kept it as a
-- column with column-level grants, and the import history's item count then
-- failed: count(*) needs the whole table.)
create table public.import_item_fingerprints (
  batch_id     uuid not null,
  record_kind  text not null,
  record_id    uuid not null,
  fingerprint  text,
  primary key (batch_id, record_kind, record_id),
  foreign key (batch_id, record_kind, record_id)
    references public.import_batch_items (batch_id, record_kind, record_id) on delete cascade
);
alter table public.import_item_fingerprints enable row level security;
revoke all on public.import_item_fingerprints from public, anon, authenticated;

create or replace function public.import_fingerprint(p_kind text, p_id uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $$
  -- Runs as the owner so the importer and the undoer, who may see different
  -- things (a product's price is behind Costs), fingerprint the same row.
  -- Nobody calls it directly and nobody reads a stored fingerprint: a hash of
  -- a row with a price in it is a way to test guesses at the price.
  select md5(case p_kind
    when 'PRODUCT' then
      (select (to_jsonb(p) - 'updated_at' - 'version')::text
              || coalesce((select (to_jsonb(c) - 'updated_at')::text from public.product_costs c where c.product_id = p.id), '')
              || (select count(*)::text from public.product_suppliers s where s.product_id = p.id)
         from public.products p where p.id = p_id)
    when 'SUB_RECIPE' then
      (select (to_jsonb(r) - 'updated_at' - 'version')::text
              || coalesce((select jsonb_agg(to_jsonb(l) - 'id' order by l.line_number)::text
                             from public.sub_recipe_lines l where l.sub_recipe_id = r.id), '')
         from public.sub_recipes r where r.id = p_id)
    when 'RECIPE' then
      (select (to_jsonb(r) - 'updated_at' - 'version')::text
              || coalesce((select jsonb_agg(to_jsonb(l) - 'id' order by l.line_number)::text
                             from public.recipe_lines l where l.recipe_id = r.id), '')
         from public.recipes r where r.id = p_id)
  end)
$$;

-- ── who, when and which version: the database says, not the caller ─────────

create or replace function public.import_batch_is_a_record()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_by_email := auth.jwt() ->> 'email';
    new.created_at := now();
    new.undone_at := null; new.undone_by := null; new.undone_by_email := null; new.undo_report := null;
    return new;
  end if;

  if old.undone_at is not null then
    raise exception 'This import was undone on %; it cannot be changed or undone again.', old.undone_at::date
      using errcode = 'check_violation';
  end if;
  if (new.id, new.org_id, new.kind, new.source_name, new.created_by, new.created_by_email, new.created_at)
     is distinct from
     (old.id, old.org_id, old.kind, old.source_name, old.created_by, old.created_by_email, old.created_at)
     or new.undone_at is null then
    raise exception 'An import is a record: the only change it takes is being undone.'
      using errcode = 'check_violation';
  end if;
  new.undone_at := now();
  new.undone_by := auth.uid();
  new.undone_by_email := auth.jwt() ->> 'email';
  return new;
end $$;

create trigger import_batches_record before insert or update on public.import_batches
  for each row execute function public.import_batch_is_a_record();

create or replace function public.import_item_names_a_record()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  b public.import_batches;
  n text;
begin
  select * into b from public.import_batches where id = new.batch_id;
  if b.undone_at is not null then
    raise exception 'This import was undone; nothing more can be added to it.' using errcode = 'check_violation';
  end if;
  new.org_id := b.org_id;
  case new.record_kind
    when 'PRODUCT'    then select name into n from public.products    where id = new.record_id and org_id = b.org_id;
    when 'SUB_RECIPE' then select name into n from public.sub_recipes where id = new.record_id and org_id = b.org_id;
    when 'RECIPE'     then select name into n from public.recipes     where id = new.record_id and org_id = b.org_id;
  end case;
  if n is null then
    raise exception 'No % with that id in this venue.', lower(replace(new.record_kind, '_', ' '))
      using errcode = 'foreign_key_violation';
  end if;
  new.record_name := n;
  return new;
end $$;

create trigger import_batch_items_record before insert on public.import_batch_items
  for each row execute function public.import_item_names_a_record();

-- After the row exists, so the fingerprint table's foreign key is satisfied.
create or replace function public.import_item_fingerprinted()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into public.import_item_fingerprints (batch_id, record_kind, record_id, fingerprint)
  values (new.batch_id, new.record_kind, new.record_id,
          public.import_fingerprint(new.record_kind, new.record_id));
  return null;
end $$;

create trigger import_batch_items_fingerprint after insert on public.import_batch_items
  for each row execute function public.import_item_fingerprinted();
revoke all on function public.import_item_fingerprinted() from public, anon, authenticated;

revoke all on function public.import_fingerprint(text, uuid) from public, anon, authenticated;

create or replace function public.import_item_unchanged(p_batch uuid, p_kind text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select public.import_fingerprint(i.record_kind, i.record_id) = f.fingerprint
    from public.import_batch_items i
    join public.import_item_fingerprints f using (batch_id, record_kind, record_id)
    join public.import_batches b on b.id = i.batch_id
   where i.batch_id = p_batch and i.record_kind = p_kind and i.record_id = p_id
     and public.auth_can_write(b.org_id)
$$;
revoke all on function public.import_item_unchanged(uuid, text, uuid) from public, anon;
grant execute on function public.import_item_unchanged(uuid, text, uuid) to authenticated;

revoke all on function public.import_batch_is_a_record() from public, anon, authenticated;
revoke all on function public.import_item_names_a_record() from public, anon, authenticated;

-- ── who may see and write them ─────────────────────────────────────────────
-- As the catalogue itself: read by the venue's members, written by those who
-- may write it. What undo may delete is decided by the catalogue's own guards.

alter table public.import_batches enable row level security;
alter table public.import_batch_items enable row level security;
revoke all on public.import_batches, public.import_batch_items from anon;
grant select, insert, update on public.import_batches to authenticated;
grant select on public.import_batch_items to authenticated;
grant insert (batch_id, record_kind, record_id) on public.import_batch_items to authenticated;

create policy import_batches_read on public.import_batches for select to authenticated
  using (org_id in (select public.auth_org_ids()));
create policy import_batches_insert on public.import_batches for insert to authenticated
  with check (public.auth_can_write(org_id));
create policy import_batches_update on public.import_batches for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));

create policy import_batch_items_read on public.import_batch_items for select to authenticated
  using (org_id in (select public.auth_org_ids()));
create policy import_batch_items_insert on public.import_batch_items for insert to authenticated
  with check (exists (select 1 from public.import_batches b
                       where b.id = batch_id and public.auth_can_write(b.org_id)));

-- ── undo ────────────────────────────────────────────────────────────────────

create or replace function public.undo_import(p_batch uuid)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
  b public.import_batches;
  it record;
  gone integer;
  removed integer := 0;
  kept jsonb := '[]'::jsonb;
  report jsonb;
begin
  select * into b from public.import_batches where id = p_batch for update;
  if b.id is null then
    raise exception 'No such import.' using errcode = 'no_data_found';
  end if;
  if b.undone_at is not null then
    raise exception 'This import was undone on %.', b.undone_at::date using errcode = 'check_violation';
  end if;

  for it in
    select seq, record_kind, record_id, record_name from public.import_batch_items where batch_id = p_batch
     order by case record_kind when 'RECIPE' then 1 when 'SUB_RECIPE' then 2 else 3 end, seq desc
  loop
    if not exists (select 1 from public.products    where id = it.record_id union all
                   select 1 from public.sub_recipes where id = it.record_id union all
                   select 1 from public.recipes     where id = it.record_id) then
      continue;  -- already deleted by hand; nothing to undo
    end if;
    if not coalesce(public.import_item_unchanged(p_batch, it.record_kind, it.record_id), false) then
      kept := kept || jsonb_build_object('kind', it.record_kind, 'name', it.record_name,
                                         'reason', 'changed since the import');
      continue;
    end if;

    begin
      case it.record_kind
        when 'PRODUCT'    then delete from public.products    where id = it.record_id;
        when 'SUB_RECIPE' then delete from public.sub_recipes where id = it.record_id;
        when 'RECIPE'     then delete from public.recipes     where id = it.record_id;
      end case;
      get diagnostics gone = row_count;
      -- Row security turns a delete the caller may not make into one that
      -- matches nothing, without an error. That is a refusal, and says so.
      if gone = 0 then
        kept := kept || jsonb_build_object('kind', it.record_kind, 'name', it.record_name,
                                           'reason', 'you may not delete it');
      else
        removed := removed + 1;
      end if;
    exception when others then
      kept := kept || jsonb_build_object('kind', it.record_kind, 'name', it.record_name,
                                         'reason', sqlerrm);
    end;
  end loop;

  -- Undo happens once, so an attempt that removed nothing at all, because
  -- every delete was refused, is not spent: it is rolled back and the import
  -- stays open for somebody who may remove what it made.
  if removed = 0 and jsonb_array_length(kept) > 0 then
    raise exception 'Nothing from this import could be removed (% %: %), so it has not been undone.',
      lower(replace(kept->0->>'kind', '_', ' ')), kept->0->>'name', kept->0->>'reason'
      using errcode = 'insufficient_privilege';
  end if;

  report := jsonb_build_object('removed', removed, 'kept', kept);
  update public.import_batches set undone_at = now(), undo_report = report where id = p_batch;
  get diagnostics gone = row_count;
  if gone = 0 then
    raise exception 'You may not undo imports in this venue.' using errcode = 'insufficient_privilege';
  end if;
  return report;
end $$;

revoke all on function public.undo_import(uuid) from public, anon;
grant execute on function public.undo_import(uuid) to authenticated;
