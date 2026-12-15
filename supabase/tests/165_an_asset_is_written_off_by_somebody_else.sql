-- ---------------------------------------------------------------------------
-- AST-010: disposal on a reason, approved by somebody else with Costs (0240)
-- ---------------------------------------------------------------------------
--   chef@   every section WRITE: asks
--   admin@  ADMIN of the venue: decides
--   staff@  Maintenance READ only
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-165', true);

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now())
on conflict do nothing;
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'ADMIN')
on conflict do nothing;
-- admin@ is given Costs and Maintenance write directly: what is under test
-- is who decides, not how the grant was made.
delete from member_access where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-0000000001a1'
   and section_code in ('COSTS', 'MAINTENANCE') and business_unit_id is null;
insert into member_access (org_id, user_id, section_code, level, granted_by_email) values
  (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'COSTS', 'WRITE', 'T-165'),
  (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'MAINTENANCE', 'WRITE', 'T-165');
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'MAINTENANCE' and business_unit_id is null;

insert into assets (id, org_id, code, name) values
  ('b0000000-0000-4000-8000-000000165001', :'demo', 'T-165', 'T-165 Old dishwasher');
insert into asset_costs (asset_id, purchase_cost) values ('b0000000-0000-4000-8000-000000165001', 9000);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── not directly ──────────────────────────────────────────────────';
select t.expect_refused($$update assets set status = 'DISPOSED' where id = 'b0000000-0000-4000-8000-000000165001'$$,
  'an asset cannot be set to Disposed by a plain update', 'request and approval');
select t.expect_refused($$insert into assets (org_id, code, name, status) values ((select id from organizations where name = 'Demo Kitchen'), 'T-165-X', 'T-165 ghost', 'DISPOSED')$$,
  'nor registered as already disposed', 'not registered as disposed');
select t.expect_refused($$insert into asset_disposals (org_id, asset_id, method, reason) values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000000165001', 'SOLD', 'x')$$,
  'nor is a request written by hand', 'permission denied');

select '── asking ────────────────────────────────────────────────────────';
select t.expect_refused($$select request_asset_disposal('b0000000-0000-4000-8000-000000165001', 'SCRAPPED', '  ')$$,
  'a disposal needs a reason', 'needs a reason');
select t.fixture($$select request_asset_disposal('b0000000-0000-4000-8000-000000165001', 'SOLD', 'Leaks; replaced by the new one')$$);
select id as disposal from asset_disposals where asset_id = 'b0000000-0000-4000-8000-000000165001' \gset
select t.expect_refused($$select request_asset_disposal('b0000000-0000-4000-8000-000000165001', 'SCRAPPED', 'again')$$,
  'one open request per asset', 'already has a disposal waiting');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select request_asset_disposal('b0000000-0000-4000-8000-000000165001', 'SCRAPPED', 'mine')$$,
  'somebody who only reads Maintenance cannot ask', 'needs write access to Maintenance');
select t.expect_value($$select count(*)::text from asset_disposals where asset_id = 'b0000000-0000-4000-8000-000000165001'$$,
  'but can see that it was asked', '1');

select '── nobody approves their own ─────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused(format($$select decide_asset_disposal(%L, true, 500, null)$$, :'disposal'),
  'the person who asked cannot approve it, even with Costs', 'nobody approves their own');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused(format($$select decide_asset_disposal(%L, true, 500, null)$$, :'disposal'),
  'nor can somebody without Costs', 'write access to Costs');

select '── somebody else decides ─────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_refused(format($$select decide_asset_disposal(%L, true, null, null)$$, :'disposal'),
  'an approval states what it fetched', 'what it fetched');
select t.expect_ok(format($$select decide_asset_disposal(%L, true, 750, 'Sold to the staff canteen')$$, :'disposal'),
  'another person with Costs approves it');
select t.expect_value($$select a.status || ' ' || c.disposal_proceeds::numeric(18,2) || ' ' || (c.disposed_on = current_date)::text
    || ' ' || d.status || ' ' || d.decided_by_email
    from assets a join asset_costs c on c.asset_id = a.id join asset_disposals d on d.asset_id = a.id
   where a.id = 'b0000000-0000-4000-8000-000000165001'$$,
  'the asset is disposed of, with what it fetched and who approved it', 'DISPOSED 750.00 true APPROVED admin@test.local');
select t.expect_refused(format($$select decide_asset_disposal(%L, false, null, 'changed my mind')$$, :'disposal'),
  'a decision is not taken twice', 'already approved');

select '── and it stays disposed ─────────────────────────────────────────';
select t.expect_refused($$update assets set status = 'IN_SERVICE' where id = 'b0000000-0000-4000-8000-000000165001'$$,
  'a disposed asset is not brought back by an update', 'stays on record');

select '── a refusal says why ────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into assets (id, org_id, code, name) values ('b0000000-0000-4000-8000-000000165002', :'demo', 'T-165-B', 'T-165 Mixer');
select t.fixture($$select request_asset_disposal('b0000000-0000-4000-8000-000000165002', 'SCRAPPED', 'Motor noisy')$$);
select id as d2 from asset_disposals where asset_id = 'b0000000-0000-4000-8000-000000165002' \gset
select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_refused(format($$select decide_asset_disposal(%L, false, null, '')$$, :'d2'),
  'turning it down needs a reason', 'needs a reason');
select t.expect_ok(format($$select decide_asset_disposal(%L, false, null, 'Get it serviced first')$$, :'d2'),
  'with one it is turned down');
select t.expect_value($$select status from assets where id = 'b0000000-0000-4000-8000-000000165002'$$,
  'and the asset is still in service', 'IN_SERVICE');

rollback;
