# Tickets: Production and prep

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] PRO-001 Prep list generator
- Priority: P1 | Size: L | Status: done
- Depends on: recipes, sub-recipes, inventory
- Acceptance: From forecast covers and menu mix; nets off stock
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRO-001 Prep list generator: done`

## [x] PRO-002 Station tablet view
- Priority: P1 | Size: M | Status: done (works offline once open; prep_ticks awaits yves's sign-off)
- Depends on: recipes, sub-recipes, inventory
- Acceptance: Check off lines; works offline
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRO-002 Station tablet view: done`

## [x] PRO-003 Batch scheduling
- Priority: P2 | Size: M | Status: done
- Depends on: recipes, sub-recipes, inventory
- Acceptance: Shelf-life aware; conflict warning
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRO-003 Batch scheduling: done`

## [x] PRO-004 Yield variance
- Priority: P2 | Size: S | Status: done (yves 2026-12-15: editable by the executive chef, changes dated)
- Depends on: recipes, sub-recipes, inventory
- Acceptance: Actual vs expected yield
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRO-004 Yield variance: done`

## [x] PRO-005 KDS event interface
- Priority: P2 | Size: S | Status: done (contract only, as the ticket says; no UI until a POS feed)
- Depends on: recipes, sub-recipes, inventory
- Acceptance: Order events defined; no UI until POS feed
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRO-005 KDS event interface: done`
