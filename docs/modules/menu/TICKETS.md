# Tickets: Menu and engineering

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] MNU-001 Menu builder
- Priority: P1 | Size: L | Status: done (data model awaiting yves's sign-off)
- Depends on: recipes, insights-reporting
- Acceptance: Sections, items, dates, location overrides
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `MNU-001 Menu builder: done`

## [x] MNU-002 Menu engineering matrix
- Priority: P1 | Size: L | Status: not started
- Depends on: recipes, insights-reporting
- Acceptance: Four quadrants with drill-down; recompute on cost change
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `MNU-002 Menu engineering matrix: done`

## [ ] MNU-003 Pricing what-if
- Priority: P2 | Size: M | Status: not started
- Depends on: recipes, insights-reporting
- Acceptance: Batch price change simulation
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `MNU-003 Pricing what-if: done`

## [x] MNU-004 Menu costing summary
- Priority: P1 | Size: M | Status: not started
- Depends on: recipes, insights-reporting
- Acceptance: Weighted food cost by sales mix
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `MNU-004 Menu costing summary: done`

## [ ] MNU-005 Menu versions and clone
- Priority: P2 | Size: M | Status: not started
- Depends on: recipes, insights-reporting
- Acceptance: Restore and clone seasonal menus
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `MNU-005 Menu versions and clone: done`
