-- ---------------------------------------------------------------------------
-- IAM-009: owners and admins sign in with a second step (0204)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

-- The session token's claims as Supabase Auth sets them: the assurance
-- level, and in amr each method used with when. An aal2 session's code was
-- entered p_code_age ago (an hour unless said).
create or replace function pg_temp.act_with(p_user uuid, p_email text, p_aal text, p_code_age interval default interval '1 hour') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'email', p_email, 'role', 'authenticated', 'aal', p_aal,
      'amr', case when p_aal = 'aal2'
        then json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from now() - p_code_age - interval '1 minute')::bigint),
                              json_build_object('method', 'totp', 'timestamp', extract(epoch from now() - p_code_age)::bigint))
        else json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)) end)::text, true);
$$;

select '── before the venue''s deadline nothing changes ────────────────';

select pg_temp.act_with('a0000000-0000-0000-0000-000000000001', 'owner@test.local', 'aal1');
set local role authenticated;
select t.expect_value($$select public.auth_can_write((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'an owner with a password alone still writes while the venue''s deadline is ahead', 'true');
reset role;
insert into organizations (name, slug) values ('T-137 new venue', 't-137-new-venue');
select t.expect_value($$select (mfa_required_from between now() + interval '29 days' and now() + interval '31 days')::text
                         from organizations where slug = 't-137-new-venue'$$,
  'a new venue is given thirty days to set it up', 'true');
set local role authenticated;

select t.expect_refused($$update organizations set mfa_required_from = mfa_required_from + interval '1 year'
                           where name = 'Demo Kitchen'$$,
  'the owner cannot put the deadline back', 'brought forward, not put back');

select '── after it, an owner without the second step reads and writes nothing ──';

reset role;
select t.act_as_nobody();
update organizations set mfa_required_from = now() - interval '1 minute' where id = :'demo';

select pg_temp.act_with('a0000000-0000-0000-0000-000000000001', 'owner@test.local', 'aal1');
set local role authenticated;
select t.expect_value($$select concat_ws('|',
    public.auth_can_write((select id from organizations where name = 'Demo Kitchen')),
    public.auth_is_owner((select id from organizations where name = 'Demo Kitchen')),
    public.auth_is_admin((select id from organizations where name = 'Demo Kitchen')),
    public.can_write_section('RECIPES', (select id from organizations where name = 'Demo Kitchen')),
    public.can_read_section('RECIPES', (select id from organizations where name = 'Demo Kitchen')))$$,
  'no write, no owner, no admin, recipes read but not written', 'f|f|f|f|t');
select t.expect_value($$select required || ':' || pending from public.my_mfa_requirement((select id from organizations where name = 'Demo Kitchen'))$$,
  'the screen is told the second step is required and not yet taken', 'true:true');
select t.expect_value($$select count(*)::text from organizations where name = 'Demo Kitchen'$$,
  'the venue itself is still there to open', '1');
select t.expect_rows($$update verifier_settings set enabled = true
                         where org_id = (select id from organizations where name = 'Demo Kitchen') and check_key = 'READING_LATE'$$,
  'an owner-only setting is not changed', 0);
select t.expect_refused($$insert into organization_invitations (organization_id, email, role)
  values ((select id from organizations where name = 'Demo Kitchen'), 'new.hire@demo.test', 'CHEF')$$,
  'nobody is invited', 'second step');
select t.expect_refused($$update organization_members set role = 'VIEWER'
  where organization_id = (select id from organizations where name = 'Demo Kitchen')
    and user_id = 'a0000000-0000-0000-0000-000000000002'$$,
  'nobody''s role is changed', 'second step');
select t.expect_refused($$insert into recipes (org_id, name) values ((select id from organizations where name = 'Demo Kitchen'), 'T-137')$$,
  'and an ordinary write is refused', 'edit access');

select t.expect_refused($$select public.set_section_access('a0000000-0000-0000-0000-000000000004', 'ADMIN', 'WRITE', null::uuid, 'T-137 runs the office')$$,
  'nobody is granted access (Administration is read-only to them now)', 'edit access to Administration');
select t.expect_refused($$select change_member_role('a0000000-0000-0000-0000-000000000004', 'ADMIN', 'T-137 promoted')$$,
  'nobody is promoted', 'second step');
select t.expect_refused($$select invite_member('t-137-sous@test.local', 'CHEF', 'T-137 new sous chef')$$,
  'nobody is invited through the invitation function either', 'second step');
select t.expect_refused($$insert into report_schedules (org_id, report_key, cadence, at_hour)
  values ((select id from organizations where name = 'Demo Kitchen'), 'profit', 'DAILY', 7)$$,
  'nor is a weekly report set up to go out', 'second step');

select '── an admin invited past the deadline can still join ──────────';

reset role;
select t.act_as_nobody();
insert into organization_invitations (organization_id, email, role)
values (:'demo', 't-new-admin@test.local', 'ADMIN');
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000013a1', 't-new-admin@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());
select pg_temp.act_with('a0000000-0000-0000-0000-0000000013a1', 't-new-admin@test.local', 'aal1');
set local role authenticated;
select t.expect_ok($$select accept_invitation((select id from organization_invitations where email = 't-new-admin@test.local'))$$,
  'accepting the invitation is not held back');
select t.expect_value($$select (accepted_at is not null)::text from organization_invitations where email = 't-new-admin@test.local'$$,
  'and the invitation is marked used', 'true');
select t.expect_value($$select public.auth_can_write((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'but the new admin writes nothing until they set up the second step', 'false');

select '── with the second step, the owner is back ────────────────────';

reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000001', 'owner@test.local', 'aal2');
set local role authenticated;
select t.expect_value($$select concat_ws('|',
    public.auth_can_write((select id from organizations where name = 'Demo Kitchen')),
    public.auth_is_owner((select id from organizations where name = 'Demo Kitchen')),
    public.can_write_section('RECIPES', (select id from organizations where name = 'Demo Kitchen')))$$,
  'after the second step the owner writes again', 't|t|t');
select t.expect_rows($$update verifier_settings set threshold = 90
                         where org_id = (select id from organizations where name = 'Demo Kitchen') and check_key = 'READING_LATE'$$,
  'and changes an owner-only setting', 1);
select t.expect_rows($$update organizations set mfa_required_from = mfa_required_from - interval '1 day'
                         where name = 'Demo Kitchen'$$,
  'an owner may bring the deadline forward', 1);

select '── every thirty days the device asks for the code again ────────';

reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000001', 'owner@test.local', 'aal2', interval '29 days');
set local role authenticated;
select t.expect_value($$select public.auth_can_write((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'a code entered 29 days ago on this device still counts', 'true');
reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000001', 'owner@test.local', 'aal2', interval '31 days');
set local role authenticated;
select t.expect_value($$select public.auth_can_write((select id from organizations where name = 'Demo Kitchen'))::text
                         || ':' || (select pending::text from public.my_mfa_requirement((select id from organizations where name = 'Demo Kitchen')))$$,
  'one entered 31 days ago does not, and the screen is told to ask again', 'false:true');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'email', 'owner@test.local',
  'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select t.expect_value($$select public.auth_can_write((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'an aal2 token that does not say when the code was entered is not taken on trust', 'false');

select '── since 0278 cooks and chefs are asked too ───────────────────';

reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal1');
set local role authenticated;
select t.expect_value($$select public.can_write_section('RECIPES', (select id from organizations where name = 'Demo Kitchen'))::text
                         || ':' || (select required::text || '/' || pending::text from public.my_mfa_requirement((select id from organizations where name = 'Demo Kitchen')))$$,
  'a chef with a password alone, past the deadline, reads but does not write, and is asked', 'false:true/true');

rollback;
