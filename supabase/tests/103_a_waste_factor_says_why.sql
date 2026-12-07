-- ---------------------------------------------------------------------------
-- PRD-003: a Ref% change carries a reason, through the same save that
-- re-costs the dishes (0164)
-- ---------------------------------------------------------------------------
-- chef@ edits recipes in Demo Kitchen; nobody@ has no grants.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into products (id, org_id, name, category, pack_unit, ref_percent, yield_percent) values
  ('c0000000-0000-4000-8000-0000000000f1', :'demo', 'T-fennel', 'Veg', 'kg', 10, 90);

set local role authenticated;

select '── a change says why ────────────────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$update products set ref_percent = 30, yield_percent = 70
   where id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'a chef cannot move the waste factor without a reason', 'say why the waste factor changed');
select t.expect_refused($$update products set ref_percent = 30, ref_percent_reason = '   '
   where id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'nor with a blank one', 'say why the waste factor changed');
select t.expect_value($$select ref_percent::text from products where id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'so the figure is unchanged', '10.00');

-- The way the screen saves it: the product row inside the cascade (0117).
select t.expect_ok($$select apply_cascade_with_nutrition('[]'::jsonb, '[]'::jsonb,
  '{"entity": "product", "id": "c0000000-0000-4000-8000-0000000000f1",
    "row": {"ref_percent": 30, "yield_percent": 70, "ref_percent_reason": "new supplier trims less"}}'::jsonb)$$,
  'with a reason, through the cascade, it saves');
select t.expect_value($$
  select concat_ws(' | ', p.ref_percent, coalesce(p.ref_percent_reason, 'cleared'),
                   c.old_value, c.new_value, c.reason, c.changed_by_email)
    from products p join ref_percent_changes c on c.product_id = p.id
   where p.id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'and the ledger has the before, the after, the reason and who',
  '30.00 | cleared | 10.00 | 30.00 | new supplier trims less | chef@test.local');

select '── a save that leaves Ref% alone is not asked ───────────────────';

select t.expect_rows($$update products set name = 'T-fennel bulb'
   where id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'renaming needs no reason', 1);
select t.expect_rows($$update products set ref_percent = 30, ref_percent_reason = 'stale'
   where id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'and a reason sent with an unchanged figure is not logged', 1);
select t.expect_value($$select count(*)::text from ref_percent_changes
   where product_id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'one change, one entry', '1');

select '── the history is kept ──────────────────────────────────────────';

select t.expect_fail($$insert into ref_percent_changes (org_id, product_id, reason)
   values ((select org_id from products where id = 'c0000000-0000-4000-8000-0000000000f1'),
           'c0000000-0000-4000-8000-0000000000f1', 'made up')$$,
  'a chef cannot write a change that never happened');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from ref_percent_changes
   where product_id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'somebody who may not edit the catalogue does not read its history', '0');
-- The ledger is written by a BEFORE trigger, so a write refused after it
-- must take its entry with it.
select t.expect_refused($$update products set ref_percent = 45, ref_percent_reason = 'not mine to change'
   where id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'nor can they move it, reason or not', 'edit access');

-- As the database owner, past every grant: only the trigger stands between
-- the history and a rewrite, so this is where it is tested.
reset role;
select t.act_as_nobody();
select t.expect_value($$select count(*)::text from ref_percent_changes
   where product_id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'still one entry', '1');
select t.expect_refused($$update ref_percent_changes set reason = 'nicer reason'
   where product_id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'not even the owner of the database rewrites a reason', 'cannot be rewritten');
select t.expect_refused($$delete from ref_percent_changes
   where product_id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'or deletes one', 'cannot be deleted');

select t.expect_rows($$update products set ref_percent = 12
   where id = 'c0000000-0000-4000-8000-0000000000f1'$$,
  'an import with nobody signed in is not asked', 1);

rollback;
