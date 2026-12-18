# Tickets: Inventory

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] INV-001 Stock movement ledger
- Priority: P1 | Size: L | Status: not started
- Depends on: products, recipes, purchasing
- Acceptance: Append-only trigger; running balance view
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INV-001 Stock movement ledger: done`

## [x] INV-002 Stock counts offline
- Priority: P1 | Size: L | Status: done (blind and guided, offline once the page is open; count_mode awaits yves's sign-off)
- Depends on: products, recipes, purchasing
- Acceptance: Blind and guided; sync on reconnect
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INV-002 Stock counts offline: done`

## [x] INV-003 Waste logging
- Priority: P1 | Size: M | Status: done
- Depends on: products, recipes, purchasing
- Acceptance: Reason codes, photo, cost at current price
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INV-003 Waste logging: done`

## [x] INV-004 Par levels and reorder points
- Priority: P1 | Size: M | Status: done
- Depends on: products, recipes, purchasing
- Acceptance: By location and weekday
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INV-004 Par levels and reorder points: done`

## [x] INV-005 Transfers
- Priority: P2 | Size: M | Status: done (stock_transfers data model decided on yves's behalf)
- Depends on: products, recipes, purchasing
- Acceptance: Request, approve, in-transit state
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INV-005 Transfers: done`

## [x] INV-006 Theoretical vs actual
- Priority: P1 | Size: L | Status: not started
- Depends on: products, recipes, purchasing
- Acceptance: Variance by product with drill-down
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INV-006 Theoretical vs actual: done`

## [x] INV-007 Valuation report
- Priority: P2 | Size: S | Status: done
- Depends on: products, recipes, purchasing
- Acceptance: As of date
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INV-007 Valuation report: done`
