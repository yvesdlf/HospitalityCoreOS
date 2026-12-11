-- ---------------------------------------------------------------------------
-- IAM-005: what each kind of person can read and change, across recipes,
-- costs, supplier prices, orders and payroll, as one matrix per persona
-- ---------------------------------------------------------------------------
-- The access rules are tested piecemeal elsewhere (01, 11, 13, 25). This file
-- answers the question the spec asks in one place: for a cook, a chef, a
-- buyer, a finance manager, a viewer and an owner, what does the database
-- let them do? Each persona's row is written as a matrix, so a change to any
-- rule shows up as a changed cell, not a page of passes.
--
--   R   reads rows        W   reads and changes a row        -   neither
--
-- Personas are role plus grid, the way a venue sets people up:
--   owner@       OWNER
--   chef@        CHEF   recipes W, costs W, suppliers R, purchasing W, pay none
--   cook@        CHEF   recipes R, nothing else
--   buyer@       CHEF   recipes R, costs R, suppliers W, purchasing W
--   finance@     ADMIN  recipes R, costs R, suppliers R, purchasing R, pay W
--   viewer@      VIEWER READ everywhere but costs; a viewer cannot be granted more (0163)
--
-- Costs (0165/0166) are granted by the person someone reports to, never by a
-- role, so a cook who reads recipes reads no costs until somebody grants it.
-- ---------------------------------------------------------------------------

begin;
-- Pay rows are readable only inside a pay read (0169); this file is about
-- who may read them, so it opens the gate as read_pay_rates would. Whether
-- the gate holds is 107's question.
select set_config('hcos.pay_read', 'on', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset

-- Four more people, joined to Demo Kitchen the way the fixtures join theirs.
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
select u, e, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()
  from (values ('a0000000-0000-0000-0000-0000000000d1'::uuid, 'cook@test.local'),
               ('a0000000-0000-0000-0000-0000000000d2'::uuid, 'buyer@test.local'),
               ('a0000000-0000-0000-0000-0000000000d3'::uuid, 'finance@test.local'),
               ('a0000000-0000-0000-0000-0000000000d4'::uuid, 'viewer@test.local')) x(u, e);
delete from organization_members where user_id::text like 'a0000000-0000-0000-0000-0000000000d%';
insert into organization_members (organization_id, user_id, role) values
  (:'demo', 'a0000000-0000-0000-0000-0000000000d1', 'CHEF'),
  (:'demo', 'a0000000-0000-0000-0000-0000000000d2', 'CHEF'),
  (:'demo', 'a0000000-0000-0000-0000-0000000000d3', 'ADMIN'),
  (:'demo', 'a0000000-0000-0000-0000-0000000000d4', 'VIEWER');

-- Each persona's grid, stated in full rather than inherited from the role's
-- defaults, so the matrix below reads against what is written here.
delete from member_access where org_id = :'demo' and user_id in (
  'a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-0000000000d1',
  'a0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-0000000000d3',
  'a0000000-0000-0000-0000-0000000000d4');
insert into member_access (org_id, user_id, section_code, level)
select :'demo', u::uuid, s, l::access_level from (values
  ('a0000000-0000-0000-0000-000000000002', 'RECIPES', 'WRITE'), ('a0000000-0000-0000-0000-000000000002', 'SUPPLIERS', 'READ'),
  ('a0000000-0000-0000-0000-000000000002', 'PURCHASING', 'WRITE'), ('a0000000-0000-0000-0000-000000000002', 'COSTS', 'WRITE'),
  ('a0000000-0000-0000-0000-0000000000d1', 'RECIPES', 'READ'),
  ('a0000000-0000-0000-0000-0000000000d2', 'RECIPES', 'READ'), ('a0000000-0000-0000-0000-0000000000d2', 'SUPPLIERS', 'WRITE'),
  ('a0000000-0000-0000-0000-0000000000d2', 'PURCHASING', 'WRITE'), ('a0000000-0000-0000-0000-0000000000d2', 'COSTS', 'READ'),
  ('a0000000-0000-0000-0000-0000000000d3', 'RECIPES', 'READ'), ('a0000000-0000-0000-0000-0000000000d3', 'SUPPLIERS', 'READ'),
  ('a0000000-0000-0000-0000-0000000000d3', 'PURCHASING', 'READ'), ('a0000000-0000-0000-0000-0000000000d3', 'PAY', 'WRITE'),
  ('a0000000-0000-0000-0000-0000000000d3', 'COSTS', 'READ'),
  ('a0000000-0000-0000-0000-0000000000d4', 'RECIPES', 'READ'), ('a0000000-0000-0000-0000-0000000000d4', 'SUPPLIERS', 'READ'),
  ('a0000000-0000-0000-0000-0000000000d4', 'PURCHASING', 'READ'), ('a0000000-0000-0000-0000-0000000000d4', 'PAY', 'READ')
) g(u, s, l);

-- One supplier price to read and change; the demo seed carries none.
insert into supplier_prices (org_id, product_supplier_id, pack_price)
select :'demo', (select id from product_suppliers where org_id = :'demo' order by id limit 1), 100;

/*
 * One cell of the matrix. A write counts only if it changed a row: an update
 * that RLS filters to nothing raises nothing, and reading that as "allowed"
 * is the first false pass _harness.sql warns about. The write is undone at
 * once, so every persona meets the same rows.
 */
create function pg_temp.cell(p_read text, p_write text) returns text language plpgsql as $$
declare n bigint; w int := 0;
begin
  execute p_read into n;
  begin
    execute p_write;
    get diagnostics w = row_count;
    raise exception 'undo' using errcode = 'P0001', detail = w::text;
  exception when others then
    if sqlerrm = 'undo' then w := w; else w := 0; end if;
  end;
  return case when w > 0 then 'W' when n > 0 then 'R' else '-' end;
end $$;

create function pg_temp.matrix() returns text language sql as $$
  select concat_ws(' ',
    'recipes:' || pg_temp.cell(
      $q$select count(*) from recipes$q$,
      $q$update recipes set category = category where id = (select id from recipes order by id limit 1)$q$),
    'costs:' || pg_temp.cell(
      -- What a product costs, which since 0166 is not on the product (IAM-003).
      $q$select count(*) from product_costs$q$,
      $q$update product_costs set gross_price_per_unit = gross_price_per_unit where product_id = (select product_id from product_costs order by product_id limit 1)$q$),
    'prices:' || pg_temp.cell(
      $q$select count(*) from supplier_prices$q$,
      -- A price is a ledger (0094): a change is a new row, not an edit.
      $q$insert into supplier_prices (org_id, product_supplier_id, pack_price)
         select org_id, product_supplier_id, pack_price + 1 from supplier_prices limit 1$q$),
    'orders:' || pg_temp.cell(
      $q$select count(*) from purchase_orders$q$,
      $q$update purchase_orders set notes = notes where id = (select id from purchase_orders order by id limit 1)$q$),
    'payroll:' || pg_temp.cell(
      $q$select count(*) from pay_rates$q$,
      -- A rate in force cannot be edited (0064): a change is a new rate from a
      -- future date.
      $q$insert into pay_rates (org_id, employee_id, basis, amount, effective_from)
         select org_id, employee_id, basis, amount + 1, current_date + 400
           from pay_rates order by id limit 1$q$))
$$;

grant execute on function pg_temp.cell(text, text), pg_temp.matrix() to authenticated;
set local role authenticated;

select '── who may do what ──────────────────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select pg_temp.matrix()$$, 'owner',
  'recipes:W costs:W prices:W orders:W payroll:W');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select pg_temp.matrix()$$, 'chef',
  'recipes:W costs:W prices:R orders:W payroll:-');

select t.act_as('a0000000-0000-0000-0000-0000000000d1', 'cook@test.local');
select t.expect_value($$select pg_temp.matrix()$$, 'cook',
  'recipes:R costs:- prices:- orders:- payroll:-');

select t.act_as('a0000000-0000-0000-0000-0000000000d2', 'buyer@test.local');
select t.expect_value($$select pg_temp.matrix()$$, 'buyer',
  'recipes:R costs:R prices:W orders:W payroll:-');

select t.act_as('a0000000-0000-0000-0000-0000000000d3', 'finance@test.local');
select t.expect_value($$select pg_temp.matrix()$$, 'finance',
  'recipes:R costs:R prices:R orders:R payroll:W');

select t.act_as('a0000000-0000-0000-0000-0000000000d4', 'viewer@test.local');
select t.expect_value($$select pg_temp.matrix()$$, 'viewer',
  'recipes:R costs:- prices:- orders:R payroll:R');

select '── a viewer stays a viewer (0163) ───────────────────────────────';

-- Before 0163 an owner could tick WRITE on Pay for a viewer, and the viewer
-- could then set wages: Pay's policies ask only the grid. Found by this file.
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select public.set_section_access('a0000000-0000-0000-0000-0000000000d4', 'PAY', 'WRITE', null::uuid, 'T-help with wages')$$,
  'an owner cannot give a viewer edit rights', 'viewer is read-only');
select t.expect_ok($$select change_member_role('a0000000-0000-0000-0000-0000000000d2', 'VIEWER', 'T-moved to the office')$$,
  'the buyer is made a viewer');
select t.expect_value($$
  select string_agg(section_code || ' ' || level, ', ' order by section_code) from member_access
   where user_id = 'a0000000-0000-0000-0000-0000000000d2' and section_code in ('PURCHASING', 'SUPPLIERS')$$,
  'and keeps READ where they had WRITE', 'PURCHASING READ, SUPPLIERS READ');
select t.act_as('a0000000-0000-0000-0000-0000000000d2', 'buyer@test.local');
select t.expect_value($$select pg_temp.matrix()$$, 'so the former buyer now only reads',
  'recipes:R costs:R prices:R orders:R payroll:-');

rollback;
