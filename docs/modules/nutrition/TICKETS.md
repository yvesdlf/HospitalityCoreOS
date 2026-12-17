# Tickets: Nutrition

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] NUT-001 Nutrition calculation engine
- Priority: P0 | Size: M | Status: done
- Depends on: products, recipes
- Acceptance: Matches workbook examples; cascades through sub-recipes
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NUT-001 Nutrition calculation engine: done`
- Progress (2026-12-07): the calculation now reads each line's unit. Lines are stored in KG, and 0.09 KG used to be read as 0.09 g, a thousandth of the true figure. Lines measured by volume or count are left out and reported, not guessed. Nutrition now cascades with cost through any depth of preparations (engine/cascade.ts, written by 0161's apply_cascade_with_nutrition in the same transaction). Hand-worked tests are in engine/nutrition-engine.test.ts and the cascade.test.ts nutrition case; supabase/tests/100 has 5 checks.
- Done (2026-12-07) on reference dishes, not the workbook. The owner no longer has access to the workbook, so a workbook comparison was not possible. Fixtures: engine/nutrition-reference-dishes.test.ts (sirloin, tofu and chickpea dishes consistent; the cod dish kept as a known-inconsistent case: 400 kcal stated on macros that make 467).

## [x] NUT-002 Panel display and RDA
- Priority: P0 | Size: M | Status: done (per 100 g, per portion and % of reference; each venue chooses EU/UK or US reference values in Settings, 0179, as decided 12 December)
- Depends on: products, recipes
- Acceptance: Per 100 g and per portion; configurable reference values
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NUT-002 Panel display and RDA: done`

## [x] NUT-003 Label formats
- Priority: P1 | Size: L | Status: done (EU and UAE; rounding proved per rule; saturates and sugars are typed per label until ingredients record them; UAE mandatory list and Arabic wording to be checked)
- Depends on: products, recipes
- Acceptance: UAE and EU first; rounding tests per regulation
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NUT-003 Label formats: done`

## [x] NUT-004 Claims validation
- Priority: P2 | Size: M | Status: done
- Depends on: products, recipes
- Acceptance: Low fat, high protein etc. checked and explained
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NUT-004 Claims validation: done`

## [x] NUT-005 USDA import
- Priority: P2 | Size: M | Status: done (product nutrition source columns awaiting yves's sign-off)
- Depends on: products, recipes
- Acceptance: Match and import with source flag
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NUT-005 USDA import: done`

## [x] NUT-006 Analysis dashboard
- Priority: P2 | Size: M | Status: done
- Depends on: products, recipes
- Acceptance: Contribution by ingredient and macro split
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NUT-006 Analysis dashboard: done`
