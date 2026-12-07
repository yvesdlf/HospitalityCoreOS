---
module: purchasing
prefix: PUR
phase: P2 Operations
status: not-started
---
# Purchasing and receiving

**Source requirements:** SRS 4.9; Gap Brief Part 1 4
**Depends on:** suppliers, inventory, identity-rbac

## Purpose
Requisition to PO to receiving to invoice match, with approvals, auto-reorder suggestions and spend analysis.

## In scope
- Requisitions and POs with human-readable numbers
- Approval thresholds through the approval engine
- Receiving with temperature and photos
- Three-way match
- Auto-reorder drafts
- RFQ and comparison
- Tax per line
- Accounts payable aging and period lock

## Out of scope
- Moving money (never)
- General ledger

## Data entities
- requisitions
- purchase_orders
- po_lines
- goods_receipts
- invoices
- rfqs

## Business rules
- Drafts are never auto-submitted.
- Document numbers per organisation sequence.
- Closed periods block posting.
- Receiving posts stock movements.

## Permissions
- create_po
- approve_orders
- receive_goods
- view_supplier_prices

## Integrations
- Email PO delivery
- Accounting export
- WhatsApp (later)

## Security notes
- Segregation of duties on approval
- Append-only receipts and invoices

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
