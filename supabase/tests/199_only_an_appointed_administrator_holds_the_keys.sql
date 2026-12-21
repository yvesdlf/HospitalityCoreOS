-- ---------------------------------------------------------------------------
-- 0282: accounting, till, AI and licence links are seen and changed only by
-- an administrator the owner appointed
--   owner@  appoints     chef@  ADMIN writer, appointed later     staff@  member
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
reset role;
insert into integration_connections (id, org_id, provider, name, settings) values
  ('b0000000-0000-4000-8000-000000199001', :'demo', 'XERO', 'T199 accounts', '{"tenant": "T199"}'),
  ('b0000000-0000-4000-8000-000000199002', :'demo', 'TEST', 'T199 test feed', '{}');

set local role authenticated;
select '── before anyone is appointed, an admin writer sees no keyed link ─';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select string_agg(name, ',' order by name) from integration_connections where name like 'T199%'$$,
  'the chef sees the test feed only', 'T199 test feed');
select t.expect_rows($$update integration_connections set settings = '{"tenant": "X"}' where id = 'b0000000-0000-4000-8000-000000199001'$$,
  'and cannot change the accounts link', 0);
select t.expect_refused($$insert into integration_connections (org_id, provider, name) values ((select org_id from integration_connections where id = 'b0000000-0000-4000-8000-000000199002'), 'AI_ANTHROPIC', 'T199 ai')$$,
  'nor add an AI link', 'appointed connections administrator');
select t.expect_refused($$update integration_connections set provider = 'SAGE' where id = 'b0000000-0000-4000-8000-000000199002'$$,
  'nor turn the test feed into a keyed link (the provider is not a writable column at all)', 'permission denied');
select t.expect_refused($$select set_integration_secret('b0000000-0000-4000-8000-000000199001', 'k')$$,
  'nor set its credential', 'appointed connections administrator');
select t.expect_refused($$select appoint_connection_administrator((select org_id from integration_connections where id = 'b0000000-0000-4000-8000-000000199002'), 'a0000000-0000-0000-0000-000000000002')$$,
  'and cannot appoint themselves', 'only an owner');

select '── the owner appoints, and the appointee holds the keys ─────────';
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select count(*)::text from integration_connections where id = 'b0000000-0000-4000-8000-000000199001'$$,
  'an unappointed owner does not see it either', '0');
select t.expect_refused($$select appoint_connection_administrator((select id from organizations where name = 'Demo Kitchen'), 'a0000000-0000-0000-0000-000000000099')$$,
  'only a member of the venue can be appointed', 'not a member');
select t.expect_ok($$select appoint_connection_administrator((select id from organizations where name = 'Demo Kitchen'), 'a0000000-0000-0000-0000-000000000002')$$, 'the owner appoints the chef');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$update integration_connections set settings = '{"tenant": "T199b"}' where id = 'b0000000-0000-4000-8000-000000199001'$$,
  'the chef now changes the accounts link', 1);
select t.expect_ok($$select set_integration_secret('b0000000-0000-4000-8000-000000199001', 'k-199')$$, 'and sets its credential');
select t.expect_ok($$insert into integration_connections (provider, name, settings) values ('AI_OLLAMA', 'T199 local', '{"base_url": "http://localhost:11434/"}')$$,
  'and adds a link without naming the venue, as the app does');
select t.expect_value($$select settings ->> 'base_url' from integration_connections where name = 'T199 local'$$,
  'a local model keeps its address, tidied', 'http://localhost:11434');
select t.expect_refused($$insert into integration_connections (provider, name, settings) values ('AI_OLLAMA', 'T199 bad', '{"base_url": "localhost:11434"}')$$,
  'an address without http is refused when entered', 'needs its address');
select t.expect_value($$select integration_has_secret('b0000000-0000-4000-8000-000000199001')::text$$, 'which shows only as set', 'true');

select '── removal is stamped and ends access ───────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select remove_connection_administrator((select id from organizations where name = 'Demo Kitchen'), 'a0000000-0000-0000-0000-000000000002')$$, 'the owner removes the chef');
select t.expect_value($$select (removed_at is not null)::text || ':' || removed_by_email from connection_administrators where user_id = 'a0000000-0000-0000-0000-000000000002'$$,
  'the appointment is kept, stamped with who removed it', 'true:owner@test.local');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select coalesce(integration_has_secret('b0000000-0000-4000-8000-000000199001')::text, 'hidden')$$,
  'the chef no longer sees even that a credential is set', 'hidden');
select t.expect_rows($$delete from integration_connections where id = 'b0000000-0000-4000-8000-000000199001'$$,
  'nor can delete the link', 0);
select t.expect_rows($$update integration_connections set settings = '{"x": 1}' where id = 'b0000000-0000-4000-8000-000000199002'$$,
  'the unkeyed test feed stays with Administration writers', 1);

rollback;
