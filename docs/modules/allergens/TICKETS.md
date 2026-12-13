# Tickets: Allergens

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] ALG-001 Allergen model and declarations
- Priority: P0 | Size: M | Status: done
- Depends on: products, recipes
- Acceptance: Three states per allergen; custom allergens allowed
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `ALG-001 Allergen model and declarations: done`

## [x] ALG-002 Inheritance engine
- Priority: P0 | Size: L | Status: done (inheritance and removal in 0175; a chef's own allergens kept apart and surviving a re-cost in 0178, as decided 12 December)
- Depends on: products, recipes
- Acceptance: Through sub-recipes with yield; removal rules tested
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `ALG-002 Inheritance engine: done`

## [ ] ALG-003 Offline allergen cache
- Priority: P0 | Size: M | Status: in progress (web part done: saved list with its time, connection lost after load and database unreachable at start are proved; cold start with the device offline needs PLT-007, iOS needs PLT-008)
- Depends on: products, recipes
- Acceptance: Works with no connection on iOS
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `ALG-003 Offline allergen cache: done`

## [x] ALG-004 Allergen filter and badges
- Priority: P0 | Size: M | Status: done
- Depends on: products, recipes
- Acceptance: High-contrast station mode
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `ALG-004 Allergen filter and badges: done`

## [x] ALG-005 Menu matrix PDF
- Priority: P1 | Size: M | Status: done, except branding (on hold): menu dishes by default, may-contain shown, by-allergen layout, print header, landscape, print-and-issue
- Depends on: products, recipes
- Acceptance: Dishes by allergens, branded
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `ALG-005 Menu matrix PDF: done`

## [x] ALG-006 Change alerts
- Priority: P1 | Size: S | Status: done (0186-0187: ALLERGENS_CHANGED notice to chefs, one per save; allergen_matrix_issues and allergen_matrix_state; banner on the matrix page)
- Depends on: products, recipes
- Acceptance: Head chef notified; menu matrix flagged for re-issue
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `ALG-006 Change alerts: done`
