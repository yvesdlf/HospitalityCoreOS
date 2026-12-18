-- ---------------------------------------------------------------------------
-- PPL-004: a clock-in kiosk that knows who is punching by their PIN, with an
-- optional photo
-- ---------------------------------------------------------------------------
-- Geofenced mobile clocking was already in place (0041). The missing half was
-- the kiosk: a tablet by the staff entrance for people who do not carry the
-- app. time_source has had KIOSK since 0026, but nothing used it.
--
-- How the kiosk is trusted (decided on yves's behalf, DECISIONS 2026-12-18):
-- a manager signs the tablet in with their own account, which needs People
-- write. Each punch is then identified by employee number and PIN, and is
-- recorded as KIOSK with the manager's account as recorded_by. A punch can
-- always be traced to the device's session, and a staff member needs no
-- account of their own.
--
-- The PIN:
--   kiosk_pins keeps a bcrypt hash (pgcrypto), never the PIN. The table has
--   no grant to authenticated, so a hash cannot even be read to be guessed
--   at offline.
--   set_kiosk_pin(employee, pin): 4 to 6 digits. The person sets their own
--   from the portal, or somebody with People write sets it for them. Setting
--   it clears a lockout.
--   Five wrong PINs for one person lock that person's kiosk punches for 15
--   minutes. A four-digit PIN is ten thousand guesses, and without a lockout
--   a patient colleague could get through them in an afternoon. The answer
--   to a wrong number and to a wrong PIN is the same, so the kiosk does not
--   tell a stranger which employee numbers exist.
--
-- kiosk_punch(org, employee number, pin, photo path, position) clocks the
-- person in, or out if a punch is open. It returns a result rather than
-- raising for a wrong PIN, because a raise would roll back the failed-attempt
-- count that the lockout depends on.
--
-- The photo:
--   Off unless the venue turns it on (kiosk_settings.require_photo). It
--   answers "was that really Wayan?" when buddy punching is suspected.
--   Nothing else needs it, and a face kept for no reason is personal data
--   kept for no reason.
--   Kept in its own bucket and table (kiosk_punch_photos) rather than on
--   time_entries, which is a ledger that cannot be edited. The photo then
--   goes without the punch going with it.
--   Kept photo_keep_days (default 30) and then queued for deletion through
--   storage_deletions, the same way an erased sick note is. The repository
--   has already found once what happens to photographs with no retention
--   policy: they are kept forever.
--   Readable with People read only.
--
-- Data model (kiosk_pins, kiosk_settings, kiosk_punch_photos): awaiting
-- yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.kiosk_settings (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  require_photo boolean not null default false,
  photo_keep_days integer not null default 30 check (photo_keep_days between 1 and 365),
  updated_by_email text,
  updated_at timestamptz not null default now()
);
alter table public.kiosk_settings enable row level security;
create policy kiosk_settings_read on public.kiosk_settings for select to authenticated
  using (public.can_read_section('PEOPLE', org_id));
create policy kiosk_settings_insert on public.kiosk_settings for insert to authenticated
  with check (public.can_write_section('PEOPLE', org_id));
create policy kiosk_settings_update on public.kiosk_settings for update to authenticated
  using (public.can_write_section('PEOPLE', org_id)) with check (public.can_write_section('PEOPLE', org_id));
grant select, insert, update on public.kiosk_settings to authenticated;

create or replace function public.stamp_kiosk_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_by_email := coalesce(nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''), new.updated_by_email);
  new.updated_at := now();
  return new;
end $$;
create trigger kiosk_settings_stamp before insert or update on public.kiosk_settings
  for each row execute function public.stamp_kiosk_settings();

create table if not exists public.kiosk_pins (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  set_by_email text,
  set_at timestamptz not null default now()
);
alter table public.kiosk_pins enable row level security;
-- Deliberately no policy and no grant: only the functions below touch it.

create table if not exists public.kiosk_punch_photos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  time_entry_id uuid not null references public.time_entries(id) on delete cascade,
  path text not null,
  taken_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.kiosk_punch_photos enable row level security;
create policy kiosk_punch_photos_read on public.kiosk_punch_photos for select to authenticated
  using (public.can_read_section('PEOPLE', org_id));
grant select on public.kiosk_punch_photos to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('kiosk_settings', 'PEOPLE', null),
  ('kiosk_punch_photos', 'PEOPLE', null)
on conflict (table_name) do nothing;

insert into storage.buckets (id, name, public) values ('kiosk-photos', 'kiosk-photos', false)
on conflict (id) do nothing;

-- The kiosk's session uploads under its venue's folder; People readers see
-- them. Nobody updates a photo, and deletion is the sweep's.
create policy kiosk_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'kiosk-photos'
              and public.can_write_section('PEOPLE', ((storage.foldername(name))[1])::uuid));
create policy kiosk_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'kiosk-photos'
         and public.can_read_section('PEOPLE', ((storage.foldername(name))[1])::uuid));

create or replace function public.set_kiosk_pin(p_employee uuid, p_pin text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e record;
begin
  select id, org_id, employment_status into e from public.employees where id = p_employee;
  if e.id is null then
    raise exception 'there is no such employee' using errcode = 'P0002';
  end if;
  /*
   * HR gives the PIN once onboarding is done (yves, 2026-12-18: "these will
   * be added by HR Manager once onboarding is done"). So People write only,
   * never the person themselves, and only for somebody who is on the staff:
   * an applicant or an offer not yet taken up has no business at the clock,
   * and nor has a leaver.
   */
  if not public.can_write_section('PEOPLE', e.org_id) then
    raise exception 'permission denied: a kiosk PIN is given by HR (People write)' using errcode = '42501';
  end if;
  if e.employment_status not in ('PROBATION', 'ACTIVE', 'NOTICE') then
    raise exception 'a kiosk PIN is given once onboarding is done; this person is %', lower(e.employment_status::text) using errcode = '22023';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'a kiosk PIN is 4 to 6 digits' using errcode = '22023';
  end if;
  insert into public.kiosk_pins (employee_id, org_id, pin_hash, set_by_email)
  values (e.id, e.org_id, extensions.crypt(p_pin, extensions.gen_salt('bf')),
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''))
  on conflict (employee_id) do update
    set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null,
        set_by_email = excluded.set_by_email, set_at = now();
end $$;
revoke all on function public.set_kiosk_pin(uuid, text) from public, anon;
grant execute on function public.set_kiosk_pin(uuid, text) to authenticated;

/* Who has a PIN, and who is locked out, without the hash. */
create or replace function public.kiosk_pin_status(p_org uuid)
returns table (employee_id uuid, has_pin boolean, locked_until timestamptz, set_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.employee_id, true, case when k.locked_until > now() then k.locked_until end, k.set_at
    from public.kiosk_pins k
   where k.org_id = p_org and public.can_read_section('PEOPLE', p_org);
$$;
revoke all on function public.kiosk_pin_status(uuid) from public, anon;
grant execute on function public.kiosk_pin_status(uuid) to authenticated;

create or replace function public.kiosk_punch(
  p_org uuid, p_employee_number text, p_pin text, p_photo_path text default null,
  p_latitude numeric default null, p_longitude numeric default null, p_accuracy numeric default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e record;
  k record;
  s record;
  open_id uuid;
  entry uuid;
  unknown constant text := 'That employee number and PIN do not match';
begin
  if not public.can_write_section('PEOPLE', p_org) then
    raise exception 'permission denied: a kiosk is signed in by somebody with People write' using errcode = '42501';
  end if;

  select id, first_name, employment_status into e
    from public.employees
   where org_id = p_org and lower(employee_number) = lower(btrim(coalesce(p_employee_number, '')));
  select * into k from public.kiosk_pins where employee_id = e.id;
  if e.id is null or k.employee_id is null then
    return jsonb_build_object('ok', false, 'reason', unknown);
  end if;
  if k.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason',
      format('Too many wrong PINs. Try again after %s, or ask a manager to reset it.', to_char(k.locked_until, 'HH24:MI')));
  end if;
  if k.pin_hash <> extensions.crypt(coalesce(p_pin, ''), k.pin_hash) then
    update public.kiosk_pins
       set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else locked_until end
     where employee_id = e.id;
    return jsonb_build_object('ok', false, 'reason', unknown);
  end if;
  update public.kiosk_pins set failed_attempts = 0 where employee_id = e.id;

  if e.employment_status not in ('PROBATION', 'ACTIVE', 'NOTICE') then
    return jsonb_build_object('ok', false, 'reason', 'This person is not on the active staff list. Ask a manager.');
  end if;

  select coalesce(ks.require_photo, false) as require_photo into s
    from (select 1) one left join public.kiosk_settings ks on ks.org_id = p_org;
  if s.require_photo and coalesce(btrim(p_photo_path), '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'This kiosk takes a photo with each punch. Allow the camera and try again.');
  end if;
  if p_photo_path is not null and split_part(p_photo_path, '/', 1) <> p_org::text then
    raise exception 'the photo is not in this venue''s folder' using errcode = '22023';
  end if;

  select id into open_id from public.time_entries
   where employee_id = e.id and clock_out_at is null
   order by clock_in_at desc limit 1;

  if open_id is not null then
    -- clock_timestamp, not now(): now() is the transaction's start, and a
    -- punch in and out inside one transaction would end where it began,
    -- which time_entries_order refuses.
    update public.time_entries set clock_out_at = clock_timestamp() where id = open_id;
    entry := open_id;
  else
    insert into public.time_entries (org_id, employee_id, clock_in_at, source, latitude, longitude, accuracy_m,
                                     recorded_by, recorded_by_email)
    values (p_org, e.id, clock_timestamp(), 'KIOSK', p_latitude, p_longitude, p_accuracy,
            auth.uid(), auth.jwt() ->> 'email')
    returning id into entry;
  end if;

  if p_photo_path is not null then
    insert into public.kiosk_punch_photos (org_id, time_entry_id, path) values (p_org, entry, p_photo_path);
  end if;

  return jsonb_build_object('ok', true, 'action', case when open_id is null then 'IN' else 'OUT' end,
                            'first_name', e.first_name, 'at', clock_timestamp());
end $$;
revoke all on function public.kiosk_punch(uuid, text, text, text, numeric, numeric, numeric) from public, anon;
grant execute on function public.kiosk_punch(uuid, text, text, text, numeric, numeric, numeric) to authenticated;

/*
 * Photos past the venue's keep_days are queued for deletion from storage
 * and marked deleted here. The punch itself stays.
 */
create or replace function public.sweep_kiosk_photos()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  with due as (
    select p.id, p.org_id, p.path
      from public.kiosk_punch_photos p
      left join public.kiosk_settings ks on ks.org_id = p.org_id
     where p.deleted_at is null
       and p.taken_at < now() - make_interval(days => coalesce(ks.photo_keep_days, 30))
  ), queued as (
    insert into public.storage_deletions (org_id, bucket, path, reason)
    select org_id, 'kiosk-photos', path, 'kiosk photo past its keep period' from due
  )
  update public.kiosk_punch_photos p set deleted_at = now() from due where p.id = due.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.sweep_kiosk_photos() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('sweep-kiosk-photos');
exception when others then
  null;
end $$;
select cron.schedule('sweep-kiosk-photos', '40 3 * * *', $job$ select public.sweep_kiosk_photos() $job$);
