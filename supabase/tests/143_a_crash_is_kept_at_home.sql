-- ---------------------------------------------------------------------------
-- PLT-009: crash reports stay in the venue's own database (0212)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');

select t.expect_rows($$insert into client_errors (message, where_seen, correlation_id, path)
                       values ('T143 boom', 'page /recipes', 'abc-123', '/recipes')$$,
  'any member records a crash, even one with no section at all', 1);
select t.expect_value($$select count(*)::text from client_errors where message = 'T143 boom'$$,
  'but cannot read the list back: crashes are for the administrators', '0');
select t.expect_refused($$update client_errors set message = 'edited'$$,
  'a crash report cannot be edited', 'permission denied');
select t.expect_refused($$delete from client_errors$$,
  'or deleted', 'permission denied');
select t.expect_refused($$insert into client_errors (message, where_seen, user_id)
                          values ('T143 as somebody else', 'x', 'a0000000-0000-0000-0000-000000000001')$$,
  'nor written as somebody else', 'permission denied');
select t.expect_refused($$insert into client_errors (message, where_seen) values (repeat('x', 501), 'x')$$,
  'a message longer than 500 characters is refused', 'client_errors_message_check');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select where_seen || ' ' || correlation_id || ' ' || (user_id = 'a0000000-0000-0000-0000-000000000003')::text
                         from client_errors where message = 'T143 boom'$$,
  'the owner reads it, with the request id and who it happened to', 'page /recipes abc-123 true');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.fixture($$insert into client_errors (message, where_seen) select 'T143 loop', 'x' from generate_series(1, 29)$$);
select t.expect_refused($$insert into client_errors (message, where_seen) values ('T143 one too many', 'x')$$,
  'a crash loop stops at thirty reports in ten minutes', 'too many crash reports');

reset role;
update client_errors set occurred_at = now() - interval '31 days' where message = 'T143 boom';
select t.expect_value($$select (public.sweep_client_errors() >= 1)::text$$,
  'reports older than thirty days are swept', 'true');
select t.expect_value($$select count(*)::text from client_errors where message = 'T143 boom'$$,
  'and are gone afterwards', '0');

rollback;
