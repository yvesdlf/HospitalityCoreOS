-- ---------------------------------------------------------------------------
-- IAM-002: what a role gets on joining is a row, and Suppliers is not the
-- price list (0168)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

select '── defaults: the matrix is complete ─────────────────────────────';

/*
 * Every section has a default for every non-owner role. A section added
 * without one is granted nothing by role, which is safe but is usually a
 * forgotten row, so it is named here rather than discovered by a venue.
 */
select t.expect_value($$
  select coalesce(string_agg(r.role || '/' || s.code, ', ' order by 1), '')
    from (values ('ADMIN'::org_role), ('CHEF'), ('VIEWER')) r(role)
    cross join app_sections s
   where not exists (select 1 from role_section_defaults d
                      where d.role = r.role and d.section_code = s.code)$$,
  'every role has a stated default for every section', '');

select t.expect_value($$
  select level::text from role_section_defaults where role = 'CHEF' and section_code = 'SUPPLIERS'$$,
  'a chef joins reading the supplier list, not editing it', 'READ');

select '── defaults: a new member gets what the rows say ────────────────';

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001b1', 'commis@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()),
       ('a0000000-0000-0000-0000-0000000001b2', 'commis2@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001b1', 'CHEF');

select t.expect_value($$
  select string_agg(section_code || ' ' || level, ', ' order by section_code) from member_access
   where user_id = 'a0000000-0000-0000-0000-0000000001b1'
     and section_code in ('ADMIN', 'COSTS', 'PARAMETERS', 'PAY', 'RECIPES', 'SUPPLIERS')$$,
  'a new chef: recipes to write, suppliers and parameters to read, no costs, pay or administration',
  'PARAMETERS READ, RECIPES WRITE, SUPPLIERS READ');

-- One fixture price of each kind, so "sees none" cannot pass on an empty
-- table: the first draft of this check passed against the old policy because
-- the test venue had no supplier_prices row at all.
insert into supplier_prices (org_id, product_supplier_id, pack_price)
select ps.org_id, ps.id, 100000 from product_suppliers ps where ps.org_id = :'demo' limit 1;
insert into product_supplier_costs (product_supplier_id, pack_price)
select ps.id, 100000 from product_suppliers ps where ps.org_id = :'demo'
   and not exists (select 1 from product_supplier_costs c where c.product_supplier_id = ps.id)
 limit 1;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-0000000001b1', 'commis@test.local');
select t.expect_value($$select (count(*) > 0)::text from suppliers$$,
  'the new chef reads the suppliers', 'true');
select t.expect_value($$select count(*)::text from product_supplier_costs$$,
  'and not one of their current prices', '0');
select t.expect_value($$select count(*)::text from supplier_prices$$,
  'nor any price in the history', '0');
select t.expect_value($$
  select count(*)::text from product_supplier_options where pack_price is not null$$,
  'not even through the options view', '0');

reset role;
select t.act_as_nobody();
select set_config('hcos.change_reason', 'T-buyer', true);
update member_access set level = 'WRITE'
 where user_id = 'a0000000-0000-0000-0000-0000000001b1' and section_code = 'SUPPLIERS';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-0000000001b1', 'commis@test.local');
select t.expect_value($$select (count(*) > 0)::text from product_supplier_costs$$,
  'whoever may edit suppliers, the buyer, reads the prices they set', 'true');

select '── defaults: changing a default is a row, not a function ────────';

reset role;
select t.act_as_nobody();
update role_section_defaults set level = 'NONE' where role = 'CHEF' and section_code = 'SUPPLIERS';
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001b2', 'CHEF');
select t.expect_value($$
  select count(*)::text from member_access
   where user_id = 'a0000000-0000-0000-0000-0000000001b2' and section_code = 'SUPPLIERS'$$,
  'the next chef to join gets the new default', '0');

rollback;
