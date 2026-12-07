# Tickets: Recipes

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] RCP-001 Recipe schema and CRUD
- Priority: P0 | Size: L | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Draft saves; RLS tests pass
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-001 Recipe schema and CRUD: done`

## [ ] RCP-002 Ingredient line grid
- Priority: P0 | Size: L | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Autocomplete, drag reorder, groups, optional lines
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-002 Ingredient line grid: done`

## [ ] RCP-003 Cost summary panel
- Priority: P0 | Size: M | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Matches Appendix A.3 examples; colour bands for food cost
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-003 Cost summary panel: done`

## [ ] RCP-004 Status workflow and approval
- Priority: P0 | Size: M | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Pending to Actual through approval engine; SOD enforced
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-004 Status workflow and approval: done`

## [ ] RCP-005 Scaling and reverse scaling
- Priority: P1 | Size: M | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Scale by yield, cost or target food cost percent
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-005 Scaling and reverse scaling: done`

## [ ] RCP-006 Duplicate and compare
- Priority: P1 | Size: M | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Side-by-side diff with cost and nutrition deltas
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-006 Duplicate and compare: done`

## [ ] RCP-007 What-if scenarios
- Priority: P2 | Size: M | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Price override or substitution without touching live recipe
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-007 What-if scenarios: done`

## [ ] RCP-008 Kitchen and manager PDFs
- Priority: P0 | Size: M | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Branded, with and without cost; QR to digital version
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-008 Kitchen and manager PDFs: done`

## [ ] RCP-009 Search and filters
- Priority: P1 | Size: M | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Under 200 ms offline; allergen and cost filters
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-009 Search and filters: done`

## [ ] RCP-010 Workbook import
- Priority: P0 | Size: L | Status: not started
- Depends on: products, sub-recipes, cost-engine
- Acceptance: 85-recipe fixture matches totals within 0.01 and food cost within 0.1 percent
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-010 Workbook import: done`
