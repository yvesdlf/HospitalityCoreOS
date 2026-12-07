-- PLT-002: cross-organization reads and writes must fail.
-- Users: alice owns Org A, bob owns Org B, carol is staff in Org A, dave is admin in Org A.

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'dave@test.local');

-- Alice and Bob each create an organization through the RPC.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select set_config('t.org_a', public.create_organization('Org A')::text, true);
insert into public.locations (organization_id, name) values (current_setting('t.org_a')::uuid, 'Kitchen A');
insert into public.memberships (organization_id, user_id, role) values
  (current_setting('t.org_a')::uuid, '00000000-0000-0000-0000-00000000000c', 'staff'),
  (current_setting('t.org_a')::uuid, '00000000-0000-0000-0000-00000000000d', 'admin');
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select set_config('t.org_b', public.create_organization('Org B')::text, true);
insert into public.locations (organization_id, name) values (current_setting('t.org_b')::uuid, 'Kitchen B');
insert into public.feature_flags (organization_id, key, enabled) values (current_setting('t.org_b')::uuid, 'beta', true);

-- Bob sees only his own organization's rows.
select pg_temp.check((select count(*) from public.organizations) = 1, 'bob sees one organization');
select pg_temp.check((select count(*) from public.locations where organization_id = current_setting('t.org_a')::uuid) = 0, 'bob cannot read Org A locations');
select pg_temp.check((select count(*) from public.memberships where organization_id = current_setting('t.org_a')::uuid) = 0, 'bob cannot read Org A memberships');

-- Bob cannot write into Org A.
do $$ begin
  insert into public.locations (organization_id, name) values (current_setting('t.org_a')::uuid, 'Sneaky');
  raise exception 'FAILED: bob inserted a location into Org A';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.memberships (organization_id, user_id, role) values (current_setting('t.org_a')::uuid, '00000000-0000-0000-0000-00000000000b', 'owner');
  raise exception 'FAILED: bob added himself to Org A';
exception when insufficient_privilege then null; end $$;
update public.organizations set name = 'Hacked' where id = current_setting('t.org_a')::uuid;
delete from public.locations where organization_id = current_setting('t.org_a')::uuid;
reset role;
select pg_temp.check((select name from public.organizations where id = current_setting('t.org_a')::uuid) = 'Org A', 'Org A name unchanged by bob');
select pg_temp.check((select count(*) from public.locations where organization_id = current_setting('t.org_a')::uuid) = 1, 'Org A location not deleted by bob');

-- Carol (staff) can read her organization but not manage it.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from public.locations) = 1, 'carol reads Org A locations only');
select pg_temp.check((select count(*) from public.feature_flags) = 0, 'carol cannot see Org B flags');
do $$ begin
  insert into public.locations (organization_id, name) values (current_setting('t.org_a')::uuid, 'Staff room');
  raise exception 'FAILED: staff created a location';
exception when insufficient_privilege then null; end $$;
update public.memberships set role = 'admin' where user_id = '00000000-0000-0000-0000-00000000000c';
reset role;
select pg_temp.check((select role from public.memberships where user_id = '00000000-0000-0000-0000-00000000000c') = 'staff', 'staff cannot promote self');

-- Dave (admin) manages locations and members but cannot touch the owner or grant ownership.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into public.locations (organization_id, name) values (current_setting('t.org_a')::uuid, 'Bar A');
update public.memberships set role = 'viewer' where user_id = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  update public.memberships set role = 'owner' where user_id = '00000000-0000-0000-0000-00000000000d';
  raise exception 'FAILED: admin made self owner';
exception when insufficient_privilege then null; end $$;
update public.organizations set name = 'Renamed by admin' where id = current_setting('t.org_a')::uuid;
reset role;
select pg_temp.check((select role from public.memberships where user_id = '00000000-0000-0000-0000-00000000000a') = 'owner', 'admin cannot demote owner');
select pg_temp.check((select name from public.organizations where id = current_setting('t.org_a')::uuid) = 'Org A', 'admin cannot rename organization');
select pg_temp.check((select count(*) from public.locations where organization_id = current_setting('t.org_a')::uuid) = 2, 'admin added a location');

-- The last owner cannot leave or be demoted.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  update public.memberships set role = 'admin' where user_id = '00000000-0000-0000-0000-00000000000a';
  raise exception 'FAILED: last owner demoted';
exception when check_violation then null; end $$;

-- An owner can delete the whole organization (cascade is not blocked by the owner guard).
delete from public.organizations where id = current_setting('t.org_a')::uuid;
reset role;
select pg_temp.check(not exists (select 1 from public.organizations where id = current_setting('t.org_a')::uuid), 'owner deleted Org A');

-- Signed-out callers get nothing.
set local role anon;
do $$ begin
  perform 1 from public.organizations;
  raise exception 'FAILED: anon read organizations';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.create_organization('Anon org');
  raise exception 'FAILED: anon created an organization';
exception when insufficient_privilege then null; end $$;
reset role;

-- Every public table has RLS on.
select pg_temp.check(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
), 'every public table has RLS enabled');
