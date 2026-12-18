-- ---------------------------------------------------------------------------
-- merge_products refuses a merge the caller could not do by hand (0205)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into organizations (id, name, slug)
values ('b0000000-0000-4000-8000-000000138000', 'T-138 Elsewhere', 't-138-elsewhere');

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit)
values ('b0000000-0000-4000-8000-000000138001', :'demo', 'T-138 Shallot', 'Produce', 'kg', 'ACTIVE', 'g', 'g'),
       ('b0000000-0000-4000-8000-000000138002', :'demo', 'T-138 Shallots', 'Produce', 'kg', 'ACTIVE', 'g', 'g'),
       ('b0000000-0000-4000-8000-000000138003', 'b0000000-0000-4000-8000-000000138000', 'T-138 Their shallot', 'Produce', 'kg', 'ACTIVE', 'g', 'g');

select '── somebody from no venue at all ─────────────────────────────';

/*
 * A real outsider, not nobody@: nobody@ is a member here with every section
 * at NONE, and the products section guard refuses a member. The hole was an
 * account from another venue (signing up makes you the owner of your own),
 * which that guard leaves to row-level security, and a definer function had
 * already stepped past it.
 */
insert into auth.users (id, email, instance_id, aud, role)
values ('a0000000-0000-0000-0000-000000138099', 't-outsider@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000138099', 't-outsider@test.local');
select t.expect_refused($$select merge_products('b0000000-0000-4000-8000-000000138001',
    array['b0000000-0000-4000-8000-000000138002']::uuid[])$$,
  'cannot merge a venue''s products by knowing their ids', 'edit access');
reset role;
select t.expect_value($$select count(*)::text from products where id = 'b0000000-0000-4000-8000-000000138002'$$,
  'and the product is still there', '1');

set local role authenticated;
-- The id is written in, not looked up: as the outsider the lookup is hidden
-- by row-level security and would pass a null, which proves nothing.
select t.expect_refused('select * from claim_ai_call(' || quote_literal(:'demo') || ', ''anthropic'', ''T-138'')',
  'nor spend its assistant allowance', 'not a member');
select t.expect_refused($$select drain_storage_deletions()$$,
  'nor run the storage drain, which is the timer''s', 'permission denied');

select '── a chef of this venue ──────────────────────────────────────';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select merge_products('b0000000-0000-4000-8000-000000138001',
    array['b0000000-0000-4000-8000-000000138003']::uuid[])$$,
  'cannot pull another venue''s product into theirs', 'same venue');
select t.expect_refused($$select merge_products('b0000000-0000-4000-8000-000000138003',
    array['b0000000-0000-4000-8000-000000138001']::uuid[])$$,
  'nor merge theirs into another venue''s', 'same venue');
select t.expect_refused($$select merge_products_unchecked('b0000000-0000-4000-8000-000000138001',
    array['b0000000-0000-4000-8000-000000138002']::uuid[])$$,
  'and the unchecked body cannot be called directly', 'permission denied');
select t.expect_ok($$select merge_products('b0000000-0000-4000-8000-000000138001',
    array['b0000000-0000-4000-8000-000000138002']::uuid[])$$,
  'but merges two of their own');
reset role;
select t.expect_value($$select count(*)::text from products where id in ('b0000000-0000-4000-8000-000000138002')$$,
  'which removes the duplicate', '0');
select t.expect_value($$select count(*)::text from products where id = 'b0000000-0000-4000-8000-000000138003'$$,
  'and leaves the other venue''s product alone', '1');

select '── a claim on the allowance is recorded by whoever made it ───';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
create temp table t138_claim on commit drop as
  select claim_id from claim_ai_call((select id from organizations where name = 'Demo Kitchen'), 'anthropic', 'T-138');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select record_ai_usage((select claim_id from t138_claim), 'model', 900000, 900000)$$,
  'a colleague cannot write usage onto the owner''s claim', 'no such AI call');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select record_ai_usage((select claim_id from t138_claim), 'model', 10, 10)$$,
  'the owner records their own');

rollback;
