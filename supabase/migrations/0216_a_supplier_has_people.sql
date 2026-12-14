-- ---------------------------------------------------------------------------
-- SUP-001: a supplier has more than one person to call
-- ---------------------------------------------------------------------------
-- suppliers carries one contact_name, email and phone. A real supplier has a
-- rep who takes the order, an accounts desk that chases the invoice and a
-- driver who calls from the loading bay, and the venue needs the right one at
-- the right time. supplier_contacts holds them; the old columns stay, kept in
-- step with whichever contact is marked primary, because purchase orders and
-- the supplier portal already read them.
--
-- A certificate whose expiry is before its issue date is a typing error that
-- would make it read as valid forever or never, so it is refused.
-- ---------------------------------------------------------------------------

create table if not exists public.supplier_contacts (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  role text,
  email text,
  phone text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_contacts_reachable check (email is not null or phone is not null)
);
create index if not exists idx_supplier_contacts_supplier on public.supplier_contacts(supplier_id);
-- One primary contact per supplier.
create unique index if not exists supplier_contacts_one_primary
  on public.supplier_contacts(supplier_id) where is_primary;

drop trigger if exists supplier_contacts_set_org on public.supplier_contacts;
create trigger supplier_contacts_set_org before insert on public.supplier_contacts
  for each row execute function public.set_org_id();
drop trigger if exists supplier_contacts_touch on public.supplier_contacts;
create trigger supplier_contacts_touch before update on public.supplier_contacts
  for each row execute function public.set_updated_at();

create or replace function public.supplier_contacts_same_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.suppliers s where s.id = new.supplier_id and s.org_id = new.org_id) then
    raise exception 'that supplier belongs to another organisation';
  end if;
  return new;
end;
$$;
drop trigger if exists supplier_contacts_tenant on public.supplier_contacts;
create trigger supplier_contacts_tenant before insert or update on public.supplier_contacts
  for each row execute function public.supplier_contacts_same_org();

-- The primary contact is copied onto the supplier, where purchase orders and
-- the portal read it. After the write, so the row is final.
create or replace function public.supplier_contacts_primary_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_primary then
    update public.suppliers s
       set contact_name = new.name, email = new.email, phone = new.phone
     where s.id = new.supplier_id;
  end if;
  return null;
end;
$$;
drop trigger if exists supplier_contacts_primary_sync on public.supplier_contacts;
create trigger supplier_contacts_primary_sync after insert or update on public.supplier_contacts
  for each row execute function public.supplier_contacts_primary_sync();

drop trigger if exists supplier_contacts_section_guard on public.supplier_contacts;
create trigger supplier_contacts_section_guard
  before insert or update or delete on public.supplier_contacts
  for each row execute function public.require_section_write('SUPPLIERS');

alter table public.supplier_contacts enable row level security;
drop policy if exists supplier_contacts_read on public.supplier_contacts;
create policy supplier_contacts_read on public.supplier_contacts for select to authenticated
  using (public.can_read_section('SUPPLIERS', org_id));
drop policy if exists supplier_contacts_insert on public.supplier_contacts;
create policy supplier_contacts_insert on public.supplier_contacts for insert to authenticated
  with check (public.auth_can_write(org_id));
drop policy if exists supplier_contacts_update on public.supplier_contacts;
create policy supplier_contacts_update on public.supplier_contacts for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
drop policy if exists supplier_contacts_delete on public.supplier_contacts;
create policy supplier_contacts_delete on public.supplier_contacts for delete to authenticated
  using (public.auth_can_write(org_id));
revoke all on public.supplier_contacts from anon;
grant select, insert, update, delete on public.supplier_contacts to authenticated;

insert into public.section_read_rules (table_name, section_code) values ('supplier_contacts', 'SUPPLIERS')
on conflict (table_name) do update set section_code = excluded.section_code, shared_because = null;

-- Existing rows are checked: NOT VALID would skip them, and a bad one should be found now.
alter table public.supplier_certificates drop constraint if exists supplier_certificates_dates;
alter table public.supplier_certificates
  add constraint supplier_certificates_dates check (expires_on is null or issued_on is null or expires_on >= issued_on);
