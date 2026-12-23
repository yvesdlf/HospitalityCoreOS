-- ---------------------------------------------------------------------------
-- HSK-013: lost and found, as Gap Brief Part 2 §4.3 describes it
-- ---------------------------------------------------------------------------
-- 0056 built the register: statuses, a storage reference, a 90-day hold, and
-- a name for whoever took the item back. The brief adds three things:
--
--   - A photograph of the item. Lost property is now an attachment parent,
--     seen by whoever can see the item and added by whoever may write to
--     housekeeping. Photographs are kept one year by default: long enough to
--     answer "you gave my bag to somebody else", not so long that pictures of
--     people's belongings pile up. A venue may change that.
--   - "Retention period is configurable (default 90 days), with a disposal
--     list when it expires." The hold is now a venue setting,
--     organizations.lost_property_hold_days. lost_property_due lists what is
--     past its hold and still held.
--   - "Releasing an item requires the claimant's name and a signature or
--     photo." A return now names an image attached to the same item, either
--     a photo of the claimant with it or a signature drawn on screen and saved
--     as an image. The database checks that the image belongs to this item, so
--     a photo from another item cannot stand in.
--
-- enforce_lost_property (0056) is not rewritten: its rules are unchanged. Two
-- new triggers sit either side of it. The hold is set first (a0_ sorts before
-- enforce), and the proof is checked as well (proof sorts after it).
-- attachment_parent_org, _section and can_see_attachment have no registry, so
-- they are restated from 0250 with one line each added. Test 213 reads all
-- three back for every parent type.
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column if not exists lost_property_hold_days integer not null default 90;
alter table public.organizations drop constraint if exists organizations_lost_property_hold_days;
alter table public.organizations add constraint organizations_lost_property_hold_days
  check (lost_property_hold_days between 1 and 3650);

-- Set null, not restrict: the proof photo has a retention period like every
-- other, and the retention sweep (expired_attachments, 0059) must be able to
-- remove it. The return stays recorded: who, to whom, when.
alter table public.lost_property
  add column if not exists release_proof_id uuid references public.attachments (id) on delete set null;

create or replace function public.lost_property_hold_from_venue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.hold_until is null then
    new.hold_until := new.found_on
      + coalesce((select o.lost_property_hold_days from public.organizations o where o.id = new.org_id), 90);
  end if;
  return new;
end $$;
drop trigger if exists lost_property_a1_hold on public.lost_property;
create trigger lost_property_a1_hold before insert on public.lost_property
  for each row execute function public.lost_property_hold_from_venue();

create or replace function public.lost_property_needs_proof() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'RETURNED' and coalesce(old.status, 'HELD') <> 'RETURNED' then
    if new.release_proof_id is null then
      raise exception 'returning % needs a photo of the handover or the claimant''s signature', new.reference
        using errcode = '23514';
    end if;
    if not exists (select 1 from public.attachments a
                    where a.id = new.release_proof_id and a.parent_type = 'LOST_PROPERTY'
                      and a.parent_id = new.id and a.kind = 'IMAGE') then
      raise exception 'the proof for % must be an image attached to that item', new.reference
        using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists lost_property_proof on public.lost_property;
create trigger lost_property_proof before insert or update on public.lost_property
  for each row execute function public.lost_property_needs_proof();

create or replace view public.lost_property_due with (security_invoker = true) as
  select l.id, l.org_id, l.reference, l.description, l.found_on, l.hold_until, l.storage_ref,
         public.venue_today(l.org_id) - l.hold_until as days_past_hold
    from public.lost_property l
   where l.status = 'HELD' and l.hold_until <= public.venue_today(l.org_id);
grant select on public.lost_property_due to authenticated;

-- ── Attachment parent wiring, 0250's bodies plus LOST_PROPERTY ─────────────
create or replace function public.can_see_attachment(p_type text, p_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    case p_type
      when 'WORK_ORDER'     then exists (select 1 from public.work_orders w where w.id = p_id)
      when 'HACCP_RECORD'   then exists (select 1 from public.haccp_records h where h.id = p_id)
      when 'STOCK_MOVEMENT' then exists (select 1 from public.stock_movements m where m.id = p_id)
      when 'REQUEST'        then exists (select 1 from public.requests r where r.id = p_id)
      when 'GOODS_RECEIPT'  then exists (select 1 from public.goods_receipts g where g.id = p_id)
      when 'CHECKLIST_RUN'  then exists (select 1 from public.checklist_runs c where c.id = p_id)
      when 'INCIDENT'       then exists (select 1 from public.incidents i where i.id = p_id)
      when 'LOST_PROPERTY'  then exists (select 1 from public.lost_property l where l.id = p_id)
    end, false);
$$;

create or replace function public.attachment_parent_org(p_type text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'WORK_ORDER'     then (select w.org_id from public.work_orders w where w.id = p_id)
    when 'HACCP_RECORD'   then (select h.org_id from public.haccp_records h where h.id = p_id)
    when 'STOCK_MOVEMENT' then (select m.org_id from public.stock_movements m where m.id = p_id)
    when 'REQUEST'        then (select r.org_id from public.requests r where r.id = p_id)
    when 'GOODS_RECEIPT'  then (select g.org_id from public.goods_receipts g where g.id = p_id)
    when 'CHECKLIST_RUN'  then (select c.org_id from public.checklist_runs c where c.id = p_id)
    when 'INCIDENT'       then (select i.org_id from public.incidents i where i.id = p_id)
    when 'LOST_PROPERTY'  then (select l.org_id from public.lost_property l where l.id = p_id)
  end;
$$;

create or replace function public.attachment_parent_section(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type
    when 'WORK_ORDER'     then 'MAINTENANCE'
    when 'HACCP_RECORD'   then 'HYGIENE'
    when 'STOCK_MOVEMENT' then 'INVENTORY'
    when 'REQUEST'        then 'REQUESTS'
    when 'GOODS_RECEIPT'  then 'PURCHASING'
    when 'CHECKLIST_RUN'  then 'HYGIENE'
    when 'INCIDENT'       then 'HYGIENE'
    when 'LOST_PROPERTY'  then 'HOUSEKEEPING'
  end;
$$;

create or replace function public.seed_lost_property_media(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.attachment_retention (org_id, parent_type, kind, keep_days)
  values (p_org, 'LOST_PROPERTY', 'IMAGE', 365),
         (p_org, 'LOST_PROPERTY', 'VIDEO', 365)
  on conflict (org_id, parent_type, kind) do nothing;
end $$;
revoke execute on function public.seed_lost_property_media(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
values (116, 'seed_lost_property_media', 'Retention for lost-property photographs, one year. 0300.')
on conflict do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_lost_property_media(o.id);
  end loop;
end $$;

select public.agent_guard_all();
