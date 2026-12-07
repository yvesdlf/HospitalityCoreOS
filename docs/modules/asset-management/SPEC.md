---
module: asset-management
prefix: AST
phase: P3 Intelligence
status: not-started
---
# Asset management

**Source requirements:** Repo audit 2026-12-07; migration 0055
**Depends on:** documents-sop, haccp, purchasing

## Purpose
One register of everything the venue owns and must keep working: kitchen equipment, building plant, smallwares, IT and keys, with life-cycle, service, warranty, compliance and cost.

## In scope
- Register with parent-child hierarchy, location, criticality, status (exists in 0055)
- QR/barcode asset tags and printable labels
- Documents: manuals, warranties, service reports, certificates
- Calibration schedule for thermometers and scales, linked to HACCP equipment
- Warranty and service-contract expiry alerts
- Whole-life cost: purchase, repairs, energy from meters; repair-or-replace signal
- Depreciation and book value for finance export (schedule only; ledger stays in accounting)
- Spare parts linked to stock items
- Disposal and write-off with approval
- Annual asset audit by walk-round checklist

## Out of scope
- Accounting ledger
- Rental or lease contract management (later)

## Data entities
- assets (exists)
- asset_documents
- asset_calibrations
- asset_parts
- asset_disposals
- asset_audits

## Business rules
- Purchase cost and book value need view_costs.
- Disposal needs approval and cannot be the requester.
- A critical asset with a failed calibration raises an incident and a work order.
- HACCP equipment is an asset; one record, not two.

## Permissions
- view_assets
- manage_assets
- view_asset_costs
- approve_disposal

## Integrations
- Maintenance and work orders (exist)
- HACCP equipment
- Purchasing and stock
- Documents
- Accounting export

## Security notes
- Cost fields gated; documents follow asset visibility
- Disposal and write-off audited

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Depreciation method defaults per country (accounting advice)
- Data model additions: stop and report before applying

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
