# Tickets: Recipes

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] RCP-001 Recipe schema and CRUD
- Priority: P0 | Size: L | Status: done
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Draft saves; RLS tests pass
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-001 Recipe schema and CRUD: done`

## [x] RCP-002 Ingredient line grid
- Priority: P0 | Size: L | Status: done
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Autocomplete, drag reorder, groups (optional lines dropped by yves 2026-12-11: every line is costed)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-002 Ingredient line grid: done`

## [x] RCP-003 Cost summary panel
- Priority: P0 | Size: M | Status: done
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Matches Appendix A.3 examples; colour bands for food cost
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-003 Cost summary panel: done`

## [x] RCP-004 Status workflow and approval
- Priority: P0 | Size: M | Status: done
- Depends on: products, sub-recipes, cost-engine
- Acceptance: Pending to Actual through approval engine; SOD enforced
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-004 Status workflow and approval: done`
- Owner's direction (yves, 2026-12-07): recipe approval comes from the executive chef. Its purpose is to formally record edits and changes. It is not the purchasing approval engine, so "approval engine" here means a chef sign-off with an audit trail.
- Evidence: 0160 enforces the workflow in the database.
  - It refuses a move the workflow does not have: no draft straight onto the menu, no dish created live by a signed-in user, and no unreviewed draft restored from the archive.
  - Going live needs a price, an ingredient, a name and a method.
  - Only the kitchen department's named approver (the executive chef, in department_approvers) or their deputy approves, whatever their role. A venue with nobody named falls back to approval_policies RECIPE, or ADMIN.
  - Approval by whoever sent the dish or opened the revision is refused.
  - The database writes every change to recipe_status_events, with who made it and the note.
  - The screen calls set_recipe_status, waits for it, and offers approval only to the named chefs.
  - supabase/tests/99_a_recipe_goes_live_by_approval.sql has 27 checks. Dropping the workflow trigger turns 12 of them red. Unit tests are in engine/status-workflow.test.ts.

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
- Priority: P0 | Size: M | Status: in progress (kitchen and manager copies and the QR done; "branded" waits on the branding decision)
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

## [x] RCP-010 Workbook import
- Priority: P0 | Size: L | Status: done (each dish's cost here is shown beside the workbook's own before anything is saved; costs after saving match the reader to the cent)
- Depends on: products, sub-recipes, cost-engine
- Acceptance: 85-recipe fixture matches totals within 0.01 and food cost within 0.1 percent
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `RCP-010 Workbook import: done`
