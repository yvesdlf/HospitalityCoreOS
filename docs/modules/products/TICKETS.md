# Tickets: Products and ingredients

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] PRD-001 Product schema and CRUD
- Priority: P0 | Size: L | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: All workbook columns represented; soft delete; RLS tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-001 Product schema and CRUD: done`

## [ ] PRD-002 Unit conversion engine
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Chains (ea > bunch > g) work; missing path warns
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-002 Unit conversion engine: done`

## [ ] PRD-003 Waste factor with history
- Priority: P0 | Size: S | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Ref% change logged with reason; Ref% over 50 warns
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-003 Waste factor with history: done`

## [ ] PRD-004 Status workflow
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: NEW > Actual; discontinued triggers notices
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PRD-004 Status workflow: done`

## [ ] PRD-005 Bulk import from workbook CSV
- Priority: P0 | Size: L | Status: not started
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
