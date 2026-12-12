-- ---------------------------------------------------------------------------
-- "Fields shown": a venue hides optional list columns (0183)
-- ---------------------------------------------------------------------------
-- owner@ OWNER of Demo Kitchen; chef@ CHEF with every section WRITE.
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-120', true);

select t.expect_value($$select array_length(hidden_list_fields, 1) is null from organizations where name = 'Demo Kitchen'$$,
  'a venue starts showing every column', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_rows($$update organizations set hidden_list_fields = '{dishes.portions}' where name = 'Demo Kitchen'$$,
  'a chef''s change touches no row', 0);

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_refused($$update organizations set hidden_list_fields = '{labels.allergens}' where name = 'Demo Kitchen'$$,
  'there is no key that hides allergens from a label', 'organizations_hidden_list_fields_known');
select t.expect_refused($$update organizations set hidden_list_fields = '{dishes.name}' where name = 'Demo Kitchen'$$,
  'nor one that hides what the list is of', 'organizations_hidden_list_fields_known');
select t.expect_rows($$update organizations set hidden_list_fields = '{dishes.allergens,products.brand}' where name = 'Demo Kitchen'$$,
  'the owner hides the allergens column from the dishes list, and brands', 1);
reset role;
select t.act_as_nobody();
select t.expect_value($$select coalesce(max(changed_by_email), '') from field_changes
   where table_name = 'organizations' and field_name = 'hidden_list_fields'$$,
  'and the change records who made it', 'owner@test.local');

rollback;
