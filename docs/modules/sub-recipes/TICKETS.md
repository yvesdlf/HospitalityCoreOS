# Tickets: Sub-recipes

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] SRF-001 Sub-recipe schema and editor
- Priority: P0 | Size: L | Status: done
- Depends on: products, cost-engine
- Acceptance: Lines, batch yield, cost per unit live as you type
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SRF-001 Sub-recipe schema and editor: done`

## [x] SRF-002 Nesting and cycle guard
- Priority: P0 | Size: M | Status: done
- Depends on: products, cost-engine
- Acceptance: Cycle rejected with clear message
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SRF-002 Nesting and cycle guard: done`
- Evidence: migration 0157 trigger sub_recipe_lines_guard_nesting refuses a line that would make a preparation part of itself at any depth, naming the loop ("T-Jus" cannot use "T-Sauce": that would make it part of itself (T-Jus → T-Sauce → T-Demi → T-Jus)); edits too. supabase/tests/96_a_preparation_cannot_contain_itself.sql; dropping the trigger turns 6 checks red.

## [x] SRF-003 Batch scaling and prep sheet
- Priority: P0 | Size: M | Status: not started
- Depends on: products, cost-engine
- Acceptance: Scale by quantity or multiplier; printable
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SRF-003 Batch scaling and prep sheet: done`

## [x] SRF-004 Where-used and impact
- Priority: P0 | Size: M | Status: not started
- Depends on: products, cost-engine
- Acceptance: Direct and transitive parents listed with cost delta
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SRF-004 Where-used and impact: done`

## [ ] SRF-005 Shelf life and expiry alerts
- Priority: P1 | Size: M | Status: not started
- Depends on: products, cost-engine
- Acceptance: 75 percent warning and expired flag
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SRF-005 Shelf life and expiry alerts: done`

## [ ] SRF-006 Index and bulk status
- Priority: P1 | Size: S | Status: not started
- Depends on: products, cost-engine
- Acceptance: Sortable, filterable, bulk status change
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SRF-006 Index and bulk status: done`

## [x] SRF-007 Workbook import
- Priority: P0 | Size: L | Status: done (preparations are saved after the ones they use, linked by the card each line resolved to)
- Depends on: products, cost-engine
- Acceptance: Template parser imports fixtures with totals within 0.01
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SRF-007 Workbook import: done`
