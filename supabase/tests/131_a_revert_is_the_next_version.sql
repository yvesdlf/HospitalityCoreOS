-- ---------------------------------------------------------------------------
-- AUD-004: bringing a version back is saved as the next version, and the
-- history it reverts stays as it was (0170; the restore is the app's Save)
-- ---------------------------------------------------------------------------
-- The app puts version 1's content back into the editor and saves it the
-- ordinary way: the header and the lines as they were. Here that save is
-- written out, ending with SET CONSTRAINTS ALL IMMEDIATE as a commit would.
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-131', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit)
values ('b0000000-0000-4000-8000-000000131001', :'demo', 'T-Rice-131', 'Store', 'g', 'ACTIVE', 'g', 'g'),
       ('b0000000-0000-4000-8000-000000131002', :'demo', 'T-Saffron-131', 'Store', 'g', 'ACTIVE', 'g', 'g');

-- v1
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, menu_price)
values ('b0000000-0000-4000-8000-000000131010', :'demo', 'T-Risotto-131', 'Mains', 'NEW', 4, 'portion', 100);
insert into recipe_lines (recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000131010', 1, 'b0000000-0000-4000-8000-000000131001', 320, 'g', 320, 'g');
set constraints all immediate; set constraints all deferred;

-- v2: renamed, repriced, a line added and the rice changed.
update recipes set name = 'T-Saffron risotto-131', menu_price = 140 where id = 'b0000000-0000-4000-8000-000000131010';
update recipe_lines set nett_qty = 300, gross_qty = 300 where recipe_id = 'b0000000-0000-4000-8000-000000131010';
insert into recipe_lines (recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values ('b0000000-0000-4000-8000-000000131010', 2, 'b0000000-0000-4000-8000-000000131002', 1, 'g', 1, 'g');
set constraints all immediate; set constraints all deferred;

create temp table before131 as
  select version_no, snapshot, saved_at from entity_versions where entity_id = 'b0000000-0000-4000-8000-000000131010';

-- Bring v1 back, as the editor's Save writes it.
update recipes set name = 'T-Risotto-131', menu_price = 100 where id = 'b0000000-0000-4000-8000-000000131010';
delete from recipe_lines where recipe_id = 'b0000000-0000-4000-8000-000000131010' and line_number = 2;
update recipe_lines set nett_qty = 320, gross_qty = 320 where recipe_id = 'b0000000-0000-4000-8000-000000131010';
set constraints all immediate; set constraints all deferred;

reset role;
select t.act_as_nobody();
select t.expect_value($$select string_agg(version_no::text, ',' order by version_no) from entity_versions
                         where entity_id = 'b0000000-0000-4000-8000-000000131010'$$,
  'the revert is version 3, not a rewind to 1', '1,2,3');
select t.expect_value($$
  select (v3.snapshot - 'version' - 'updated_at' - 'lines') = (v1.snapshot - 'version' - 'updated_at' - 'lines')
     and (select jsonb_agg(l - 'id') from jsonb_array_elements(v3.snapshot -> 'lines') l)
       = (select jsonb_agg(l - 'id') from jsonb_array_elements(v1.snapshot -> 'lines') l)
    from entity_versions v1, entity_versions v3
   where v1.entity_id = v3.entity_id and v1.entity_id = 'b0000000-0000-4000-8000-000000131010'
     and v1.version_no = 1 and v3.version_no = 3$$,
  'and says what version 1 said', 'true');
select t.expect_value($$
  select count(*)::text from before131 b join entity_versions e
      on e.entity_id = 'b0000000-0000-4000-8000-000000131010' and e.version_no = b.version_no
   where e.snapshot = b.snapshot and e.saved_at = b.saved_at$$,
  'versions 1 and 2 are exactly as they were', '2');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_refused($$update entity_versions set snapshot = '{}' where entity_id = 'b0000000-0000-4000-8000-000000131010'$$,
  'and a revert cannot be done by rewriting the history instead', 'permission denied');

rollback;
