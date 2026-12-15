-- ---------------------------------------------------------------------------
-- MNU-005: restore a menu version, clone a menu (0246)
-- ---------------------------------------------------------------------------
--   chef@   Menu write
--   staff@  Menu read only
-- Versions are taken at commit (a deferred trigger); `set constraints all
-- immediate` takes them here, inside the test's own transaction.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'MENU' and business_unit_id is null;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

-- Version 1: Summer, with soup at 9 and salad at 12, both in Starters.
insert into menus (id, org_id, name, active_from, active_to) values
  ('b0000000-0000-4000-8000-000000170001', :'demo', 'T-170 Summer', '2026-06-01', '2026-08-31');
insert into menu_sections (id, org_id, menu_id, name, sort_order) values
  ('b0000000-0000-4000-8000-000000170010', :'demo', 'b0000000-0000-4000-8000-000000170001', 'Starters', 1);
insert into menu_items (id, org_id, menu_id, display_name, selling_price, sort_order, section_id) values
  ('b0000000-0000-4000-8000-000000170101', :'demo', 'b0000000-0000-4000-8000-000000170001', 'Soup', 9, 1, 'b0000000-0000-4000-8000-000000170010'),
  ('b0000000-0000-4000-8000-000000170102', :'demo', 'b0000000-0000-4000-8000-000000170001', 'Salad', 12, 2, 'b0000000-0000-4000-8000-000000170010');
set constraints all immediate;
set constraints all deferred;

-- Version 2: soup up to 11 with a bread modifier, salad gone, a steak added.
update menu_items set selling_price = 11 where id = 'b0000000-0000-4000-8000-000000170101';
insert into menu_item_modifiers (org_id, menu_item_id, name, price_delta) values
  (:'demo', 'b0000000-0000-4000-8000-000000170101', 'Extra bread', 2);
delete from menu_items where id = 'b0000000-0000-4000-8000-000000170102';
insert into menu_items (id, org_id, menu_id, display_name, selling_price, sort_order) values
  ('b0000000-0000-4000-8000-000000170103', :'demo', 'b0000000-0000-4000-8000-000000170001', 'Steak', 30, 3);
update menus set name = 'T-170 Summer, late' where id = 'b0000000-0000-4000-8000-000000170001';
set constraints all immediate;
set constraints all deferred;

select '── who may restore ───────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select restore_menu_version('b0000000-0000-4000-8000-000000170001', 1)$$,
  'somebody who can read menus but not edit them cannot restore one', 'MENU');

select '── a restore ─────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select restore_menu_version('b0000000-0000-4000-8000-000000170001', 1)::text$$,
  'says what came off and what came back without its modifiers', '{"removed": 1, "returned_without_modifiers": 1}');
select t.expect_value($$select m.name || ': ' || string_agg(i.display_name || ' ' || trim_scale(i.selling_price) || coalesce(' in ' || s.name, ''), ', ' order by i.sort_order)
    from menus m join menu_items i on i.menu_id = m.id left join menu_sections s on s.id = i.section_id
   where m.id = 'b0000000-0000-4000-8000-000000170001' group by m.name$$,
  'the dishes, prices, sections and name are as version 1 had them', 'T-170 Summer: Soup 9 in Starters, Salad 12 in Starters');
select t.expect_value($$select count(*)::text from menu_item_modifiers where menu_item_id = 'b0000000-0000-4000-8000-000000170101'$$,
  'a dish that stayed on keeps its modifiers', '1');
select t.expect_value($$select count(*)::text from menu_items where id = 'b0000000-0000-4000-8000-000000170102'$$,
  'a dish that comes back keeps its old id', '1');
set constraints all immediate;
set constraints all deferred;
select t.expect_value($$select string_agg(version_no || ' ' || (snapshot ->> 'name'), ' | ' order by version_no) from entity_versions
   where entity_type = 'menus' and entity_id = 'b0000000-0000-4000-8000-000000170001'$$,
  'the restore is a new version and the one it replaced is still there',
  '1 T-170 Summer | 2 T-170 Summer, late | 3 T-170 Summer');

select '── a clone ───────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select clone_menu('b0000000-0000-4000-8000-000000170001', 'T-170 Copy')$$,
  'somebody who cannot edit menus cannot clone one', 'MENU');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select clone_menu('b0000000-0000-4000-8000-000000170001', 'T-170 Next summer', null, '2027-06-01', '2027-08-31') as clone \gset
select t.expect_value(format($$select concat_ws(' / ', m.name, m.active_from, m.active_to,
         (select string_agg(i.display_name || ' ' || trim_scale(i.selling_price) || coalesce(' in ' || s.name, ''), ', ' order by i.sort_order)
            from menu_items i left join menu_sections s on s.id = i.section_id where i.menu_id = m.id),
         (select count(*) from menu_item_modifiers x join menu_items i on i.id = x.menu_item_id where i.menu_id = m.id),
         (select count(*) from menu_sections s where s.menu_id = m.id))
    from menus m where m.id = %L$$, :'clone'),
  'the clone has its own name and dates, the dishes in their own copy of the sections, and the modifiers',
  'T-170 Next summer / 2027-06-01 / 2027-08-31 / Soup 9 in Starters, Salad 12 in Starters / 1 / 1');
select t.expect_value(format($$select count(*)::text from menu_items i join menu_sections s on s.id = i.section_id
   where i.menu_id = %L and s.menu_id <> i.menu_id$$, :'clone'),
  'no cloned dish points at the old menu''s section', '0');

select '── another venue''s menu ─────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$select clone_menu('b0000000-0000-4000-8000-000000170001', 'Mine now')$$,
  'a menu the caller cannot see cannot be cloned', 'menu not found');
select t.expect_refused($$select restore_menu_version('b0000000-0000-4000-8000-000000170001', 2)$$,
  'nor restored', 'menu not found');

rollback;
