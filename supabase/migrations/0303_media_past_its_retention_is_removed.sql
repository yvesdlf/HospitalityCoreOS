-- ---------------------------------------------------------------------------
-- Photographs and videos past their retention are removed
-- ---------------------------------------------------------------------------
-- 0059 gave every attachment a delete_after from its venue's retention
-- table, and wrote expired_attachments() to find the ones past it. It said
-- plainly that nothing called it, because there was no scheduler and no
-- way to delete a stored file. Both exist now: pg_cron since 0245, and the
-- storage_deletions queue that drain_storage_deletions() sends to the
-- storage API (0080, 0089).
--
-- So a venue's retention promise was computed on every row and kept by
-- none. Photographs of guests' belongings (0300), of staff in a kiosk
-- (0270 has its own sweep) and of incidents were kept for ever, whatever
-- the venue had set. GDPR Art 5(1)(e): personal data kept no longer than
-- necessary for the purpose.
--
-- sweep_expired_attachments() queues each expired file for deletion from
-- storage, writes a line to attachment_expiries saying a file was there and
-- when it went, and removes the attachment row. The record it was attached
-- to stays. Anything that pointed at the file is set null by its foreign key,
-- as lost_property.release_proof_id is (0300). It runs daily.
--
-- A file that must outlive its retention because of a claim or an
-- investigation needs a hold. There is no hold yet; until there is, a venue
-- lengthens its retention for that kind of record. This is noted as a gap.
-- ---------------------------------------------------------------------------

create table if not exists public.attachment_expiries (
  attachment_id     uuid primary key,
  org_id            uuid not null references public.organizations (id) on delete cascade,
  parent_type       public.attachment_parent not null,
  parent_id         uuid not null,
  kind              public.attachment_kind not null,
  file_name         text not null,
  uploaded_at       timestamptz not null,
  uploaded_by_email text,
  delete_after      timestamptz not null,
  removed_at        timestamptz not null default now()
);
create index if not exists idx_attachment_expiries_parent on public.attachment_expiries (parent_type, parent_id);
alter table public.attachment_expiries enable row level security;
revoke all on public.attachment_expiries from anon;
grant select on public.attachment_expiries to authenticated;
drop policy if exists attachment_expiries_read on public.attachment_expiries;
-- Seen by whoever could see the record the file was attached to.
create policy attachment_expiries_read on public.attachment_expiries for select to authenticated
  using (org_id in (select public.auth_org_ids()) and public.can_see_attachment(parent_type::text, parent_id));

create or replace function public.attachment_expiries_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1
     and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;                                           -- the venue itself is going
  end if;
  raise exception 'the record of a removed file is kept' using errcode = '42501';
end $$;
drop trigger if exists attachment_expiries_append_only on public.attachment_expiries;
create trigger attachment_expiries_append_only before update or delete on public.attachment_expiries
  for each row execute function public.attachment_expiries_append_only();

create or replace function public.sweep_expired_attachments(p_limit integer default 500)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    select a.* from public.attachments a
     where a.delete_after is not null and a.delete_after < now()
     order by a.delete_after
     limit greatest(p_limit, 0)
     for update skip locked
  ), logged as (
    insert into public.attachment_expiries
      (attachment_id, org_id, parent_type, parent_id, kind, file_name, uploaded_at, uploaded_by_email, delete_after)
    select id, org_id, parent_type, parent_id, kind, file_name, uploaded_at, uploaded_by_email, delete_after from due
    on conflict (attachment_id) do nothing
  ), queued as (
    insert into public.storage_deletions (org_id, bucket, path, reason)
    select org_id, bucket_id, object_path,
           'past retention: ' || lower(replace(parent_type::text, '_', ' ')) || ' ' || lower(kind::text)
      from due
  )
  delete from public.attachments a using due where a.id = due.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.sweep_expired_attachments(integer) from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('sweep-expired-attachments');
exception when others then null;
end $$;
select cron.schedule('sweep-expired-attachments', '50 3 * * *', $job$ select public.sweep_expired_attachments() $job$);

select public.agent_guard_all();
