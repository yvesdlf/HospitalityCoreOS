-- ---------------------------------------------------------------------------
-- AST-004: an asset's manuals and certificates, kept with it, and told
-- before a certificate runs out
-- ---------------------------------------------------------------------------
-- The gas safety certificate, the extinguisher service, the lift's thorough
-- examination: an inspector asks for them, and a lapsed one can close a
-- kitchen. They lived in a drawer.
--
--   asset-documents   private bucket, 25 MB, PDFs, images, Word, text.
--                     Paths are <org>/<asset>/<file>. Read with maintenance
--                     read, written with maintenance write. Links are signed
--                     per request (createSignedUrl), never public.
--   asset_documents   the register. Not deleted: last year's certificate is
--                     the evidence that the asset was covered last year. A
--                     renewal is a new document beside it.
--   chase_document_expiries()  daily. A document with an expiry date, that
--                     no later document of the same kind on the same asset
--                     outlasts, is told at 90, 30 and 7 days, using 0193's
--                     record of what was told.
-- To the ADMIN audience: renewing a certificate is booking a contractor,
-- which the duty manager does (DECISIONS.md, 2026-12-13).
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('asset-documents', 'asset-documents', false, 26214400,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'])
on conflict (id) do nothing;

create policy asset_documents_file_read on storage.objects for select
  using (bucket_id = 'asset-documents' and public.can_read_section('MAINTENANCE', public.storage_path_org(name)));
create policy asset_documents_file_write on storage.objects for insert
  with check (bucket_id = 'asset-documents'
              and public.auth_can_write(public.storage_path_org(name))
              and public.can_write_section('MAINTENANCE', public.storage_path_org(name)));

create table public.asset_documents (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  asset_id          uuid not null references public.assets(id) on delete cascade,
  kind              text not null check (kind in ('MANUAL', 'CERTIFICATE', 'SERVICE_REPORT', 'WARRANTY', 'OTHER')),
  title             text not null check (btrim(title) <> ''),
  object_path       text not null unique,
  file_name         text not null check (btrim(file_name) <> ''),
  mime_type         text,
  byte_size         bigint check (byte_size is null or byte_size > 0),
  expires_on        date,
  uploaded_by_email text,
  uploaded_at       timestamptz not null default clock_timestamp()
);
create index asset_documents_asset_idx on public.asset_documents (asset_id, kind, expires_on desc);

create or replace function public.asset_document_is_filed_right()
returns trigger language plpgsql security definer set search_path to '' as $$
declare a_org uuid;
begin
  select org_id into a_org from public.assets where id = new.asset_id;
  if a_org is null then
    raise exception 'that asset does not exist';
  end if;
  if new.org_id is not null and new.org_id <> a_org then
    raise exception 'the asset belongs to another venue';
  end if;
  new.org_id := a_org;
  -- The row points at a file in the asset's own folder, so a document row
  -- cannot be made to hand out another venue's (or another asset's) file
  -- through a link signed for this one.
  if split_part(new.object_path, '/', 1) <> a_org::text
     or split_part(new.object_path, '/', 2) <> new.asset_id::text then
    raise exception 'the file must be stored under this asset''s folder'
      using hint = 'Expected <venue>/<asset>/<file name>.';
  end if;
  if auth.uid() is not null then
    new.uploaded_by_email := auth.jwt() ->> 'email';
  end if;
  return new;
end $$;
create trigger asset_documents_a_filed_right before insert on public.asset_documents
  for each row execute function public.asset_document_is_filed_right();
create trigger asset_documents_section_guard before insert or update on public.asset_documents
  for each row execute function public.require_section_write('MAINTENANCE');

insert into public.section_read_rules (table_name, section_code)
values ('asset_documents', 'MAINTENANCE')
on conflict (table_name) do update set section_code = 'MAINTENANCE', shared_because = null;

alter table public.asset_documents enable row level security;
create policy asset_documents_read on public.asset_documents for select
  using (can_read_section('MAINTENANCE', org_id));
create policy asset_documents_insert on public.asset_documents for insert
  with check (auth_can_write(org_id));
-- A title or expiry typed wrong is corrected; the file and the asset are not
-- moved: a different file is a different document.
create policy asset_documents_update on public.asset_documents for update
  using (auth_can_write(org_id)) with check (auth_can_write(org_id));
revoke delete, truncate on public.asset_documents from anon, authenticated;
revoke update on public.asset_documents from anon, authenticated;
grant select, insert on public.asset_documents to authenticated;
grant update (title, kind, expires_on) on public.asset_documents to authenticated;

insert into public.notification_kind_sections (kind, section, note)
values ('DOCUMENT_EXPIRING', 'MAINTENANCE', 'An asset''s certificate or document (0196).');

alter table public.expiry_alerts_sent drop constraint expiry_alerts_sent_subject_type_check;
alter table public.expiry_alerts_sent add constraint expiry_alerts_sent_subject_type_check
  check (subject_type in ('asset_warranty', 'contract_end', 'contract_notice', 'asset_document'));

create or replace function public.chase_document_expiries()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  d record;
  reached integer;
  n integer := 0;
begin
  for d in
    select doc.id, doc.org_id, doc.title, doc.expires_on, a.name as asset_name
      from public.asset_documents doc
      join public.assets a on a.id = doc.asset_id and a.status <> 'DISPOSED'
     where doc.expires_on is not null
       and doc.expires_on >= current_date
       -- A renewal uploaded beside it answers it.
       and not exists (select 1 from public.asset_documents later
                        where later.asset_id = doc.asset_id and later.kind = doc.kind
                          and later.id <> doc.id and later.expires_on > doc.expires_on)
  loop
    reached := case when d.expires_on - current_date <= 7 then 7
                    when d.expires_on - current_date <= 30 then 30
                    when d.expires_on - current_date <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent s
                           where s.subject_type = 'asset_document' and s.subject_id = d.id
                             and s.for_date = d.expires_on and s.threshold <= reached);
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select 'asset_document', d.id, d.expires_on, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    perform public.notify(
      d.org_id, 'DOCUMENT_EXPIRING'::public.notification_kind,
      format('%s for %s expires in %s days', d.title, d.asset_name, d.expires_on - current_date),
      format('It runs out on %s. Book the renewal, then upload the new one to the asset.', d.expires_on),
      'ADMIN'::public.org_role, null, 'asset_documents', d.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.chase_document_expiries() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('chase-document-expiries');
exception when others then
  null;
end $$;
select cron.schedule('chase-document-expiries', '20 6 * * *', $job$ select public.chase_document_expiries() $job$);
