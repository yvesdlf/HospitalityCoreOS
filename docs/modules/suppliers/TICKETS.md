# Tickets: Suppliers

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] SUP-001 Supplier profiles
- Priority: P1 | Size: M | Status: not started
- Depends on: products
- Acceptance: Contacts, terms, documents, status
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SUP-001 Supplier profiles: done`

## [ ] SUP-002 Supplier-product links and prices
- Priority: P1 | Size: L | Status: not started
- Depends on: products
- Acceptance: Primary flag; history; threshold alerts
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SUP-002 Supplier-product links and prices: done`

## [ ] SUP-003 Catalog import
- Priority: P1 | Size: L | Status: not started
- Depends on: products
- Acceptance: Excel and CSV with match and preview
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SUP-003 Catalog import: done`

## [ ] SUP-004 Price comparison view
- Priority: P1 | Size: S | Status: not started
- Depends on: products
- Acceptance: All suppliers per product
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SUP-004 Price comparison view: done`

## [ ] SUP-005 Scorecard
- Priority: P2 | Size: M | Status: not started
- Depends on: products
- Acceptance: On-time, fill rate, variance, rejection
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `SUP-005 Scorecard: done`
