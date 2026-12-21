-- ---------------------------------------------------------------------------
-- 0284: asking through the venue's AI links, and the record of who asked
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
reset role;
insert into integration_connections (id, org_id, provider, name, settings, active) values
  ('b0000000-0000-4000-8000-000000200001', :'demo', 'AI_ANTHROPIC', 'T200 claude', '{"model": "claude-sonnet-5-5", "priority": "2", "base_url": "https://internal-proxy.example"}', true),
  ('b0000000-0000-4000-8000-000000200002', :'demo', 'AI_OLLAMA', 'T200 local', '{"base_url": "http://localhost:11434", "model": "llama3.2", "priority": "1"}', true),
  ('b0000000-0000-4000-8000-000000200003', :'demo', 'AI_OPENAI', 'T200 off', '{"model": "x"}', false),
  ('b0000000-0000-4000-8000-000000200004', :'demo', 'XERO', 'T200 books', '{}', true);
select vault.create_secret('sk-T200', 'integration:t200') as sid \gset
update integration_connections set secret_id = :'sid' where id = 'b0000000-0000-4000-8000-000000200001';

set local role authenticated;
select '── the routes: on, AI only, in order, no keys ─────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(name || ':' || runs_in || ':' || coalesce(base_url, '-') || ':' || has_key, ' ') from ai_routes((select id from organizations where name = 'Demo Kitchen')) where name like 'T200%'$$,
  'a cook sees the two AI links that are on, local first, a server link''s address withheld',
  'T200 local:BROWSER:http://localhost:11434:false T200 claude:SERVER:-:true');
select t.expect_value($$select count(*)::text from integration_connections where name like 'T200%'$$,
  'and still cannot read the links themselves', '0');

select '── a claim is the permission check, stamped with who asked ──────';
select t.expect_ok($$select start_venue_ai_call('b0000000-0000-4000-8000-000000200002', 'recipe-import')$$, 'the cook claims a local call');
select t.expect_refused($$select start_venue_ai_call('b0000000-0000-4000-8000-000000200003', 't')$$, 'not through a link that is off', 'not available');
select t.expect_refused($$select start_venue_ai_call('b0000000-0000-4000-8000-000000200004', 't')$$, 'not through a link that is not AI', 'not available');
reset role;
select id as claim from ai_usage where connection_id = 'b0000000-0000-4000-8000-000000200002' and outcome = 'CLAIMED' \gset
select t.expect_value($$select key_source || ':' || requested_by_email || ':' || task || ':' || provider_id from ai_usage where outcome = 'CLAIMED' and connection_id = 'b0000000-0000-4000-8000-000000200002'$$,
  'the ledger names the person, the task and the provider', 'VENUE:staff@test.local:recipe-import:AI_OLLAMA');

set local role authenticated;
select '── the outcome: by the same person, once ────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused(format($$select record_venue_ai_call(%L, 'llama3.2', 10, 20, 'OK')$$, :'claim'),
  'somebody else cannot write the outcome of the cook''s call', 'no such AI call of yours');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused(format($$select record_venue_ai_call(%L, 'llama3.2', 10, 20, 'MADE_UP')$$, :'claim'),
  'only a known outcome', 'unknown outcome');
select t.expect_ok(format($$select record_venue_ai_call(%L, 'llama3.2', 10, 20, 'OK')$$, :'claim'), 'the cook records the answer');
select t.expect_refused(format($$select record_venue_ai_call(%L, 'llama3.2', 1, 1, 'OK')$$, :'claim'),
  'and only once', 'already has an outcome');
select t.expect_ok($$select record_venue_ai_call(start_venue_ai_call('b0000000-0000-4000-8000-000000200001', 'down'), null, null, null, 'NETWORK_ERROR')$$, 'a call that never reached the provider');
reset role;
select t.expect_value($$select coalesce(input_tokens::text, 'unknown') from ai_usage where outcome = 'NETWORK_ERROR' and task = 'down'$$,
  'records its tokens as unknown, not zero', 'unknown');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$update ai_usage set outcome = 'OK' where id is not null$$, 'the ledger cannot be edited', 'permission denied');
reset role;
select t.expect_value(format($$select outcome || ':' || input_tokens || ':' || output_tokens || ':' || coalesce(charged_amount::text, 'free') from ai_usage where outcome_of = %L$$, :'claim'),
  'the outcome is a second row, not charged at the platform rate', 'OK:10:20:free');

select '── a viewer, or someone from another venue, cannot ask ──────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select change_member_role('a0000000-0000-0000-0000-000000000004', 'VIEWER', 'T200 the cook becomes a viewer');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from ai_routes((select id from organizations where name = 'Demo Kitchen'))$$, 'a viewer gets no routes', '0');
select t.expect_refused($$select start_venue_ai_call('b0000000-0000-4000-8000-000000200001', 't')$$, 'and cannot claim', 'not available');
select t.act_as('a0000000-0000-0000-0000-000000000099', 'outsider@test.local');
select t.expect_refused($$select start_venue_ai_call('b0000000-0000-4000-8000-000000200001', 't')$$, 'nor can someone from no venue', 'not available');

rollback;
