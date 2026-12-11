-- ---------------------------------------------------------------------------
-- CST-004 benchmark: one save that re-costs 1,000 dishes of 10 lines each
-- ---------------------------------------------------------------------------
-- The ticket's bound is 10 seconds. Run against a local database that has
-- the demo seed (Demo Kitchen) and nothing else:
--
--   psql "$DB" -f supabase/bench/cascade_1000_dishes.sql   (from the repo root)
--
-- It writes 1,000 throwaway dishes, saves them all through apply_cascade as
-- the test owner, prints the time and the ten functions that took it, and
-- rolls everything back. Not part of tests/run.sh: a timing on a shared
-- machine is a measurement, not a pass or a fail.
-- ---------------------------------------------------------------------------
set track_functions = 'all';
begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as p from products where org_id = :'demo' and status='ACTIVE' limit 1 \gset
insert into recipes (id, org_id, name, status, menu_price)
select ('bb000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, :'demo', 'Bench ' || g, 'NEW', 100 from generate_series(1,1000) g;
insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit)
select :'demo', ('bb000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, n, :'p', 1, 'kg' from generate_series(1,1000) g, generate_series(1,10) n;
set constraints all immediate;
\i supabase/tests/_harness.sql
\i supabase/tests/_fixtures.sql
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
-- Each dish carries the allergens its product brings, as the screen sends
-- them after re-costing: the save confirms the list rather than changing it.
select jsonb_agg(to_jsonb(r) || jsonb_build_object('allergens', (select to_jsonb(allergens) from products where id = :'p'), 'total_cost', 3, 'lines', (select jsonb_agg(jsonb_build_object('line_number', n, 'product_id', :'p', 'nett_qty', 1, 'nett_unit','kg','ref_percent',0,'gross_qty',1,'gross_unit','kg','cost_per_unit',1,'line_cost',1)) from generate_series(1,10) n)))
  as items from recipes r where name like 'Bench %' \gset

\timing on
select apply_cascade('[]'::jsonb, :'items'::jsonb);
set constraints all immediate;
\timing off
reset role;
select funcname, calls, round(self_time::numeric,0) self_ms, round(total_time::numeric,0) total_ms from pg_stat_xact_user_functions order by self_time desc limit 10;
rollback;
