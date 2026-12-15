-- ---------------------------------------------------------------------------
-- AST-011: the annual asset audit (0241)
-- ---------------------------------------------------------------------------
--   chef@   every section WRITE: walks the register
--   staff@  Maintenance READ only
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-166', true);
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'MAINTENANCE' and business_unit_id is null;
-- Any audit the demo data or another run left open is closed, so this one can start.
update asset_audits set status = 'CLOSED' where org_id = :'demo' and status = 'OPEN';

insert into locations (id, org_id, code, name) values
  ('b0000000-0000-4000-8000-000000166031', :'demo', 'T166-K', 'T-166 Kitchen'),
  ('b0000000-0000-4000-8000-000000166032', :'demo', 'T166-S', 'T-166 Store');
insert into assets (id, org_id, code, name, location_id) values
  ('b0000000-0000-4000-8000-000000166001', :'demo', 'T-166-A', 'T-166 Slicer', 'b0000000-0000-4000-8000-000000166031'),
  ('b0000000-0000-4000-8000-000000166002', :'demo', 'T-166-B', 'T-166 Mixer', 'b0000000-0000-4000-8000-000000166031'),
  ('b0000000-0000-4000-8000-000000166003', :'demo', 'T-166-C', 'T-166 Scale', 'b0000000-0000-4000-8000-000000166031'),
  ('b0000000-0000-4000-8000-000000166004', :'demo', 'T-166-D', 'T-166 Blender', 'b0000000-0000-4000-8000-000000166031');

set local role authenticated;

select '── who may start one ─────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select start_asset_audit((select id from organizations where name = 'Demo Kitchen'), 'T-166')$$,
  'somebody who only reads Maintenance cannot start an audit', 'write access to Maintenance');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select start_asset_audit(:'demo', 'T-166 annual') as audit \gset
select t.expect_value(format($$select count(*)::text from asset_audit_lines where audit_id = %L and asset_id::text like 'b0000000-0000-4000-8000-000000166%%'$$, :'audit'),
  'the register is copied onto the sheet', '4');
select t.expect_refused($$select start_asset_audit((select id from organizations where name = 'Demo Kitchen'), 'T-166 again')$$,
  'one open audit at a time', 'already open');

select '── walking it ────────────────────────────────────────────────────';
select id as la from asset_audit_lines where audit_id = :'audit' and asset_id = 'b0000000-0000-4000-8000-000000166001' \gset
select id as lb from asset_audit_lines where audit_id = :'audit' and asset_id = 'b0000000-0000-4000-8000-000000166002' \gset
select id as lc from asset_audit_lines where audit_id = :'audit' and asset_id = 'b0000000-0000-4000-8000-000000166003' \gset
select t.expect_ok(format($$select record_asset_check(%L, 'FOUND', null, null)$$, :'la'), 'found where it should be');
select t.expect_refused(format($$select record_asset_check(%L, 'FOUND_ELSEWHERE', null, null)$$, :'lb'),
  'found elsewhere says where', 'says where');
select t.expect_refused(format($$select record_asset_check(%L, 'FOUND_ELSEWHERE', 'b0000000-0000-4000-8000-000000166031', null)$$, :'lb'),
  'and somewhere other than where it should be', 'somewhere other');
select t.expect_ok(format($$select record_asset_check(%L, 'FOUND_ELSEWHERE', 'b0000000-0000-4000-8000-000000166032', 'In the store')$$, :'lb'), 'found in the store');
select t.expect_ok(format($$select record_asset_check(%L, 'MISSING', null, 'Not in the kitchen or the store')$$, :'lc'), 'missing');
select t.expect_ok(format($$select record_unregistered_find(%L, 'T-166 Sous-vide bath', 'b0000000-0000-4000-8000-000000166031', null)$$, :'audit'),
  'something not on the register is recorded');
select t.expect_refused(format($$select record_unregistered_find(%L, '  ', null, null)$$, :'audit'),
  'an unregistered find says what it is', 'unregistered_described');
select t.expect_refused(format($$update asset_audit_lines set result = 'FOUND' where id = %L$$, :'lc'),
  'a line is not written by hand', 'permission denied');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused(format($$select record_asset_check(%L, 'FOUND', null, null)$$, :'lc'),
  'somebody who only reads cannot mark lines', 'write access to Maintenance');

select '── closing it ────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok(format($$select close_asset_audit(%L)$$, :'audit'), 'the audit is closed with a line unchecked');
select t.expect_value($$select string_agg(code || ':' || coalesce(l.result, 'not checked'), ' ' order by code)
    from asset_audit_lines l join assets a on a.id = l.asset_id
   where l.audit_id = (select id from asset_audits where title = 'T-166 annual') and a.code like 'T-166-%'$$,
  'the unchecked line stays not checked, not missing', 'T-166-A:FOUND T-166-B:FOUND_ELSEWHERE T-166-C:MISSING T-166-D:not checked');
select t.expect_value($$select string_agg(a.code || '@' || l.code || ':' || a.status, ' ' order by a.code)
    from assets a join locations l on l.id = a.location_id where a.code like 'T-166-%'$$,
  'what was found elsewhere has moved on the register; what is missing is not disposed of',
  'T-166-A@T166-K:IN_SERVICE T-166-B@T166-S:IN_SERVICE T-166-C@T166-K:IN_SERVICE T-166-D@T166-K:IN_SERVICE');
select t.expect_refused(format($$select record_asset_check(%L, 'FOUND', null, null)$$, :'lc'),
  'a closed audit does not change', 'this audit is closed');

rollback;
