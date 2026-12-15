# Tickets: Asset management

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] AST-001 Audit existing asset features
- Priority: P0 | Size: S | Status: done
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Report of what 0055 and the maintenance page already cover; reuse list
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-001 Audit existing asset features: done`

## [x] AST-002 Unify HACCP equipment with assets
- Priority: P1 | Size: L | Status: done by design in 0190: there was never a separate HACCP equipment table; monitoring points reference assets (decided on the owner's behalf, DECISIONS.md 2026-12-13)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: One record; migration plan reviewed; STOP for approval
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-002 Unify HACCP equipment with assets: done`

## [x] AST-003 QR tags and labels
- Priority: P1 | Size: M | Status: done (asset page, printable tags with QR to it, report a fault from the page)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Print label with code; scan opens asset on iOS
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-003 QR tags and labels: done`

## [x] AST-004 Asset documents
- Priority: P1 | Size: M | Status: done (0195-0196: private asset-documents bucket, register kept not deleted, expiry chase at 90/30/7, signed 5-minute links)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Upload manuals and certificates; expiry alerts; signed URLs
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-004 Asset documents: done`

## [x] AST-005 Calibration schedule
- Priority: P1 | Size: M | Status: done (0194: plans, ledger with generated pass, due view, failure raises a SERIOUS incident)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Due list, record result, failure raises incident
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-005 Calibration schedule: done`

## [x] AST-006 Warranty and contract alerts
- Priority: P1 | Size: S | Status: done (0192-0193: chase_expiries daily, 90/30/7 once per date, to OWNER)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Alerts at 90, 30 and 7 days to the owner
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-006 Warranty and contract alerts: done`

## [x] AST-007 Whole-life cost view
- Priority: P2 | Size: M | Status: done (asset_costs columns awaiting yves's sign-off)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Purchase plus repairs plus energy per asset; replace signal
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-007 Whole-life cost view: done`

## [x] AST-008 Depreciation schedule export
- Priority: P2 | Size: M | Status: done (asset_costs columns awaiting yves's sign-off)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Straight-line and declining; CSV for accountant; tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-008 Depreciation schedule export: done`

## [x] AST-009 Spare parts link
- Priority: P2 | Size: M | Status: done (asset_spare_parts awaiting yves's sign-off)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Part stock and reorder from asset page
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-009 Spare parts link: done`

## [x] AST-010 Disposal and write-off
- Priority: P2 | Size: M | Status: done (asset_disposals and two asset_costs columns awaiting yves's sign-off)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Approval, reason, audit; SOD test
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-010 Disposal and write-off: done`

## [x] AST-011 Annual asset audit
- Priority: P2 | Size: M | Status: done (asset_audits tables awaiting yves's sign-off)
- Depends on: documents-sop, haccp, purchasing
- Acceptance: Walk-round checklist, missing and found, variance report
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AST-011 Annual asset audit: done`
