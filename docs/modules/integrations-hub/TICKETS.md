# Tickets: Integrations hub

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] INT-001 Adapter interface and run log
- Priority: P1 | Size: L | Status: done (data model and permissions awaiting yves's sign-off)
- Depends on: platform-foundation, insights-reporting
- Acceptance: Idempotency keys, retries, dead-letter; contract tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-001 Adapter interface and run log: done`

## [x] INT-002 Webhook emitter
- Priority: P1 | Size: M | Status: done
- Depends on: platform-foundation, insights-reporting
- Acceptance: Signed events for PO approved, GRN posted, stock below reorder
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-002 Webhook emitter: done`

## [x] INT-003 Simphony adapter
- Priority: P2 | Size: L | Status: done (stand-in server only; not yet run against a live Simphony; no daily schedule yet; data model awaiting yves's sign-off)
- Depends on: platform-foundation, insights-reporting
- Acceptance: Daily item sales into sales_lines; mock-server tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-003 Simphony adapter: done`

## [x] INT-004 Accounting CSV journal
- Priority: P2 | Size: M | Status: done
- Depends on: platform-foundation, insights-reporting
- Acceptance: Per posted document; mapping config
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-004 Accounting CSV journal: done`
- Evidence (audit 2026-12-07, ported code): 0145: ledger_accounts, account_mappings (config), invoice_posting_lines, accounting_exports/items, accounting_export_journal; UI purchasing/accounting-tab.tsx:256 CSV download; tests 84_every_line_knows_its_account.sql (unmapped refused, journal balances 1160000=1160000, same invoice not exported twice, retry after FAILED).
- Scope note: Scope note: covers approved supplier invoices only; takings, payroll and GRN are not journaled.

## [ ] INT-005 Xero and QuickBooks adapters
- Priority: P3 | Size: L | Status: not started
- Depends on: platform-foundation, insights-reporting
- Acceptance: OAuth, push journals, reconcile status
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-005 Xero and QuickBooks adapters: done`

## [ ] INT-006 WhatsApp supplier orders
- Priority: P3 | Size: L | Status: not started
- Depends on: platform-foundation, insights-reporting
- Acceptance: PO to supplier by template message; consent rules
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-006 WhatsApp supplier orders: done`

## [ ] INT-007 SevenRooms adapter
- Priority: P3 | Size: L | Status: not started
- Depends on: platform-foundation, insights-reporting
- Acceptance: Covers and bookings into forecast
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-007 SevenRooms adapter: done`

## [x] INT-008 Weather and events adapters
- Priority: P2 | Size: M | Status: done
- Depends on: platform-foundation, insights-reporting
- Acceptance: Provider behind interface; failure tolerant
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-008 Weather and events adapters: done`

## [x] INT-009 MCP server
- Priority: P3 | Size: L | Status: done (0297, supabase/functions/mcp, test 211)
- Depends on: platform-foundation, insights-reporting
- Acceptance: Same RBAC; audited; confirmation for postings
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INT-009 MCP server: done`
