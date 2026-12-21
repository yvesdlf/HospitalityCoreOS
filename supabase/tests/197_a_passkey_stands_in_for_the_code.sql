-- ---------------------------------------------------------------------------
-- IAM-010: a passkey counts as the second step only once vouched for (0278)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update organizations set mfa_required_from = now() - interval '1 minute' where id = :'demo';

-- The token Supabase Auth issues: a passkey sign-in is aal1 with amr 'passkey'.
create or replace function pg_temp.act_with(p_user uuid, p_email text, p_aal text, p_method text, p_age interval default interval '1 hour') returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'email', p_email, 'role', 'authenticated', 'aal', p_aal,
      'amr', json_build_array(json_build_object('method', p_method, 'timestamp', extract(epoch from now() - p_age)::bigint)))::text, true);
$$;
create temp view t197 as
  select public.can_write_section('RECIPES', (select id from organizations where name = 'Demo Kitchen'))::text as writes;
grant select on t197 to authenticated;

insert into auth.webauthn_credentials (id, user_id, credential_id, public_key) values
  ('d0000000-0000-4000-8000-000000197001', 'a0000000-0000-0000-0000-000000000002', '\x01', '\x01');

select '── a passkey nobody vouched for does not count ──────────────────';
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal1', 'passkey');
set local role authenticated;
select t.expect_value('select writes from t197', 'a passkey sign-in with an unvouched passkey is not a second step', 'false');
select t.expect_refused($$select trust_passkey('d0000000-0000-4000-8000-000000197001')$$,
  'and it cannot vouch for itself from a password or passkey session', 'authenticator code first');

select '── vouched for from a session with the code, it counts ─────────';
reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal2', 'totp');
set local role authenticated;
select t.expect_ok($$select trust_passkey('d0000000-0000-4000-8000-000000197001')$$, 'the chef vouches for it after the code');
reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal1', 'passkey');
set local role authenticated;
select t.expect_value('select writes from t197', 'now a passkey sign-in is the second step', 'true');
reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal1', 'password');
set local role authenticated;
select t.expect_value('select writes from t197', 'a password alone still is not', 'false');
reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal1', 'passkey', interval '31 days');
set local role authenticated;
select t.expect_value('select writes from t197', 'and a passkey sign-in older than thirty days is asked again', 'false');

select '── an extra passkey added without the code spoils them all ──────';
reset role;
insert into auth.webauthn_credentials (id, user_id, credential_id, public_key) values
  ('d0000000-0000-4000-8000-000000197002', 'a0000000-0000-0000-0000-000000000002', '\x02', '\x02');
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal1', 'passkey');
set local role authenticated;
select t.expect_value('select writes from t197', 'one unvouched passkey and no passkey sign-in counts', 'false');

select '── nobody vouches for another person''s or an old passkey ────────';
reset role;
update auth.webauthn_credentials set created_at = now() - interval '1 hour' where id = 'd0000000-0000-4000-8000-000000197002';
select pg_temp.act_with('a0000000-0000-0000-0000-000000000002', 'chef@test.local', 'aal2', 'totp');
set local role authenticated;
select t.expect_refused($$select trust_passkey('d0000000-0000-4000-8000-000000197002')$$,
  'a passkey made an hour ago is not the one just added', 'not one you have just added');
reset role;
select pg_temp.act_with('a0000000-0000-0000-0000-000000000004', 'staff@test.local', 'aal2', 'totp');
set local role authenticated;
select t.expect_refused($$select trust_passkey('d0000000-0000-4000-8000-000000197001')$$,
  'nor somebody else''s', 'not one you have just added');
select t.expect_value($$select count(*)::text from trusted_passkeys$$, 'and nobody reads anybody else''s vouching', '0');

rollback;
