-- ---------------------------------------------------------------------------
-- "Fields shown": a venue hides the optional list columns it does not use
-- ---------------------------------------------------------------------------
-- yves, 10 December: hide the fields a venue does not need (category,
-- allergens...), display only; allergens hideable from lists only.
--
-- One column on organizations, as 0179 did for the nutrition reference: the
-- setting belongs to the venue, owners and administrators change it under
-- the existing policy (auth_is_admin), and the field audit records who did.
--
-- It is display only and the database treats it as that: nothing reads it
-- to decide who may see what. The check names every key the app knows
-- (engine/fields-shown.ts, whose test reads this file), so a key cannot be
-- stored that hides nothing, and, the one rule with law behind it, there is
-- no key that hides allergens from a dish record, a printout or a label:
-- only from the dishes list (1169/2011 Art 9(1)(c), Art 44).
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column hidden_list_fields text[] not null default '{}'
    constraint organizations_hidden_list_fields_known
    check (hidden_list_fields <@ array[
      'products.category', 'products.brand', 'products.supplier', 'products.pack', 'products.yield',
      'preparations.category', 'preparations.batch_yield',
      'dishes.category', 'dishes.allergens', 'dishes.ingredients', 'dishes.portions'
    ]::text[]);

comment on column public.organizations.hidden_list_fields is
  'Optional list columns this venue hides. Display only; never a permission. Allergens only from the dishes list.';

insert into public.audited_fields (table_name, column_name, values_withheld)
values ('organizations', 'hidden_list_fields', false)
on conflict do nothing;
