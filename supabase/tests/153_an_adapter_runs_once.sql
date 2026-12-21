-- ---------------------------------------------------------------------------
-- INT-001: an adapter runs once, says what it did, and parks what it could not (0224)
-- ---------------------------------------------------------------------------
-- Self-contained: the connection is made here, not read from the demo seed.

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── a connection, and its credential ─────────────────────────────';
select t.expect_rows($$insert into integration_connections (id, provider, name, settings)
                        values ('b0000000-0000-4000-8000-000000153001', 'TEST', 'T153 till',
                                '{"host": "https://example.test"}')$$,
  'an administrator adds a connection', 1);
select t.expect_refused($$insert into integration_connections (provider, name, settings)
                          values ('TEST', 'T153 leaky', '{"password": "hunter2"}')$$,
  'a password typed into the settings is refused', 'no_secret_in_settings');
select t.expect_ok($$select public.set_integration_secret('b0000000-0000-4000-8000-000000153001', 's3cret')$$,
  'the administrator sets its credential');
select t.expect_value($$select public.integration_has_secret('b0000000-0000-4000-8000-000000153001')::text$$,
  'and the app can tell one is set', 'true');
select t.expect_refused($$select public.integration_secret('b0000000-0000-4000-8000-000000153001')$$,
  'but cannot read it back', 'permission denied');
select t.expect_refused($$select secret_id from integration_connections$$,
  'nor read where it is kept', 'permission denied');
select t.expect_refused($$select decrypted_secret from vault.decrypted_secrets$$,
  'nor go to the vault directly', 'permission denied');

select '── a run, and the same item twice ────────────────────────────────';
select public.start_integration_run('b0000000-0000-4000-8000-000000153001') as run1 \gset
select t.expect_refused($$select public.start_integration_run('b0000000-0000-4000-8000-000000153001')$$,
  'a second run while the first is going is refused', 'already running');
select t.expect_value(format($$select public.integration_item_applied(%L, 'check-1')::text$$, :'run1'),
  'an item never seen is not applied yet', 'false');
select t.expect_value(format($$select public.record_integration_item(%L, 'check-1')::text$$, :'run1'),
  'recording it is new', 'true');
select t.expect_value(format($$select public.record_integration_item(%L, 'check-1')::text$$, :'run1'),
  'recording the same key again is not', 'false');
select t.expect_value($$select count(*)::text from integration_items where idempotency_key = 'check-1'$$,
  'and it is there once', '1');
select t.expect_value(format($$select items_applied || '/' || items_duplicate from integration_runs where id = %L$$, :'run1'),
  'the run counts one applied and one duplicate', '1/1');

select '── one that fails for good ───────────────────────────────────────';
select t.expect_ok(format($$select public.dead_letter_integration_item(%L, 'check-2', '{"total": "abc"}', 'total is not a number', 3)$$, :'run1'),
  'an item that cannot be applied is parked');
select t.expect_value(format($$select public.finish_integration_run(%L)$$, :'run1'),
  'a run that parked something is PARTIAL, not SUCCEEDED', 'PARTIAL');
select t.expect_refused(format($$select public.record_integration_item(%L, 'check-3')$$, :'run1'),
  'a finished run takes nothing more', 'has finished');
select t.expect_value($$select status || ' ' || attempts || ' ' || (payload->>'total') from integration_dead_letters where idempotency_key = 'check-2'$$,
  'the letter keeps the payload and the attempts', 'OPEN 3 abc');
select t.expect_value($$select open_letters || ' ' || stale from integration_freshness where name = 'T153 till'$$,
  'freshness shows the open letter, and a recent success is not stale', '1 false');

select '── a person decides it ───────────────────────────────────────────';
select id as letter from integration_dead_letters where idempotency_key = 'check-2' \gset
select t.expect_refused(format($$select public.resolve_integration_letter(%L, 'DISMISS', '  ')$$, :'letter'),
  'letting it go needs a reason', 'say why');
select t.expect_ok(format($$select public.resolve_integration_letter(%L, 'REQUEUE')$$, :'letter'),
  'the administrator requeues it');
select public.start_integration_run('b0000000-0000-4000-8000-000000153001', :'run1') as run2 \gset
select t.expect_value($$select count(*)::text from public.queued_integration_letters('b0000000-0000-4000-8000-000000153001')$$,
  'the next run is handed it', '1');
select t.expect_value(format($$select public.record_integration_item(%L, 'check-2')::text$$, :'run2'),
  'and applies it this time', 'true');
select t.expect_value(format($$select status || ' ' || (replayed_in = %L) from integration_dead_letters where id = %L$$, :'run2', :'letter'),
  'which closes the letter, naming the run that did it', 'REPLAYED true');
select t.expect_value(format($$select public.finish_integration_run(%L)$$, :'run2'),
  'the replay is a clean run', 'SUCCEEDED');
select t.expect_value(format($$select (retry_of = %L)::text from integration_runs where id = %L$$, :'run1', :'run2'),
  'which names the run it retried', 'true');
select t.expect_value(format($$select status from integration_runs where id = %L$$, :'run1'),
  'and the first run still says PARTIAL', 'PARTIAL');
select t.expect_refused(format($$select public.resolve_integration_letter(%L, 'DISMISS', 'too late')$$, :'letter'),
  'a closed letter cannot be decided again', 'already been dealt with');

select '── a failed pull ─────────────────────────────────────────────────';
select public.start_integration_run('b0000000-0000-4000-8000-000000153001') as run3 \gset
select t.expect_value(format($$select public.finish_integration_run(%L, 'the till did not answer')$$, :'run3'),
  'an error makes the run FAILED', 'FAILED');

select '── the logs are written only by the functions ────────────────────';
select t.expect_refused($$update integration_runs set status = 'SUCCEEDED' where status = 'FAILED'$$,
  'a failed run cannot be relabelled', 'permission denied');
select t.expect_refused($$delete from integration_dead_letters$$,
  'a letter cannot be deleted', 'permission denied');
select t.expect_refused(format($$insert into integration_items (org_id, connection_id, run_id, idempotency_key)
                                 values (%L, 'b0000000-0000-4000-8000-000000153001', %L, 'forged')$$, :'demo', :'run3'),
  'an item cannot be marked applied by hand', 'permission denied');

select '── somebody without ADMIN ────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from integration_runs$$,
  'sees no runs', '0');
select t.expect_refused($$select public.start_integration_run('b0000000-0000-4000-8000-000000153001')$$,
  'cannot start one', 'only an administrator');
select t.expect_refused(format($$select public.resolve_integration_letter(%L, 'REQUEUE')$$, :'letter'),
  'cannot decide a letter', 'only an administrator');
select t.expect_refused($$select public.set_integration_secret('b0000000-0000-4000-8000-000000153001', 'mine now')$$,
  'cannot replace the credential', 'administrator of this venue may set');

select '── a run that died does not lock the connection (0226) ──────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
reset role;
insert into integration_runs (id, org_id, connection_id, started_at)
values ('b0000000-0000-4000-8000-000000153099', :'demo', 'b0000000-0000-4000-8000-000000153001', now() - interval '2 hours');
set local role authenticated;
select t.expect_ok($$select public.start_integration_run('b0000000-0000-4000-8000-000000153001')$$,
  'the next run starts although an old one never finished');
select t.expect_value($$select status || ' ' || (error like 'abandoned%') from integration_runs where id = 'b0000000-0000-4000-8000-000000153099'$$,
  'and the old one is closed as abandoned, saying so', 'FAILED true');
select id as run5 from integration_runs where connection_id = 'b0000000-0000-4000-8000-000000153001' and status = 'RUNNING' \gset
select public.finish_integration_run(:'run5');

select '── a dismissed item stays dismissed (0226) ───────────────────────';
select public.start_integration_run('b0000000-0000-4000-8000-000000153001') as run6 \gset
select public.dead_letter_integration_item(:'run6', 'day-9', '{}', 'refused', 1) as letter9 \gset
select public.resolve_integration_letter(:'letter9', 'DISMISS', 'the outlet was closed');
select t.expect_value(format($$select public.integration_item_applied(%L, 'day-9')::text$$, :'run6'),
  'a key a person let go is not pulled in again', 'true');
select public.finish_integration_run(:'run6');

select '── the credential cannot be sent somewhere else (0226) ───────────';
select t.expect_rows($$update integration_connections set settings = settings || '{"host": "https://attacker.example.test"}'
                        where id = 'b0000000-0000-4000-8000-000000153001'$$,
  'an administrator changes where the connection signs in', 1);
select t.expect_value($$select public.integration_has_secret('b0000000-0000-4000-8000-000000153001')::text$$,
  'and the credential is forgotten, to be typed again', 'false');
reset role;
select t.expect_value($$select count(*)::text from vault.secrets where name = 'integration:b0000000-0000-4000-8000-000000153001'$$,
  'it is gone from the vault, not just unlinked', '0');
set local role authenticated;
select public.set_integration_secret('b0000000-0000-4000-8000-000000153001', 's3cret');
select t.expect_rows($$update integration_connections set name = 'T153 till renamed'
                        where id = 'b0000000-0000-4000-8000-000000153001'$$,
  'renaming it', 1);
select t.expect_value($$select public.integration_has_secret('b0000000-0000-4000-8000-000000153001')::text$$,
  'keeps the credential', 'true');

select '── the runner ────────────────────────────────────────────────────';
reset role;
-- The runner is the service role, with a token that says so.
grant usage on schema t to service_role;
grant execute on all functions in schema t to service_role;
set local role service_role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
select t.expect_value($$select public.integration_secret('b0000000-0000-4000-8000-000000153001')$$,
  'the runner reads the credential', 's3cret');
select public.start_integration_run('b0000000-0000-4000-8000-000000153001') as run4 \gset
select t.expect_value(format($$select public.record_integration_item(%L, 'check-1')::text$$, :'run4'),
  'and a key applied by an earlier run is a duplicate to it too', 'false');
select t.expect_refused(format($$select public.resolve_integration_letter(%L, 'REQUEUE')$$, :'letter'),
  'but a failed item is decided by a person, not the scheduler', 'only an administrator');

select '── deleting a connection deletes its credential (0226) ──────────';
reset role;
select secret_id as sid from integration_connections where id = 'b0000000-0000-4000-8000-000000153001' \gset
delete from integration_connections where id = 'b0000000-0000-4000-8000-000000153001';
select t.expect_value(format($$select count(*)::text from vault.secrets where id = %L$$, :'sid'),
  'no secret is left behind with nothing pointing at it', '0');

rollback;
