# Tickets: Purchasing and receiving

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] PUR-001 PO and requisition flow
- Priority: P1 | Size: L | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Draft, approve, send; numbering; audit
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-001 PO and requisition flow: done`

## [ ] PUR-002 Approval thresholds
- Priority: P1 | Size: M | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Amount and role rules via approval engine
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-002 Approval thresholds: done`

## [ ] PUR-003 Receiving
- Priority: P1 | Size: L | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: Quantities, condition, temperature, photos; variance
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-003 Receiving: done`

## [ ] PUR-004 Three-way match
- Priority: P2 | Size: L | Status: not started
- Depends on: suppliers, inventory, identity-rbac
- Acceptance: PO, receipt, invoice with tolerance
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PUR-004 Three-way match: done`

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
