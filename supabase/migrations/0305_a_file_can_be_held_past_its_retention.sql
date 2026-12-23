-- ---------------------------------------------------------------------------
-- A record's files can be held past their retention
-- ---------------------------------------------------------------------------
-- 0303 made retention real: a photograph past its date is deleted. Most of
-- the time that is the point. When a guest says a bag was handed to the
-- wrong person, or an injury becomes a claim, the photographs on that record
-- are evidence. Deleting them on schedule would destroy evidence somebody
-- knew was needed. The time limit for a claim is not the venue's retention
-- period (Limitation Act 1980 s 11: three years from knowledge for personal
-- injury).
--
-- A hold is placed on a record, not on a single file, so a photo added
-- after the hold is covered too. While a hold is open, the sweep leaves that
-- record's files alone. Their delete-after date is unchanged, so the file
-- goes at the next sweep after release if it is past its date by then.
--
-- Placing a hold needs write access to the section that guards the record,
-- because it is a working decision. Releasing one needs an owner, because it
-- is the decision that lets evidence be destroyed. Both need a reason. The
-- table is written only through the two functions, and kept.
-- ---------------------------------------------------------------------------

create table if not exists public.record_holds (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations (id) on delete cascade,
  parent_type        public.attachment_parent not null,
  parent_id          uuid not null,
  reason             text not null check (length(btrim(reason)) > 0),
  placed_by_email    text,
  placed_at          timestamptz not null default now(),
  released_at        timestamptz,
  released_by_email  text,
  release_reason     text
);
create unique index if not exists record_holds_one_open on public.record_holds (parent_type, parent_id) where released_at is null;
alter table public.record_holds enable row level security;
revoke all on public.record_holds from anon, authenticated;
grant select on public.record_holds to authenticated;
drop policy if exists record_holds_read on public.record_holds;
create policy record_holds_read on public.record_holds for select to authenticated
  using (org_id in (select public.auth_org_ids()) and public.can_see_attachment(parent_type::text, parent_id));

create or replace function public.record_holds_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 and not exists (select 1 from public.organizations o where o.id = old.org_id) then
      return old;                                          -- the venue itself is going
    end if;
    raise exception 'a hold is kept; release it instead' using errcode = '42501';
  end if;
  if current_setting('hcos.releasing_hold', true) is distinct from 'on' or old.released_at is not null
     or (to_jsonb(new) - 'released_at' - 'released_by_email' - 'release_reason')
        <> (to_jsonb(old) - 'released_at' - 'released_by_email' - 'release_reason') then
    raise exception 'a hold is kept; release it instead' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists record_holds_guard on public.record_holds;
create trigger record_holds_guard before update or delete on public.record_holds
  for each row execute function public.record_holds_guard();

create or replace function public.place_record_hold(p_type text, p_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org uuid := public.attachment_parent_org(p_type, p_id);
  sect text := public.attachment_parent_section(p_type);
  hid uuid;
begin
  if org is null or not (org in (select public.auth_org_ids())) then
    raise exception 'there is no such record here' using errcode = '42501';
  end if;
  if not public.can_write_section(sect, org) then
    raise exception 'holding a record''s files needs edit access to %', lower(sect) using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why the files are being held, for example the claim or the complaint' using errcode = '23514';
  end if;
  insert into public.record_holds (org_id, parent_type, parent_id, reason, placed_by_email)
  values (org, p_type::public.attachment_parent, p_id, btrim(p_reason), auth.jwt() ->> 'email')
  returning id into hid;
  return hid;
exception when unique_violation then
  raise exception 'this record''s files are already held' using errcode = '23505';
end $$;
revoke all on function public.place_record_hold(text, uuid, text) from public, anon;
grant execute on function public.place_record_hold(text, uuid, text) to authenticated;

create or replace function public.release_record_hold(p_hold uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare h public.record_holds;
begin
  select * into h from public.record_holds where id = p_hold;
  if h.id is null or not public.auth_is_owner(h.org_id) then
    raise exception 'only an owner of this venue releases a hold' using errcode = '42501';
  end if;
  if h.released_at is not null then
    raise exception 'that hold was already released' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why the hold can end, for example that the claim is settled' using errcode = '23514';
  end if;
  perform set_config('hcos.releasing_hold', 'on', true);
  update public.record_holds
     set released_at = now(), released_by_email = auth.jwt() ->> 'email', release_reason = btrim(p_reason)
   where id = p_hold;
  perform set_config('hcos.releasing_hold', 'off', true);
end $$;
revoke all on function public.release_record_hold(uuid, text) from public, anon;
grant execute on function public.release_record_hold(uuid, text) to authenticated;

-- 0303's sweep, with one condition added: a held record's files stay.
create or replace function public.sweep_expired_attachments(p_limit integer default 500)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    select a.* from public.attachments a
     where a.delete_after is not null and a.delete_after < now()
       and not exists (select 1 from public.record_holds h
                        where h.parent_type = a.parent_type and h.parent_id = a.parent_id and h.released_at is null)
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

select public.agent_guard_all();
