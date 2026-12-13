-- ---------------------------------------------------------------------------
-- HAC-001: monitoring points, adopted from the country's limits and then the
-- venue's own (0190)
-- ---------------------------------------------------------------------------
--   chef@    CHEF, every section WRITE (fixtures)
--   nobody@  CHEF, every section NONE
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-125', true);

select '── the limits differ by country, and say where they come from ────';

select t.expect_value($$select string_agg(country_code || ':' || coalesce(max_c::text, '') || coalesce(min_c::text, ''), ' ' order by country_code)
                          from haccp_limit_templates where kind = 'CHILLER'$$,
  'a chiller is 5 °C in the EU and US defaults, 8 °C in Great Britain (the legal limit)', 'EU:5.0 GB:8.0 US:5.0');
select t.expect_value($$select string_agg(country_code || ':' || min_c::text, ' ' order by country_code)
                          from haccp_limit_templates where kind = 'HOT_HOLDING'$$,
  'hot holding is 63 °C in Europe, 57 °C (135 °F) in the US', 'EU:63.0 GB:63.0 US:57.0');
select t.expect_value($$select count(*)::text from haccp_limit_templates where coalesce(btrim(source), '') = ''$$,
  'every limit names its source', '0');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── adopting gives one point per kind, from the venue''s country ───';

select t.expect_guarded('haccp_points','HYGIENE');
select t.expect_value($$select adopt_haccp_limit_template((select id from organizations where name = 'Demo Kitchen'), 'GB')::text$$,
  'adopting the British template adds a point for each kind', '5');
select t.expect_value($$select max_c::text || ' ' || template_country from haccp_points where kind = 'CHILLER'
                          and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'the chiller takes the British limit and says where it came from', '8.0 GB');
select t.expect_value($$select adopt_haccp_limit_template((select id from organizations where name = 'Demo Kitchen'), 'GB')::text$$,
  'adopting again adds nothing', '0');

select '── then the limits are the venue''s, and changes are recorded ─────';

select t.expect_rows($$update haccp_points set max_c = 5 where kind = 'CHILLER'
                         and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'the venue tightens its chiller to 5 °C', 1);
select t.expect_value($$select old_value || '>' || new_value || ' ' || changed_by_email from field_changes
                          where table_name = 'haccp_points' and field_name = 'max_c'$$,
  'who tightened it, and from what', '8.0>5.0 chef@test.local');
select t.expect_value($$select adopt_haccp_limit_template((select id from organizations where name = 'Demo Kitchen'), 'US')::text ||
                               (select ' ' || max_c::text from haccp_points where kind = 'CHILLER'
                                  and org_id = (select id from organizations where name = 'Demo Kitchen'))$$,
  'adopting another country later overwrites nothing the venue set', '0 5.0');
select t.expect_refused($$update haccp_points set min_c = 10, max_c = 2 where kind = 'CHILLER'$$,
  'a lower limit above the upper one is refused', 'haccp_points_limits_in_order');
select t.expect_refused($$insert into haccp_points (org_id, name, kind) values
  ((select id from organizations where name = 'Demo Kitchen'), 'T-no limit', 'FREEZER')$$,
  'a point with no limit at all is not a control', 'haccp_points_has_a_limit');

select '── a point names the equipment it monitors, in the same venue ────';

select t.expect_rows($$update haccp_points set asset_id = (select id from assets where org_id = (select id from organizations where name = 'Demo Kitchen') limit 1)
                         where kind = 'FREEZER' and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'the freezer point names a register entry', 1);
reset role;
insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000125900', 'T-Other 125', 't-other-125');
insert into assets (id, org_id, code, name) values
  ('b0000000-0000-4000-8000-000000125901', 'b0000000-0000-4000-8000-000000125900', 'T-125', 'T-their fridge');
select t.expect_refused($$update haccp_points set asset_id = 'b0000000-0000-4000-8000-000000125901'
                            where kind = 'FREEZER' and org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'not one from another venue', 'another venue');
set local role authenticated;

select '── who may adopt and read ────────────────────────────────────────';

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_refused($$select adopt_haccp_limit_template((select id from organizations where name = 'Demo Kitchen'), 'EU')$$,
  'somebody with no hygiene access cannot adopt', 'hygiene');
select t.expect_value($$select count(*)::text from haccp_points$$,
  'nor read the points', '0');
select t.expect_refused($$insert into haccp_points (org_id, name, kind, max_c) values
  ((select id from organizations where name = 'Demo Kitchen'), 'T-sneaked', 'CHILLER', 20)$$,
  'nor add one with a limit of their choosing', 'HYGIENE');
select t.expect_value($$select count(*)::text from haccp_limit_templates$$,
  'the country templates are reference, readable by anybody signed in', '15');

rollback;
