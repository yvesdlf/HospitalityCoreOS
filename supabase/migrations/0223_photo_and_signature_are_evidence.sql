-- ---------------------------------------------------------------------------
-- NOT-005: a checklist form is checked when it is saved, and a photo or a
-- signature answer is the picture, not the word "done"
-- ---------------------------------------------------------------------------
-- 0102 stored a form's questions as jsonb and judged answers by type, and for
-- photo and signature "answering is passing": any text at all passed. So a
-- closing check that asks for a photograph of the locked door was satisfied by
-- typing "x". That is the failure §8 of AGENTS.md warns about in another
-- setting: a confident record of something nobody saw.
--
-- Now a photo or signature answer must name an attachment of this run (a
-- photograph, or the image of a signature drawn on the screen). The run
-- becomes an attachment parent, guarded by HYGIENE like the run itself.
--
-- And a form is checked when saved: every item has a key, a label and a known
-- type; keys are unique; a choice has options; a range is the right way round.
-- A builder screen will always write good forms; an import or an API call is
-- what the check is for.
-- ---------------------------------------------------------------------------

-- ── The form is checked when saved ─────────────────────────────────────────
create or replace function public.check_checklist_items()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  i jsonb;
  t text;
  dup text;
begin
  for i in select * from jsonb_array_elements(new.items) loop
    if jsonb_typeof(i) <> 'object' then
      raise exception 'every checklist item is an object';
    end if;
    if coalesce(btrim(i ->> 'key'), '') = '' then
      raise exception 'a checklist item has no key';
    end if;
    if coalesce(btrim(i ->> 'label'), '') = '' then
      raise exception 'item % has no question', i ->> 'key';
    end if;
    t := i ->> 'type';
    if t is null or t not in ('yes_no', 'number', 'temperature', 'text', 'choice', 'photo', 'signature') then
      raise exception 'item % has an unknown type %', i ->> 'key', coalesce(t, '(none)');
    end if;
    if t = 'choice' and (jsonb_typeof(i -> 'options') is distinct from 'array'
                         or jsonb_array_length(i -> 'options') < 2) then
      raise exception 'item % is a choice with fewer than two options', i ->> 'key';
    end if;
    if t in ('number', 'temperature') and i ->> 'min' is not null and i ->> 'max' is not null
       and (i ->> 'min')::numeric > (i ->> 'max')::numeric then
      raise exception 'item % has its lowest allowed value above its highest', i ->> 'key';
    end if;
  end loop;

  select x.k into dup from (
    select e ->> 'key' as k from jsonb_array_elements(new.items) e
  ) x group by x.k having count(*) > 1 limit 1;
  if dup is not null then
    raise exception 'two items share the key %', dup
      using hint = 'An answer refers to its item by key, so a key must be unique.';
  end if;
  return new;
end $$;

drop trigger if exists checklist_forms_zy_items on checklist_forms;
create trigger checklist_forms_zy_items before insert or update of items on checklist_forms
  for each row execute function public.check_checklist_items();

-- ── A photo or signature answer is an attachment of this run ───────────────
/*
 * A separate trigger rather than a restatement of assess_checklist_answer
 * (0102): it adds a condition and changes nothing that function decides.
 * Named to sort after checklist_answers_zz_assess.
 */
create or replace function public.require_checklist_evidence()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t text;
  att uuid;
begin
  if new.value is null or btrim(new.value) = '' then
    return new;
  end if;
  select i ->> 'type' into t
    from public.checklist_runs r, jsonb_array_elements(r.items_at_the_time) i
   where r.id = new.run_id and i ->> 'key' = new.item_key
   limit 1;
  if t not in ('photo', 'signature') then
    return new;
  end if;

  begin
    att := btrim(new.value)::uuid;
  exception when others then
    raise exception '% needs a picture, not text', new.item_key
      using hint = 'Attach the photograph or the signature to the run, and answer with its id.';
  end;
  if not exists (
    select 1 from public.attachments a
     where a.id = att and a.parent_type = 'CHECKLIST_RUN' and a.parent_id = new.run_id
       and a.kind = 'IMAGE'
  ) then
    raise exception '% needs a picture attached to this run', new.item_key;
  end if;
  return new;
end $$;

drop trigger if exists checklist_answers_zzz_evidence on checklist_answers;
create trigger checklist_answers_zzz_evidence before insert or update on checklist_answers
  for each row execute function public.require_checklist_evidence();

-- ── The run as an attachment parent ─────────────────────────────────────────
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
  end;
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
  end;
$$;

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
    end, false);
$$;

-- Kept as long as a HACCP record's (0067): a closing check is the same kind
-- of evidence an environmental health officer asks for.
create or replace function public.seed_checklist_media(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.attachment_retention (org_id, parent_type, kind, keep_days)
  values (p_org, 'CHECKLIST_RUN', 'IMAGE', 1825),
         (p_org, 'CHECKLIST_RUN', 'VIDEO', 180)
  on conflict (org_id, parent_type, kind) do nothing;
end;
$$;
revoke execute on function public.seed_checklist_media(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
values (103, 'seed_checklist_media', 'Retention for checklist photographs and signatures. 0223.')
on conflict do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_checklist_media(o.id);
  end loop;
end $$;
