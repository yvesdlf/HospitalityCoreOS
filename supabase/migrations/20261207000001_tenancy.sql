-- PLT-002 Tenancy base schema and RLS.
-- Organization > location hierarchy. A user belongs to an organization through a
-- membership with one role; everything is scoped by organization_id and enforced here,
-- not in the UI. Finer per-area permissions arrive with the identity-rbac module.

create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) between 1 and 200),
  created_at  timestamptz not null default now()
);

create table public.locations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  name             text not null check (length(trim(name)) between 1 and 200),
  timezone         text not null default 'Asia/Makassar',
  created_at       timestamptz not null default now(),
  unique (organization_id, name)
);
create index on public.locations (organization_id);

create type public.member_role as enum ('owner', 'admin', 'manager', 'staff', 'viewer');

create table public.memberships (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  role             public.member_role not null default 'staff',
  created_at       timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index on public.memberships (user_id);

create table public.feature_flags (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  key              text not null check (key ~ '^[a-z][a-z0-9_.-]{0,63}$'),
  enabled          boolean not null default false,
  updated_at       timestamptz not null default now(),
  unique (organization_id, key)
);

-- Which roles hold which platform permission. One place to read and test.
create function public.role_has_permission(r public.member_role, permission text)
returns boolean language sql immutable as $$
  select case permission
    when 'manage_organization'  then r in ('owner')
    when 'manage_members'       then r in ('owner', 'admin')
    when 'manage_locations'     then r in ('owner', 'admin')
    when 'manage_feature_flags' then r in ('owner', 'admin')
    else false
  end
$$;

-- Security definer so policies can read memberships without recursing into its own RLS.
create function public.is_member(org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = auth.uid()
  )
$$;

create function public.has_permission(org uuid, permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = auth.uid()
      and public.role_has_permission(m.role, permission)
  )
$$;

-- Creating an organization makes the caller its owner in one step, so no
-- organization can exist without an owner and no client can insert one directly.
create function public.create_organization(org_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  insert into public.organizations (name) values (org_name) returning id into new_id;
  insert into public.memberships (organization_id, user_id, role) values (new_id, auth.uid(), 'owner');
  return new_id;
end
$$;

-- An organization must always keep at least one owner.
create function public.keep_one_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from public.organizations o where o.id = old.organization_id)
     and not exists (
       select 1 from public.memberships m
       where m.organization_id = old.organization_id and m.role = 'owner' and m.id <> old.id
     ) then
    raise exception 'an organization needs at least one owner' using errcode = '23514';
  end if;
  return coalesce(new, old);
end
$$;
create trigger memberships_keep_one_owner
  before update or delete on public.memberships
  for each row execute function public.keep_one_owner();

alter table public.organizations enable row level security;
alter table public.locations     enable row level security;
alter table public.memberships   enable row level security;
alter table public.feature_flags enable row level security;

create policy org_read   on public.organizations for select to authenticated using (public.is_member(id));
create policy org_update on public.organizations for update to authenticated
  using (public.has_permission(id, 'manage_organization'))
  with check (public.has_permission(id, 'manage_organization'));
create policy org_delete on public.organizations for delete to authenticated
  using (public.has_permission(id, 'manage_organization'));

create policy loc_read  on public.locations for select to authenticated using (public.is_member(organization_id));
create policy loc_write on public.locations for all to authenticated
  using (public.has_permission(organization_id, 'manage_locations'))
  with check (public.has_permission(organization_id, 'manage_locations'));

create policy mem_read  on public.memberships for select to authenticated using (public.is_member(organization_id));
-- Admins manage members, but only an owner can touch an owner's row or grant ownership.
create policy mem_write on public.memberships for all to authenticated
  using (public.has_permission(organization_id, 'manage_members')
         and (role <> 'owner' or public.has_permission(organization_id, 'manage_organization')))
  with check (public.has_permission(organization_id, 'manage_members')
              and (role <> 'owner' or public.has_permission(organization_id, 'manage_organization')));

create policy flag_read  on public.feature_flags for select to authenticated using (public.is_member(organization_id));
create policy flag_write on public.feature_flags for all to authenticated
  using (public.has_permission(organization_id, 'manage_feature_flags'))
  with check (public.has_permission(organization_id, 'manage_feature_flags'));

-- Nothing here is public: the anon role gets no table access at all.
revoke all on public.organizations, public.locations, public.memberships, public.feature_flags from anon;
revoke execute on function public.create_organization(text), public.is_member(uuid),
  public.has_permission(uuid, text) from anon, public;
grant execute on function public.create_organization(text), public.is_member(uuid),
  public.has_permission(uuid, text) to authenticated;

-- Signed-in users reach the tables only through the policies above. Organizations
-- are created through create_organization(), never by a direct insert.
grant select, update, delete on public.organizations to authenticated;
grant select, insert, update, delete on public.locations, public.memberships, public.feature_flags to authenticated;
