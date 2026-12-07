# Tickets: Purchasing and receiving

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] PUR-001 PO and requisition flow
- Priority: P1 | Size: L | Status: done
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Draft, approve, send; numbering; audit
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-001 PO and requisition flow: done`
- Evidence (audit 2026-12-07, ported code): 0021/0063 numbering trigger; tests/04_purchasing.sql (REQ-KIT-yymmdd-nnn, distinct refs, SOD, ledger no UPDATE/DELETE); tests/90 (no send until approved, sent once via outbox); engine/purchasing.test.ts (transitions, split to POs).

## [x] PUR-002 Approval thresholds
- Priority: P1 | Size: M | Status: done
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Amount and role rules via approval engine
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-002 Approval thresholds: done`
- Evidence (audit 2026-12-07, ported code): 0021 approval_policies; 0085 enforce_approval_rules (strictest tier by amount, role rank); tests/31_the_four_defects.sql ("requires the OWNER role"); tests/89 (tiers venue-owned); purchasing.test.ts "approval authority".

## [ ] PUR-003 Receiving
- Priority: P1 | Size: L | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Quantities, condition, temperature, photos; variance
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-003 Receiving: done`

## [x] PUR-004 Three-way match
- Priority: P2 | Size: L | Status: done
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: PO, receipt, invoice with tolerance
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-004 Three-way match: done`
- Evidence (audit 2026-12-07, ported code): engine/invoice-matching.ts used by finance-tabs.tsx; invoice-matching.test.ts (price within abs/pct tolerance, invoiced > ordered, > received, none received, duplicate, header vs lines); matching_tolerances seeded (04 test).

## [ ] PUR-005 Auto-reorder drafts
- Priority: P1 | Size: M | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Par and reorder point; MOQ and pack size respected
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-005 Auto-reorder drafts: done`

## [ ] PUR-006 RFQ and comparison grid
- Priority: P2 | Size: M | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Chosen quote converts to PO
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-006 RFQ and comparison grid: done`

## [ ] PUR-007 Tax configuration
- Priority: P1 | Size: M | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: PPN or VAT per line; inclusive and exclusive entry
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-007 Tax configuration: done`

## [ ] PUR-008 AP aging and payment proposal
- Priority: P2 | Size: M | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Aging buckets; weekly proposal
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-008 AP aging and payment proposal: done`

## [ ] PUR-009 Spend analysis
- Priority: P2 | Size: M | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: By supplier, category, product
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-009 Spend analysis: done`
