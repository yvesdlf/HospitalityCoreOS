-- ---------------------------------------------------------------------------
-- DOC-001 / DOC-002: documents kept on a supplier, product or recipe, seen by
-- whoever can see the record
-- ---------------------------------------------------------------------------
-- A supplier's food-safety certificate and insurance, a product's
-- specification sheet, a recipe's validated cooking method. Asset papers have
-- had this since 0196. This is the same shape for the records the spec names.
--
--   documents         the register: parent (SUPPLIER, PRODUCT, RECIPE and
--                     its id), kind, title, file, an optional expiry date.
--                     Rows are not deleted: last year's certificate is the
--                     evidence that last year was covered. A renewal is a
--                     new document beside it.
--   'documents'       private bucket, 25 MB. PDF, images, Word, plain text.
--                     Paths are <org>/<parent type>/<parent id>/<file>.
--                     Links are signed per request.
--
-- DOC-002, visibility follows the parent. The read policy is an EXISTS on
-- the parent table run as the caller (document_parent_visible is invoker).
-- So a document is visible to exactly whoever the parent's own policy lets
-- see the record, and stops being visible the moment that changes. No second
-- copy of anybody's access to drift. The file follows the row: the storage
-- read policy asks whether the caller can see a documents row for that path.
-- Writing needs write on the parent's section (SUPPLIERS for a supplier,
-- RECIPES for a product or recipe, as their own guards use), at the parent's
-- own venue.
--
-- Changing a document's title, kind or expiry follows yves's standing rule:
-- the executive chef's permission (kitchen_approver_ok), stamped with who and
-- when.
--
-- Expiry: chase_record_document_expiries(), daily. As 0196, a document is
-- told at 90, 30 and 7 days unless a later document of the same kind on the
-- same record outlasts it. The notice is filed under the parent's section.
--
-- Scanning uploads for malware is not done here. There is no provider, and
-- sending a venue's files to one is a decision for yves (DECISIONS). The
-- bucket's type and size limits are the control meanwhile.
--
-- Data model change (documents): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 26214400,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'])
on conflict (id) do nothing;

create or replace function public.document_parent_visible(p_type text, p_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(case p_type
    when 'SUPPLIER' then exists (select 1 from public.suppliers s where s.id = p_id)
    when 'PRODUCT'  then exists (select 1 from public.products p where p.id = p_id)
    when 'RECIPE'   then exists (select 1 from public.recipes r where r.id = p_id)
  end, false);
$$;

create or replace function public.document_parent_org(p_type text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'SUPPLIER' then (select s.org_id from public.suppliers s where s.id = p_id)
    when 'PRODUCT'  then (select p.org_id from public.products p where p.id = p_id)
    when 'RECIPE'   then (select r.org_id from public.recipes r where r.id = p_id)
  end;
$$;
revoke all on function public.document_parent_org(text, uuid) from public, anon;
grant execute on function public.document_parent_org(text, uuid) to authenticated;

create or replace function public.document_parent_section(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type when 'SUPPLIER' then 'SUPPLIERS' when 'PRODUCT' then 'RECIPES' when 'RECIPE' then 'RECIPES' end;
$$;

create or replace function public.can_file_document(p_type text, p_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.document_parent_visible(p_type, p_id)
     and public.auth_can_write(public.document_parent_org(p_type, p_id))
     and public.can_write_section(public.document_parent_section(p_type), public.document_parent_org(p_type, p_id));
$$;

create table if not exists public.documents (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  parent_type       text not null check (parent_type in ('SUPPLIER', 'PRODUCT', 'RECIPE')),
  parent_id         uuid not null,
  kind              text not null check (kind in ('CERTIFICATE', 'SPECIFICATION', 'CONTRACT', 'INSURANCE', 'METHOD', 'OTHER')),
  title             text not null check (btrim(title) <> ''),
  object_path       text not null unique,
  file_name         text not null check (btrim(file_name) <> ''),
  mime_type         text,
  byte_size         bigint check (byte_size is null or byte_size > 0),
  expires_on        date,
  uploaded_by_email text,
  uploaded_at       timestamptz not null default clock_timestamp(),
  changed_by_email  text,
  changed_at        timestamptz
);
create index if not exists documents_parent_idx on public.documents (parent_type, parent_id, kind, expires_on desc);

create or replace function public.document_is_filed_right()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p_org uuid := public.document_parent_org(new.parent_type, new.parent_id);
  me text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
begin
  if tg_op = 'INSERT' then
    if p_org is null then
      raise exception 'there is no % to file this under', lower(new.parent_type)
        using hint = 'Save the record first; the document belongs to it.';
    end if;
    -- Permission first, so a refusal says why rather than tripping on a
    -- path built from a record the caller cannot see.
    if auth.uid() is not null and not public.can_file_document(new.parent_type, new.parent_id) then
      raise exception 'you do not have edit access to this %', lower(new.parent_type) using errcode = '42501';
    end if;
    new.org_id := p_org;
    if coalesce(position(p_org::text || '/' || new.parent_type || '/' || new.parent_id::text || '/' in new.object_path), 0) <> 1 then
      raise exception 'the file is not stored under the record it belongs to'
        using hint = 'The path is <organisation>/<parent type>/<parent id>/<file>.';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = new.object_path) then
      raise exception 'there is no file at % yet', new.object_path
        using hint = 'Upload the file first, then record it.';
    end if;
    new.uploaded_by_email := coalesce(me, new.uploaded_by_email);
    new.uploaded_at := clock_timestamp();
    new.changed_by_email := null;
    new.changed_at := null;
    return new;
  end if;

  if (new.org_id, new.parent_type, new.parent_id, new.object_path, new.file_name, new.mime_type, new.byte_size,
      new.uploaded_by_email, new.uploaded_at)
     is distinct from (old.org_id, old.parent_type, old.parent_id, old.object_path, old.file_name, old.mime_type,
      old.byte_size, old.uploaded_by_email, old.uploaded_at) then
    raise exception 'the file and where it is filed cannot be changed; upload a new document' using errcode = '23514';
  end if;
  if auth.uid() is not null and not public.kitchen_approver_ok(old.org_id) then
    raise exception 'only the executive chef (the kitchen''s approver) or their deputy can change a filed document'
      using errcode = '42501';
  end if;
  new.changed_by_email := me;
  new.changed_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.document_is_filed_right() from public, anon, authenticated;
create trigger documents_filed_right before insert or update on public.documents
  for each row execute function public.document_is_filed_right();

alter table public.documents enable row level security;
create policy documents_read on public.documents for select to authenticated
  using (public.document_parent_visible(parent_type, parent_id));
create policy documents_insert on public.documents for insert to authenticated
  with check (public.can_file_document(parent_type, parent_id));
create policy documents_update on public.documents for update to authenticated
  using (public.can_file_document(parent_type, parent_id))
  with check (public.can_file_document(parent_type, parent_id));
grant select, insert on public.documents to authenticated;
grant update (title, kind, expires_on) on public.documents to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('documents', null, 'Follows its parent record: a supplier, product or recipe (DOC-002, 0262)')
on conflict (table_name) do nothing;

-- The file follows its row.
create policy documents_file_read on storage.objects for select
  using (bucket_id = 'documents'
         and exists (select 1 from public.documents d where d.object_path = name));
create policy documents_file_write on storage.objects for insert
  with check (bucket_id = 'documents'
              and public.can_file_document(split_part(name, '/', 2), public.storage_path_uuid(name, 3))
              and public.storage_path_org(name) = public.document_parent_org(split_part(name, '/', 2), public.storage_path_uuid(name, 3)));

insert into public.notification_kind_sections (kind, section, note) values
  ('SUPPLIER_DOCUMENT_EXPIRING', 'SUPPLIERS', 'A supplier''s certificate or document (0262).'),
  ('CATALOGUE_DOCUMENT_EXPIRING', 'RECIPES', 'A product''s or recipe''s document (0262).')
on conflict (kind) do nothing;

alter table public.expiry_alerts_sent drop constraint if exists expiry_alerts_sent_subject_type_check;
alter table public.expiry_alerts_sent add constraint expiry_alerts_sent_subject_type_check
  check (subject_type in ('asset_warranty', 'contract_end', 'contract_notice', 'asset_document', 'record_document'));

create or replace function public.chase_record_document_expiries()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  reached integer;
  n integer := 0;
begin
  for d in
    select doc.id, doc.org_id, doc.title, doc.expires_on, doc.parent_type,
           coalesce(s.name, p.name, r.name) as parent_name
      from public.documents doc
      left join public.suppliers s on doc.parent_type = 'SUPPLIER' and s.id = doc.parent_id
      left join public.products p on doc.parent_type = 'PRODUCT' and p.id = doc.parent_id
      left join public.recipes r on doc.parent_type = 'RECIPE' and r.id = doc.parent_id
     where doc.expires_on is not null
       and doc.expires_on >= current_date
       and not exists (select 1 from public.documents later
                        where later.parent_type = doc.parent_type and later.parent_id = doc.parent_id
                          and later.kind = doc.kind and later.id <> doc.id and later.expires_on > doc.expires_on)
  loop
    reached := case when d.expires_on - current_date <= 7 then 7
                    when d.expires_on - current_date <= 30 then 30
                    when d.expires_on - current_date <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent x
                           where x.subject_type = 'record_document' and x.subject_id = d.id
                             and x.for_date = d.expires_on and x.threshold <= reached);
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select 'record_document', d.id, d.expires_on, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    perform public.notify(
      d.org_id,
      (case when d.parent_type = 'SUPPLIER' then 'SUPPLIER_DOCUMENT_EXPIRING' else 'CATALOGUE_DOCUMENT_EXPIRING' end)::public.notification_kind,
      format('%s for %s expires in %s days', d.title, coalesce(d.parent_name, 'a record'), d.expires_on - current_date),
      format('It runs out on %s. Ask for the renewal, then file the new one beside it.', d.expires_on),
      null, null, 'documents', d.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.chase_record_document_expiries() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('chase-record-document-expiries');
exception when others then
  null;
end $$;
select cron.schedule('chase-record-document-expiries', '25 6 * * *', $job$ select public.chase_record_document_expiries() $job$);
