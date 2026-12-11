# Tickets: Products and ingredients

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] PRD-001 Product schema and CRUD
- Priority: P0 | Size: L | Status: in progress (soft delete enforced in 0176; the column-by-column check against the workbook's structure is still to do)
- Depends on: platform-foundation, identity-rbac
- Acceptance: All workbook columns represented; soft delete; RLS tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-001 Product schema and CRUD: done`

## [x] PRD-002 Unit conversion engine
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation, identity-rbac
- Acceptance: Chains (ea > bunch > g) work; missing path warns
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-002 Unit conversion engine: done`
- Evidence: engine/unit-conversion.ts chains single steps: physics, the product's own rows in either direction, and density. The shortest chain wins, and direct routes are tried first. A product row that restates physics is never a step. A missing path is still refused, with unresolvedMessage naming both units. 0162 mirrors the engine in SQL (normalise_unit, unit_factor), and recipe_lines_needing_conversion now lists only lines nothing connects, so the report and the screen agree (8 lines on the demo seed before and after). Unit tests cover ea > bunch > g, bunch > g > kg, bottle > ml > kg through density, the mistyped kilogram and the refusal; removing chaining turns 4 red. supabase/tests/101 has 6 checks; restoring 0090's view turns its report check red.

## [x] PRD-003 Waste factor with history
- Priority: P0 | Size: S | Status: done
- Depends on: platform-foundation, identity-rbac
- Acceptance: Ref% change logged with reason; Ref% over 50 warns
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-003 Waste factor with history: done`

## [x] PRD-004 Status workflow
- Priority: P0 | Size: M | Status: done (0172: status moves by path; nothing goes live on an unchecked product; discontinuing notifies the kitchen; history is the field audit)
- Depends on: platform-foundation, identity-rbac
- Acceptance: NEW > Actual; discontinued triggers notices
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-004 Status workflow: done`

## [x] PRD-005 Bulk import from workbook CSV
- Priority: P0 | Size: L | Status: done (products come in PENDING with allergens to check against the label; duplicates by name are kept, not overwritten. The fixture is the generic 7-product workbook; the real 1,094-row workbook reads with every product agreeing (counts only, scripts/check-cogs-workbook.ts))
- Depends on: platform-foundation, identity-rbac
- Acceptance: Preview, validation, duplicate detection; 657-row fixture imports clean
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-005 Bulk import from workbook CSV: done`

## [ ] PRD-006 Search and barcode lookup
- Priority: P1 | Size: M | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Fuzzy search under 100 ms offline; camera barcode on iOS
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-006 Search and barcode lookup: done`

## [ ] PRD-007 Export
- Priority: P2 | Size: S | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: CSV and PDF with filters
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-007 Export: done`
