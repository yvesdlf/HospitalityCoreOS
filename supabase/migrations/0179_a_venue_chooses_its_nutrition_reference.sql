-- ---------------------------------------------------------------------------
-- NUT-002: a venue chooses which reference intakes its nutrition is read
-- against
-- ---------------------------------------------------------------------------
-- yves, 12 December: yes to a per-venue setting, EU/UK by default.
--
-- The percentages on a nutrition panel are of a reference intake, and which
-- one is law, not taste: Regulation 1169/2011 Annex XIII in the EU and the
-- UK, 21 CFR 101.9 in the United States. They differ (salt per day against
-- sodium per day, 2 000 kcal either way but different fat and sugar
-- references), so a panel read against the wrong set is wrong on every line.
--
-- The sets themselves live in the app (engine/nutrition-reference.ts) with
-- their citations; this only records which one the venue is under. A check
-- rather than a table, because a code the app has no figures for would
-- leave a panel with nothing to divide by.
--
-- Changing it is a change to organizations, so the existing policy applies:
-- owners and administrators only (auth_is_admin), and the field audit
-- records who changed it.
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column nutrition_reference_code text not null default 'EU_FIC'
    constraint organizations_nutrition_reference_known
    check (nutrition_reference_code in ('EU_FIC', 'US_FDA'));

comment on column public.organizations.nutrition_reference_code is
  'Reference intakes nutrition percentages are of: EU_FIC (1169/2011 Annex XIII) or US_FDA (21 CFR 101.9).';

insert into public.audited_fields (table_name, column_name, values_withheld)
values ('organizations', 'nutrition_reference_code', false)
on conflict do nothing;
