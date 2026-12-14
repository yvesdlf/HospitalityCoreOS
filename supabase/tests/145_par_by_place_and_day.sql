-- ---------------------------------------------------------------------------
-- INV-004: par levels by place and day of the week (0214)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as flour from products where name = 'T-flour' \gset
select id as plant from locations where code = 'T-PLANT' \gset
-- 2026-12-12 is a Saturday (ISO 6); 2026-12-15 is a Tuesday (ISO 2).

insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000145900', 'T-Other 145', 't-other-145');
insert into locations (id, org_id, code, name, kind)
values ('b0000000-0000-4000-8000-000000145901', 'b0000000-0000-4000-8000-000000145900', 'T-O145', 'Their store', 'PUBLIC_AREA');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_value($$select par_level::numeric::text || ' ' || source from par_for('$$ || :'flour' || $$', null, '2026-12-15')$$,
  'with no exceptions the product''s own par applies', '500.00000 PRODUCT');

select t.expect_rows($$insert into product_par_levels (product_id, weekday, par_level, reorder_point)
                       values ('$$ || :'flour' || $$', 6, 900, 300)$$,
  'a Saturday par is set for the whole venue', 1);
select t.expect_rows($$insert into product_par_levels (product_id, location_id, par_level)
                       values ('$$ || :'flour' || $$', '$$ || :'plant' || $$', 200)$$,
  'and a smaller one for one place', 1);
select t.expect_rows($$insert into product_par_levels (product_id, location_id, weekday, par_level)
                       values ('$$ || :'flour' || $$', '$$ || :'plant' || $$', 6, 400)$$,
  'and one for that place on Saturdays', 1);

select t.expect_value($$select par_level::numeric::text || ' ' || source from par_for('$$ || :'flour' || $$', null, '2026-12-12')$$,
  'on a Saturday, venue-wide, the Saturday par applies', '900.00000 DAY');
select t.expect_value($$select par_level::numeric::text || ' ' || source from par_for('$$ || :'flour' || $$', null, '2026-12-15')$$,
  'on a Tuesday, venue-wide, the product''s own', '500.00000 PRODUCT');
select t.expect_value($$select par_level::numeric::text || ' ' || source from par_for('$$ || :'flour' || $$', '$$ || :'plant' || $$', '2026-12-15')$$,
  'at the place on a Tuesday, the place''s par', '200.00000 PLACE');
select t.expect_value($$select par_level::numeric::text || ' ' || source from par_for('$$ || :'flour' || $$', '$$ || :'plant' || $$', '2026-12-12')$$,
  'at the place on a Saturday, the most specific rule wins', '400.00000 PLACE_AND_DAY');

select t.expect_refused($$insert into product_par_levels (product_id, weekday, par_level)
                          values ('$$ || :'flour' || $$', 6, 950)$$,
  'a second Saturday rule for the venue is refused', 'product_par_levels_one_rule');
select t.expect_refused($$insert into product_par_levels (product_id, par_level)
                          values ('$$ || :'flour' || $$', 950)$$,
  'an "any place, any day" rule is refused: that is the product''s own par', 'product_par_levels_is_an_exception');
select t.expect_refused($$insert into product_par_levels (product_id, weekday, par_level, reorder_point)
                          values ('$$ || :'flour' || $$', 1, 100, 150)$$,
  'a reorder point above the par is refused', 'product_par_levels_point_below_par');
select t.expect_refused($$insert into product_par_levels (product_id, weekday, par_level)
                          values ('$$ || :'flour' || $$', 8, 100)$$,
  'there is no eighth day', 'product_par_levels_weekday_check');
select t.expect_refused($$insert into product_par_levels (product_id, location_id, par_level)
                          values ('$$ || :'flour' || $$', 'b0000000-0000-4000-8000-000000145901', 100)$$,
  'a place in another venue is refused', 'another organisation');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from product_par_levels$$,
  'somebody without inventory cannot read the rules', '0');
select t.expect_refused($$insert into product_par_levels (org_id, product_id, weekday, par_level)
                          values ('$$ || :'demo' || $$', '$$ || :'flour' || $$', 2, 100)$$,
  'or write one', 'edit access to Inventory');

rollback;
