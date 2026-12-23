-- ---------------------------------------------------------------------------
-- INS-009: a reporting tool reads with a key of its own (0291)
-- ---------------------------------------------------------------------------
-- The owner appoints themselves the connection administrator and makes a
-- SALES key. Another venue has takings on the same day, which the key must
-- never see.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000207900', 'T-207 Elsewhere', 't207-elsewhere');

-- Setup only, in replica mode: takings rules are tested in their own suites.
set local session_replication_role = replica;
insert into daily_takings (org_id, business_unit_id, channel_id, on_date, gross_amount, commission_amount, covers)
select o.id,
       (select id from business_units where org_id = o.id order by code limit 1),
       (select id from revenue_channels where org_id = o.id order by code limit 1),
       date '1999-03-01', v.gross, null, 10
  from (values (:'demo'::uuid, 1234.50::numeric), ('b0000000-0000-4000-8000-000000207900'::uuid, 999999::numeric)) v(id, gross)
  join organizations o on o.id = v.id;
set local session_replication_role = origin;
insert into bi_calls (org_id, refused) values ('b0000000-0000-4000-8000-000000207900', 'T-207 a call on the other venue');

set local role authenticated;
select '── only the appointed administrator makes keys ──────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select create_bi_key((select id from organizations where name = 'Demo Kitchen'), 'x', array['SALES'], null)$$,
  'a member who is not appointed cannot make a key', 'appointed connection administrator');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select create_bi_key((select id from organizations where name = 'Demo Kitchen'), 'x', array['SALES'], null)$$,
  'nor can the owner until they are appointed', 'appointed connection administrator');
select appoint_connection_administrator(:'demo', 'a0000000-0000-0000-0000-000000000001');
select create_bi_key(:'demo', 'Power BI', array['sales'], null) as k \gset
select create_bi_key(:'demo', 'Old', array['SALES', 'COST_OF_GOODS'], null) as old \gset
select set_config('t.k', :'k', false), set_config('t.old', :'old', false);
select t.expect_refused($$select create_bi_key((select id from organizations where name = 'Demo Kitchen'), 'x', array['LABOUR'], null)$$,
  'a key cannot be scoped to pay-derived figures', 'bi_keys_datasets_check');
select t.expect_refused($$update bi_keys set datasets = array['SALES', 'COST_OF_GOODS'] where name = 'Power BI'$$,
  'a key''s scope is not edited after it is made', 'permission denied');
select t.expect_value($$select count(*)::text from information_schema.column_privileges
   where table_name = 'bi_keys' and column_name = 'key_hash' and grantee = 'authenticated'$$,
  'the stored hash is not readable, even by the administrator', '0');
select t.expect_ok($$select revoke_bi_key((select id from bi_keys where name = 'Old'), 'T-207 rotated')$$, 'a key is revoked with a reason');

select '── what the key reads ────────────────────────────────────────────';
-- bi_read is the service role's to call (the edge function); read as postgres.
reset role;
select t.act_as_nobody();
select t.expect_value($$select has_function_privilege('anon', 'bi_read(text,text,date,date)', 'execute')::text || ':' ||
     has_function_privilege('authenticated', 'bi_read(text,text,date,date)', 'execute')::text$$,
  'nobody signed in or not can call the reader directly', 'false:false');
select t.expect_value($$select r -> 'rows' ->> 'length' from (select jsonb_build_object('rows', jsonb_build_object('length',
      jsonb_array_length(x -> 'rows') || ' rows, gross ' || (x -> 'rows' -> 0 ->> 'gross_amount')
      || ', row_count ' || (x ->> 'row_count') || ', truncated ' || (x ->> 'truncated'))) r
      from (select bi_read(current_setting('t.k'), 'sales', '1999-03-01', '1999-03-01') x) q) z$$,
  'the key reads its own venue''s takings and nobody else''s', '1 rows, gross 1234.50000, row_count 1, truncated false');
select t.expect_value($$select bi_read(current_setting('t.k'), 'COST_OF_GOODS', '1999-03-01', '1999-03-01') ->> 'error'$$,
  'not a dataset it was not given', 'dataset not allowed for this key');
select t.expect_value($$select bi_read(current_setting('t.old'), 'SALES', '1999-03-01', '1999-03-01') ->> 'error'$$,
  'a revoked key reads nothing', 'key revoked');
select t.expect_value($$select bi_read(current_setting('t.k') || 'x', 'SALES', '1999-03-01', '1999-03-01') ->> 'error'$$,
  'nor does a wrong one', 'unknown key');
select t.expect_value($$select bi_read(current_setting('t.k'), 'SALES', '1999-01-01', '2000-01-02') ->> 'error'$$,
  'and no more than 366 days at once', 'at most 366 days per call');
select t.expect_value($$select has_table_privilege('anon', 'bi_keys', 'select')::text$$, 'the anonymous caller cannot list keys', 'false');

select '── expiry and the ledger ─────────────────────────────────────────';
select t.expect_refused($$update bi_keys set datasets = array['SALES', 'COST_OF_GOODS'] where name = 'Power BI'$$,
  'even with full table rights, a key is not edited outside its functions', 'made or revoked, not edited');
set local hcos.bi_key_write = 'on';
update bi_keys set expires_on = public.venue_today(org_id) - 1 where name = 'Power BI';
set local hcos.bi_key_write = '';
select t.expect_value($$select bi_read(current_setting('t.k'), 'SALES', '1999-03-01', '1999-03-01') ->> 'error'$$,
  'an expired key reads nothing', 'key expired');
select t.expect_value($$select string_agg(coalesce(refused, 'ok:' || row_count), ', ' order by id) from bi_calls
   where org_id = (select id from organizations where name = 'Demo Kitchen') and from_date = '1999-03-01'$$,
  'every call is in the ledger, refusals included',
  'ok:1, dataset not allowed for this key, key revoked, key expired');
select t.expect_value($$select count(*)::text from bi_calls where org_id is null$$,
  'a call with an unknown key leaves no row nobody could read or delete', '0');
select t.expect_refused($$delete from bi_calls$$, 'and the ledger cannot be edited', 'append-only');
select t.expect_ok($$delete from organizations where id = 'b0000000-0000-4000-8000-000000207900'$$,
  'but a venue that is deleted takes its keys and calls with it');

rollback;
