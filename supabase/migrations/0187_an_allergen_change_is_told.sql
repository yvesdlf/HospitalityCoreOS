-- ---------------------------------------------------------------------------
-- ALG-006: when a dish's allergens change, the chefs are told and the matrix
-- says it needs re-issuing
-- ---------------------------------------------------------------------------
-- A supplier reformulates a stock cube, a product gains milk, and every dish
-- that uses it now contains milk. The record is right (0171, 0178), but the
-- allergen matrix pinned up in the pass was printed last week, and nothing
-- told anybody to print it again. The printed matrix is what front of house
-- reads to a guest (1169/2011 Art 44: the information must be available and
-- accurate), so a stale one is the failure.
--
--   ALLERGENS_CHANGED   a notice to the venue's chefs naming the dish and
--                       what was added or removed, from contains or may
--                       contain. Once per dish per transaction, fired at
--                       commit, after may_contain has been refreshed (its
--                       deferred trigger sorts before this one), so a single
--                       save that moves both says both.
--   allergen_matrix_issues
--                       one row each time somebody issues (prints and pins)
--                       the matrix: who and when, stamped. Appends only.
--   allergen_matrix_state(org)
--                       when it was last issued, by whom, and which dishes'
--                       allergens changed since. From the field audit, so
--                       recipes.allergens and recipes.may_contain join it.
--
-- A discontinued dish is off the menu and off the matrix; it tells nobody.
-- ---------------------------------------------------------------------------

-- The kind is added in 0186: Postgres refuses a new enum value in the
-- transaction that adds it, and the registry insert below uses it.

insert into public.audited_fields (table_name, column_name, values_withheld)
values ('recipes', 'allergens', false), ('recipes', 'may_contain', false)
on conflict do nothing;

-- ── who may read which kind ─────────────────────────────────────────────────
-- notification_section (0083) is a CASE, and every kind not listed in it
-- falls to PEOPLE. PRICE_MOVED (0094) and PRODUCT_DISCONTINUED (0172) were
-- added after it and never listed, so a head chef with no People access
-- (People is staff records and leave) could not read the notice written for
-- them; this kind would have been the third. A registry, so a migration that
-- adds a kind inserts a row rather than rewriting the CASE (AGENTS.md §2).

create table public.notification_kind_sections (
  kind     public.notification_kind primary key,
  section  text not null references public.app_sections(code),
  note     text
);
alter table public.notification_kind_sections enable row level security;
grant select on public.notification_kind_sections to authenticated;
create policy notification_kind_sections_read on public.notification_kind_sections
  for select to authenticated using (true);

insert into public.notification_kind_sections (kind, section, note) values
  ('PRICE_MOVED', 'COSTS', 'A price is a cost (0166).'),
  ('PRODUCT_DISCONTINUED', 'RECIPES', 'About the dishes that use it.'),
  ('ALLERGENS_CHANGED', 'RECIPES', 'About a dish (0186).');

create or replace function public.notification_section(p_kind public.notification_kind)
returns text
language sql
stable
set search_path to ''
as $$
  select coalesce(
    (select s.section from public.notification_kind_sections s where s.kind = p_kind),
    case
      when p_kind::text in ('REQUISITION_SUBMITTED', 'REQUISITION_DECIDED', 'ORDER_SENT',
                            'ORDER_ACKNOWLEDGED', 'DELIVERY_RECORDED', 'DELIVERY_SHORT',
                            'INVOICE_ON_HOLD', 'INVOICE_APPROVED') then 'PURCHASING'
      when p_kind::text = 'REQUEST_UNANSWERED' then 'REQUESTS'
      else 'PEOPLE'
    end);
$$;

-- ── the notice ──────────────────────────────────────────────────────────────

create or replace function public.allergen_words(codes text[])
returns text
language sql
immutable
set search_path to ''
as $$
  select coalesce(string_agg(lower(replace(c, '_', ' ')), ', ' order by c), '')
    from unnest(codes) c
$$;

create or replace function public.allergen_change_notice()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  cur public.recipes;
  seen text := 'hcos.alg_notice_' || replace(new.id::text, '-', '');
  added text[]; removed text[]; may_added text[]; may_removed text[];
  parts text[] := '{}';
  line text;
  group_key text;
  grouped text;
  notice uuid;
  n integer;
begin
  if current_setting(seen, true) = txid_current()::text then
    return null;
  end if;
  -- The row as it stands at commit: may_contain has been refreshed by now.
  select * into cur from public.recipes where id = new.id;
  if cur.id is null or cur.status = 'DISCONTINUED' then
    return null;
  end if;

  select array_agg(a) into added   from unnest(coalesce(cur.allergens, '{}')) a where a <> all (coalesce(old.allergens, '{}'));
  select array_agg(a) into removed from unnest(coalesce(old.allergens, '{}')) a where a <> all (coalesce(cur.allergens, '{}'));
  select array_agg(a) into may_added   from unnest(coalesce(cur.may_contain, '{}')) a where a <> all (coalesce(old.may_contain, '{}'));
  select array_agg(a) into may_removed from unnest(coalesce(old.may_contain, '{}')) a where a <> all (coalesce(cur.may_contain, '{}'));

  if added is null and removed is null and may_added is null and may_removed is null then
    return null;
  end if;
  perform set_config(seen, txid_current()::text, true);

  if added is not null       then parts := parts || ('now contains ' || public.allergen_words(added)); end if;
  if removed is not null     then parts := parts || ('no longer contains ' || public.allergen_words(removed)); end if;
  if may_added is not null   then parts := parts || ('may now contain ' || public.allergen_words(may_added)); end if;
  if may_removed is not null then parts := parts || ('no longer may contain ' || public.allergen_words(may_removed)); end if;

  line := cur.name || ': ' || array_to_string(parts, '; ');
  group_key := 'hcos.alg_notice_org_' || replace(cur.org_id::text, '-', '');
  grouped := current_setting(group_key, true);

  -- One save can move many dishes (a product used in forty of them gains
  -- milk, and the cascade re-derives all forty in one transaction). Forty
  -- notices is noise nobody reads, so a transaction's changes share one.
  if grouped is not null and split_part(grouped, '|', 1) = txid_current()::text then
    n := split_part(grouped, '|', 3)::integer + 1;
    update public.notifications
       set subject = 'Allergens changed on ' || n || ' dishes',
           body = body || E'\n' || line
     where id = split_part(grouped, '|', 2)::uuid
    returning id into notice;
    perform set_config(group_key, txid_current()::text || '|' || notice || '|' || n, true);
    return null;
  end if;

  perform public.notify(
    cur.org_id,
    'ALLERGENS_CHANGED'::public.notification_kind,
    'Allergens changed on ' || line,
    'The allergen matrix and any printed menu that shows these dishes need re-issuing.' || E'\n' || line,
    'CHEF'::public.org_role,
    null,
    'recipes',
    cur.id);
  select id into notice from public.notifications
   where org_id = cur.org_id and kind = 'ALLERGENS_CHANGED' and entity_id = cur.id
   order by created_at desc limit 1;
  perform set_config(group_key, txid_current()::text || '|' || notice || '|1', true);
  return null;
end $$;

revoke all on function public.allergen_change_notice() from public, anon, authenticated;

-- "zzz" so that, of the deferred triggers queued by the same update,
-- recipes_may_contain_moved (0178) runs first.
create constraint trigger recipes_zzz_allergen_notice
  after update on public.recipes
  deferrable initially deferred
  for each row execute function public.allergen_change_notice();

-- ── issuing the matrix ──────────────────────────────────────────────────────

create table public.allergen_matrix_issues (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  issued_at        timestamptz not null default clock_timestamp(),
  issued_by        uuid default auth.uid(),
  issued_by_email  text,
  note             text
);
create index on public.allergen_matrix_issues (org_id, issued_at desc);

create or replace function public.allergen_matrix_issue_stamped()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is not null then
    new.issued_by := auth.uid();
    new.issued_by_email := lower(auth.jwt() ->> 'email');
    -- The clock, not the transaction's start: a change made earlier in the
    -- same transaction must count as before this issue.
    new.issued_at := clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function public.allergen_matrix_issue_stamped() from public, anon, authenticated;
create trigger allergen_matrix_issues_stamped before insert on public.allergen_matrix_issues
  for each row execute function public.allergen_matrix_issue_stamped();

alter table public.allergen_matrix_issues enable row level security;
revoke all on public.allergen_matrix_issues from anon;
grant select, insert on public.allergen_matrix_issues to authenticated;
create policy allergen_matrix_issues_read on public.allergen_matrix_issues for select to authenticated
  using (org_id in (select public.auth_org_ids()));
create policy allergen_matrix_issues_insert on public.allergen_matrix_issues for insert to authenticated
  with check (public.auth_can_write(org_id));

-- ── what changed since ──────────────────────────────────────────────────────
-- Runs as owner because the field audit is read only by those who may write
-- recipes (0126), and anybody who reads the matrix should see that it is out
-- of date. It returns dish names, which every member already reads.

create or replace function public.allergen_matrix_state(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  last public.allergen_matrix_issues;
  changed jsonb;
begin
  if not coalesce(p_org in (select public.auth_org_ids()), false) then
    raise exception 'You are not a member of this venue.' using errcode = 'insufficient_privilege';
  end if;
  select * into last from public.allergen_matrix_issues
   where org_id = p_org order by issued_at desc limit 1;

  select coalesce(jsonb_agg(name order by name), '[]'::jsonb) into changed
    from (select distinct r.name
            from public.field_changes fc
            join public.recipes r on r.id = fc.record_id
           where fc.org_id = p_org and fc.table_name = 'recipes'
             and fc.field_name in ('allergens', 'may_contain')
             and fc.action = 'UPDATE'
             and r.status <> 'DISCONTINUED'
             and last.id is not null and fc.changed_at > last.issued_at) d;

  return jsonb_build_object(
    'last_issued_at', last.issued_at,
    'last_issued_by', last.issued_by_email,
    'changed_since_issue', changed);
end $$;

revoke all on function public.allergen_matrix_state(uuid) from public, anon;
grant execute on function public.allergen_matrix_state(uuid) to authenticated;
