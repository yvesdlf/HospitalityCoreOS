-- ---------------------------------------------------------------------------
-- INC-002: comments and mentions on recipes, purchase orders and incidents
-- ---------------------------------------------------------------------------
-- A comment is readable, and writable, by whoever can read the record it is
-- on: the check is the record's own read policy, run as the caller
-- (comment_parent_visible is security invoker), so a health incident's
-- thread is as private as the incident.
--
-- Comments append; they are not edited or deleted. A conversation where an
-- earlier line can quietly change is not a record of what was said. A
-- correction is a new comment.
--
-- A mention names members by user id. Each is told, by a notice whose kind
-- carries the record's section, so the notice is unreadable to somebody who
-- cannot read the record. Mentioning somebody who is not a member of the
-- venue is refused rather than dropped.
--
-- Data model change (record_comments): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('MENTIONED_RECIPE', 'RECIPES', 'Somebody mentioned you on a recipe (0254).'),
  ('MENTIONED_ORDER', 'PURCHASING', 'Somebody mentioned you on a purchase order (0254).'),
  ('MENTIONED_INCIDENT', 'HYGIENE', 'Somebody mentioned you on an incident (0254).'),
  ('MENTIONED_HEALTH', 'PEOPLE', 'Somebody mentioned you on an injury or illness (0254).')
on conflict (kind) do nothing;

create table if not exists public.record_comments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  entity_type text not null check (entity_type in ('RECIPE', 'PURCHASE_ORDER', 'INCIDENT')),
  entity_id uuid not null,
  body text not null check (btrim(body) <> '' and length(body) <= 4000),
  mentions uuid[] not null default '{}',
  author_id uuid,
  author_email text,
  -- clock_timestamp: two comments in one transaction still have an order.
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists record_comments_entity on public.record_comments (entity_type, entity_id, created_at);

-- Invoker on purpose: the record's own read policy decides.
create or replace function public.comment_parent_visible(p_type text, p_id uuid, p_org uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case p_type
    when 'RECIPE' then exists (select 1 from public.recipes r where r.id = p_id and r.org_id = p_org)
    when 'PURCHASE_ORDER' then exists (select 1 from public.purchase_orders o where o.id = p_id and o.org_id = p_org)
    when 'INCIDENT' then exists (select 1 from public.incidents i where i.id = p_id and i.org_id = p_org)
    else false
  end;
$$;

create or replace function public.record_comments_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  outsider uuid;
begin
  new.author_id := auth.uid();
  new.author_email := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  new.created_at := clock_timestamp();
  new.mentions := coalesce((select array_agg(distinct m) from unnest(new.mentions) m where m is not null), '{}');
  select m into outsider from unnest(new.mentions) m
   where not exists (select 1 from public.organization_members om
                      where om.organization_id = new.org_id and om.user_id = m)
   limit 1;
  if outsider is not null then
    raise exception 'a mention must name a member of this venue' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.record_comments_stamp() from public, anon, authenticated;
create trigger record_comments_a_stamp before insert on public.record_comments
  for each row execute function public.record_comments_stamp();

create or replace function public.record_comments_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.notification_kind;
  what text;
begin
  if new.entity_type = 'RECIPE' then
    k := 'MENTIONED_RECIPE'; what := 'a recipe';
  elsif new.entity_type = 'PURCHASE_ORDER' then
    k := 'MENTIONED_ORDER'; what := 'a purchase order';
  elsif exists (select 1 from public.incidents i where i.id = new.entity_id and i.kind in ('INJURY', 'ILLNESS')) then
    k := 'MENTIONED_HEALTH'; what := 'an incident';
  else
    k := 'MENTIONED_INCIDENT'; what := 'an incident';
  end if;
  insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
  select new.org_id, k,
         coalesce(new.author_email, 'Somebody') || ' mentioned you on ' || what,
         left(new.body, 200), new.entity_type, new.entity_id, m
    from unnest(new.mentions) m
   where m is distinct from new.author_id;
  return null;
end $$;
revoke all on function public.record_comments_notify() from public, anon, authenticated;
create trigger record_comments_b_notify after insert on public.record_comments
  for each row execute function public.record_comments_notify();

alter table public.record_comments enable row level security;
create policy record_comments_read on public.record_comments for select to authenticated
  using (org_id in (select public.auth_org_ids())
         and public.comment_parent_visible(entity_type, entity_id, org_id));
create policy record_comments_insert on public.record_comments for insert to authenticated
  with check (org_id in (select public.auth_org_ids())
              and public.comment_parent_visible(entity_type, entity_id, org_id));
grant select, insert on public.record_comments to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('record_comments', null, 'read as the record it is on is read: its own policy decides, through comment_parent_visible')
on conflict (table_name) do nothing;
