-- ---------------------------------------------------------------------------
-- CST-007: one snapshot per venue-day, never changed, any two compared (0197)
-- ---------------------------------------------------------------------------
--   chef@    COSTS WRITE (fixtures)
--   nobody@  every section NONE
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-130', true);
\set demo '(select id from organizations where name = ''Demo Kitchen'')'
-- The hourly job may already have taken today's on the live database.
delete from cost_snapshots where org_id = :demo;

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── one a day, of everything ─────────────────────────────────────';

create temp table s130 (label text, id uuid);
grant all on s130 to authenticated;
insert into s130 select 'first', take_cost_snapshot((select id from organizations where name = 'Demo Kitchen'));
select t.expect_value($$select (select count(*) from cost_snapshot_lines l join s130 on s130.id = l.snapshot_id where item_type = 'dish')
                               = (select count(*) from recipe_costs where org_id = (select id from organizations where name = 'Demo Kitchen'))$$,
  'every dish''s cost is in it', 'true');
select t.expect_value($$select (select count(*) from cost_snapshot_lines l join s130 on s130.id = l.snapshot_id where item_type = 'product') > 0
                           and (select count(*) from cost_snapshot_lines l join s130 on s130.id = l.snapshot_id where item_type = 'preparation') > 0$$,
  'and every product''s and preparation''s', 'true');
select t.expect_value($$select taken_by from cost_snapshots join s130 on s130.id = cost_snapshots.id$$,
  'signed by whoever took it early', 'chef@test.local');

-- A price moves after the snapshot: the snapshot keeps what it was.
reset role;
select t.act_as_nobody();
create temp table d130 as
  select recipe_id, total_cog from recipe_costs where org_id = (select id from organizations where name = 'Demo Kitchen')
   order by recipe_id limit 1;
grant select on d130 to authenticated;
update recipe_costs set total_cog = total_cog + 10 where recipe_id = (select recipe_id from d130);
select t.expect_value($$select l.cost = (select total_cog from d130) from cost_snapshot_lines l join s130 on s130.id = l.snapshot_id
                         where l.item_id = (select recipe_id from d130)$$,
  'a cost that moves afterwards does not move the snapshot', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_value($$select (take_cost_snapshot((select id from organizations where name = 'Demo Kitchen')) = (select id from s130))::text$$,
  'a second call the same day returns the first snapshot, unchanged', 'true');

select '── never changed ────────────────────────────────────────────────';

select t.expect_refused($$update cost_snapshot_lines set cost = 0 where snapshot_id = (select id from s130)$$,
  'not by a costs editor', 'permission denied');
select t.expect_refused($$delete from cost_snapshots where id = (select id from s130)$$,
  'nor deleted', 'permission denied');
reset role;
select t.expect_refused($$update cost_snapshot_lines set cost = 0 where snapshot_id = (select id from s130)$$,
  'not even by the database''s owner', 'is not changed');

select '── any two compared ─────────────────────────────────────────────';

-- A second snapshot, as tomorrow's would be.
insert into cost_snapshots (id, org_id, taken_on) values
  ('b0000000-0000-4000-8000-000000130002', (select id from organizations where name = 'Demo Kitchen'), current_date + 1);
insert into cost_snapshot_lines (snapshot_id, org_id, item_type, item_id, name, cost, food_cost_percent)
select 'b0000000-0000-4000-8000-000000130002', org_id, item_type, item_id, name,
       case when item_id = (select recipe_id from d130) then cost + 10 else cost end, food_cost_percent
  from cost_snapshot_lines where snapshot_id = (select id from s130) and item_id <> (select item_id from cost_snapshot_lines
                                                    where snapshot_id = (select id from s130) and item_type = 'product' order by item_id limit 1);
insert into cost_snapshot_lines (snapshot_id, org_id, item_type, item_id, name, cost)
values ('b0000000-0000-4000-8000-000000130002', (select id from organizations where name = 'Demo Kitchen'), 'product', gen_random_uuid(), 'T-New product', 5);

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_value($$select change::text from compare_cost_snapshots((select id from s130), 'b0000000-0000-4000-8000-000000130002')
                         where item_id = (select recipe_id from d130)$$,
  'the dish that moved shows by how much', '10.00000');
select t.expect_value($$select (cost_from is null)::text || ' ' || in_from || ' ' || cost_to from compare_cost_snapshots((select id from s130), 'b0000000-0000-4000-8000-000000130002')
                         where name = 'T-New product'$$,
  'an item only in the later one has no earlier figure, not a zero, and says it was not there', 'true false 5.00000');
select t.expect_value($$select count(*)::text from compare_cost_snapshots((select id from s130), 'b0000000-0000-4000-8000-000000130002')
                         where not in_to$$,
  'and one only in the earlier one shows it went', '1');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_value($$select count(*)::text from compare_cost_snapshots((select id from s130), 'b0000000-0000-4000-8000-000000130002')$$,
  'without costs, a comparison shows nothing', '0');
select t.expect_refused($$select take_cost_snapshot((select id from organizations where name = 'Demo Kitchen'))$$,
  'nor can they take one', 'edit access to costs');

reset role;
select t.act_as_nobody();
select t.expect_value($$select (take_all_cost_snapshots() >= 0)::text || ' ' ||
                               (select count(*) from cost_snapshots where org_id = (select id from organizations where name = 'Demo Kitchen') and taken_on = current_date)$$,
  'the hourly job leaves a venue that has today''s alone', 'true 1');

rollback;
