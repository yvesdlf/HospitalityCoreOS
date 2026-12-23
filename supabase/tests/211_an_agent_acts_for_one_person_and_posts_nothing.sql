-- ---------------------------------------------------------------------------
-- INT-009: an AI agent reads as one named person, and posts nothing (0297)
-- ---------------------------------------------------------------------------
-- The owner is appointed connection administrator and switches agents on.
-- The owner and the chef each make a key. Each write below is first made by
-- the person, to show the table takes it, and then by their agent, which the
-- database must refuse. Otherwise a refusal could be RLS or an empty target,
-- not the rule this file is about.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('t.demo', :'demo', false);

-- The agent's claims, exactly as the endpoint sets them, from agent_identity().
-- Called as postgres, as the endpoint is the service role; then the role drops.
create or replace function t.act_as_agent(p_key text) returns void language plpgsql as $$
declare idn jsonb := public.agent_identity(p_key);
begin
  if idn ? 'refused' then raise exception 'T-211 fixture: % refused: %', p_key, idn ->> 'refused'; end if;
  perform set_config('request.jwt.claims', (idn -> 'claims')::text, true);
end $$;

set local role authenticated;
select '── who may switch agents on, and who makes keys ─────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select set_agent_access(current_setting('t.demo')::uuid, true)$$,
  'an owner not appointed connection administrator cannot switch agents on', 'appointed connection administrator');
select t.expect_refused($$select create_agent_key(current_setting('t.demo')::uuid, 'Claude', current_date + 30)$$,
  'no key can be made while agents are off', 'not switched on');
select appoint_connection_administrator(:'demo', 'a0000000-0000-0000-0000-000000000001');
select t.expect_ok($$select set_agent_access(current_setting('t.demo')::uuid, true)$$, 'the administrator switches agents on');
select t.expect_refused($$select create_agent_key(current_setting('t.demo')::uuid, 'Claude', venue_today(current_setting('t.demo')::uuid) + 91)$$,
  'a key lasts at most 90 days', 'between tomorrow and 90 days');
select create_agent_key(:'demo', 'Owner''s agent', venue_today(:'demo') + 30) as ok_key \gset
select set_config('t.owner_key', :'ok_key', false);
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select create_agent_key(:'demo', 'Chef''s agent', venue_today(:'demo') + 30) as ck \gset
select set_config('t.chef_key', :'ck', false);
select t.expect_value($$select count(*)::text from agent_keys$$, 'the chef sees only their own key', '1');
select t.expect_refused($$update agent_keys set expires_on = expires_on + 60$$,
  'a key is not edited after it is made', 'permission denied');
select t.expect_value($$select count(*)::text from information_schema.column_privileges
   where table_name = 'agent_keys' and column_name = 'key_hash' and grantee = 'authenticated'$$,
  'the stored hash is not readable', '0');
select t.expect_refused($$select revoke_agent_key((select id from agent_keys where name = 'Owner''s agent'), 'x')$$,
  'the chef cannot revoke the owner''s key (or even see it)', 'holder or the connection administrator');

select '── the endpoint''s functions are the service role''s only ───────';
select t.expect_value($$select has_function_privilege('authenticated', 'agent_identity(text)', 'execute')::text || ':' ||
     has_function_privilege('anon', 'agent_identity(text)', 'execute')::text || ':' ||
     has_function_privilege('authenticated', 'agent_log(uuid,text,jsonb,text,text,integer)', 'execute')::text$$,
  'nobody signed in, or not, looks up a key or writes the ledger', 'false:false:false');

reset role;
select '── the agent is its person ───────────────────────────────────────';
select t.expect_value($$select (agent_identity(current_setting('t.chef_key')) -> 'claims' ->> 'sub') || ' ' ||
     (agent_identity(current_setting('t.chef_key')) -> 'claims' ->> 'aal')$$,
  'the chef''s key acts as the chef, at the first step only', 'a0000000-0000-0000-0000-000000000002 aal1');
select t.expect_value($$select agent_identity('hcos_agent_nonsense') ->> 'refused'$$, 'a made-up key is nobody', 'unknown key');

select '── the agent path writes nothing ─────────────────────────────────';
set local role authenticated;
-- As the owner themself: each write is accepted.
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_rows($$insert into stock_movements (org_id, product_id, kind, quantity, unit, reason)
  select current_setting('t.demo')::uuid, (select id from products where org_id = current_setting('t.demo')::uuid order by name limit 1),
         'RECEIPT', 1, 'g', 'T-211 person'$$,
  'the owner posts a stock movement', 1);
select t.expect_rows($$insert into daily_takings (org_id, business_unit_id, channel_id, on_date, gross_amount)
  select current_setting('t.demo')::uuid, (select id from business_units where org_id = current_setting('t.demo')::uuid order by code limit 1),
         (select id from revenue_channels where org_id = current_setting('t.demo')::uuid order by code limit 1), date '1999-04-01', 100$$,
  'the owner records takings', 1);

reset role;
select t.act_as_agent(current_setting('t.owner_key'));
set local role authenticated;
select t.expect_value($$select auth.uid()::text$$, 'the owner''s agent is the owner', 'a0000000-0000-0000-0000-000000000001');
select t.expect_value($$select (count(*) > 0)::text from products where org_id = current_setting('t.demo')::uuid$$,
  'the agent reads what its person reads', 'true');
select t.expect_refused($$insert into stock_movements (org_id, product_id, kind, quantity, unit, reason)
  select current_setting('t.demo')::uuid, (select id from products where org_id = current_setting('t.demo')::uuid order by name limit 1),
         'RECEIPT', 1, 'g', 'T-211 agent'$$,
  'the agent cannot post stock', 'does not write to stock_movements');
select t.expect_refused($$insert into daily_takings (org_id, business_unit_id, channel_id, on_date, gross_amount)
  select current_setting('t.demo')::uuid, (select id from business_units where org_id = current_setting('t.demo')::uuid order by code limit 1),
         (select id from revenue_channels where org_id = current_setting('t.demo')::uuid order by code limit 1), date '1999-04-02', 100$$,
  'the agent cannot record takings', 'does not write to daily_takings');
select t.expect_refused($$update daily_takings set gross_amount = 1 where on_date = date '1999-04-01'$$,
  'nor change takings', 'does not write to daily_takings');
select t.expect_refused($$insert into approval_events (org_id, document_type, document_id, action)
  values (current_setting('t.demo')::uuid, 'REQUISITION', gen_random_uuid(), 'APPROVED')$$,
  'the agent cannot approve anything', 'does not write to approval_events');
select t.expect_refused($$select set_agent_access(current_setting('t.demo')::uuid, false)$$,
  'nor switch agents off (or on) for the venue', 'an agent cannot change');
select t.expect_refused($$select create_agent_key(current_setting('t.demo')::uuid, 'Another', current_date + 10)$$,
  'nor make itself more keys', 'an agent cannot make');

select '── it proposes; its person settles ──────────────────────────────';
select agent_propose('WASTE', 'T-211 bin the old flour', '{"lines": []}') as prop \gset
select set_config('t.prop', :'prop', false);
select t.expect_refused($$select settle_agent_proposal(current_setting('t.prop')::uuid, 'DONE', null)$$,
  'the agent cannot confirm its own proposal', 'an agent cannot settle');
select t.expect_refused($$select agent_propose('PAYMENT', 'T-211', '{}')$$,
  'only the kinds a person can then do in the app', 'agent_proposals_kind_check');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select count(*)::text from agent_proposals$$, 'another person does not see it', '0');
select t.expect_refused($$select settle_agent_proposal(current_setting('t.prop')::uuid, 'DONE', null)$$,
  'and cannot settle it', 'only the person the agent acted for');
select t.expect_refused($$select agent_propose('WASTE', 'T-211 not an agent', '{}')$$,
  'a person signed in normally cannot pose as an agent', 'only an agent proposes');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select settle_agent_proposal(current_setting('t.prop')::uuid, 'declined', 'T-211 not today')$$,
  'the owner declines it in their own session');
select t.expect_value($$select status || ' by ' || settled_by_email from agent_proposals where id = current_setting('t.prop')::uuid$$,
  'and it says who settled it', 'DECLINED by owner@test.local');

select '── revoked, switched off, or no longer a member ─────────────────';
select t.expect_ok($$select revoke_agent_key((select id from agent_keys where name = 'Chef''s agent'), 'T-211 the administrator revokes')$$,
  'the administrator revokes the chef''s key');
reset role;
select t.expect_value($$select agent_identity(current_setting('t.chef_key')) ->> 'refused'$$, 'a revoked key acts for nobody', 'key revoked');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select set_agent_access(:'demo', false);
reset role;
select t.expect_value($$select agent_identity(current_setting('t.owner_key')) ->> 'refused'$$,
  'switching agents off stops every key at once', 'AI agents are switched off for this venue');

select '── the ledger ────────────────────────────────────────────────────';
select agent_log((select id from agent_keys where name = 'Owner''s agent'), 'stock_on_hand', '{}', 'OK', null, 3);
select t.expect_value($$select user_email || ' ' || tool || ' ' || outcome from agent_calls order by id desc limit 1$$,
  'a call names the person, the tool and the outcome', 'owner@test.local stock_on_hand OK');
select t.expect_refused($$update agent_calls set outcome = 'REFUSED'$$, 'the ledger is not edited', 'append-only');
select t.expect_refused($$delete from agent_calls$$, 'nor emptied', 'append-only');

select '── every table has the guard ─────────────────────────────────────';
-- A table created after 0297 has no guard until agent_guard_all() runs.
select t.expect_value($$select coalesce(string_agg(c.relname, ', '), 'none') from pg_class c
   join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and c.relkind in ('r', 'p')
    and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'aaa_agent_read_only')$$,
  'no table in public is missing the agent guard (run agent_guard_all() in the migration that adds one)', 'none');

rollback;
