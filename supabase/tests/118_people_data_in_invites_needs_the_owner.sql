-- ---------------------------------------------------------------------------
-- WSP-008: candidate or staff details go into an invite only with the
-- owner's say-so (0180)
-- ---------------------------------------------------------------------------
-- owner@ OWNER of Demo Kitchen; chef@ CHEF with every section WRITE (so it
-- can read People); admin@ ADMIN, made here.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
-- From an empty history, whatever the browser tests left on the demo venue.
delete from people_data_invite_authorisations where org_id = :'demo';

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001a8', 'admin118@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001a8', 'ADMIN');

select '── until an owner signs, the gate is shut ─────────────────────────';

select t.expect_refused(format($$select public.require_people_data_in_invites(%L, 'CANDIDATES')$$, :'demo'),
  'an invite may not carry candidates'' details', 'has not allowed candidates'' details');

select '── only an owner of this venue can sign ───────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_refused(format($$insert into people_data_invite_authorisations (org_id, scope) values (%L, 'CANDIDATES')$$, :'demo'),
  'a chef cannot sign it off', 'row-level security');
select t.act_as('a0000000-0000-0000-0000-0000000001a8', 'admin118@test.local');
select t.expect_refused(format($$insert into people_data_invite_authorisations (org_id, scope) values (%L, 'CANDIDATES')$$, :'demo'),
  'nor can an administrator: the rule says owner', 'row-level security');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_rows(format($$insert into people_data_invite_authorisations (org_id, scope, note, granted_by, granted_at)
                              values (%L, 'CANDIDATES', 'Interviews in managers'' calendars', 'a0000000-0000-0000-0000-000000000002', '2020-01-01')$$, :'demo'),
  'the owner signs off candidates', 1);
select t.expect_value($$select granted_by_email || ' ' || (granted_at > now() - interval '1 minute')::text
                          from people_data_invite_authorisations where scope = 'CANDIDATES'$$,
  'stamped with who really signed and when, whatever was sent', 'owner@test.local true');

select t.expect_ok(format($$select public.require_people_data_in_invites(%L, 'CANDIDATES')$$, :'demo'),
  'now an invite may carry candidates'' details');
select t.expect_refused(format($$select public.require_people_data_in_invites(%L, 'STAFF')$$, :'demo'),
  'but not staff details: each kind is signed separately', 'has not allowed staff details');
select t.expect_refused(format($$insert into people_data_invite_authorisations (org_id, scope) values (%L, 'CANDIDATES')$$, :'demo'),
  'one standing sign-off per kind', 'people_data_invite_authorisations_one_standing');

select '── a sign-off is a record ─────────────────────────────────────────';

select t.expect_refused($$update people_data_invite_authorisations set note = 'something else' where scope = 'CANDIDATES'$$,
  'it is not edited', 'is a record and is not edited');
select t.expect_refused($$delete from people_data_invite_authorisations where scope = 'CANDIDATES'$$,
  'nor deleted', 'permission denied');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select count(*)::text from people_data_invite_authorisations$$,
  'a people manager can see it', '1');
select t.expect_rows($$update people_data_invite_authorisations set revoked_at = now() where scope = 'CANDIDATES'$$,
  'a chef cannot withdraw it', 0);

select '── the owner withdraws it, and the gate shuts again ──────────────';

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_rows($$update people_data_invite_authorisations set revoked_at = now() where scope = 'CANDIDATES'$$,
  'the owner withdraws it', 1);
select t.expect_value($$select revoked_by_email from people_data_invite_authorisations where scope = 'CANDIDATES'$$,
  'and the withdrawal records who', 'owner@test.local');
select t.expect_refused(format($$select public.require_people_data_in_invites(%L, 'CANDIDATES')$$, :'demo'),
  'and invites may no longer carry candidates'' details', 'has not allowed candidates'' details');
select t.expect_refused($$update people_data_invite_authorisations set revoked_at = null where scope = 'CANDIDATES'$$,
  'a withdrawn sign-off is not revived', 'sign off again rather than reviving it');
select t.expect_rows(format($$insert into people_data_invite_authorisations (org_id, scope) values (%L, 'CANDIDATES')$$, :'demo'),
  'signing off again is a new row', 1);
select t.expect_value($$select count(*)::text from people_data_invite_authorisations where scope = 'CANDIDATES'$$,
  'and both stay in the history', '2');

select '── an owner here is not an owner everywhere ───────────────────────';

reset role;
insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000118900', 'T-Other-118', 't-other-118');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_refused($$insert into people_data_invite_authorisations (org_id, scope) values ('b0000000-0000-4000-8000-000000118900', 'STAFF')$$,
  'owner@ cannot sign off for a venue they do not own', 'row-level security');

rollback;
