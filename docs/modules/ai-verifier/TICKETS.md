# Tickets: Offline AI verifier (checks staff work)

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] VER-001 Rule-based checks library
- Priority: P1 | Size: M | Status: done (apps/web/src/engine/verifier.ts, rules-1)
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Range, duplicate, impossible-sequence and late-entry checks with unit tests; no model needed
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-001 Rule-based checks library: done`

## [x] VER-002 Flag queue and review UI
- Priority: P1 | Size: M | Status: done, data model awaiting yves's sign-off (0203; /verifier)
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Supervisor accepts or dismisses; outcome stored
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-002 Flag queue and review UI: done`

## [x] VER-003 Owner settings
- Priority: P1 | Size: S | Status: done, data model awaiting yves's sign-off (0203 verifier_settings, field audit; /verifier)
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Per-check enable and threshold; audit of changes
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-003 Owner settings: done`
- Rule (from VER-007): checks cannot be switched on in a venue until the automatic checks notice has been sent and that country's legal review is recorded.

## [ ] VER-004 Model runtime spike
- Priority: P2 | Size: L | Status: not started
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Run a small vision model offline on iPad; latency and size report; licence recorded
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-004 Model runtime spike: done`

## [ ] VER-005 Photo checks
- Priority: P2 | Size: L | Status: not started
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Label legible, display readable; confidence shown; human decides
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-005 Photo checks: done`

## [ ] VER-006 Offline queue and sync
- Priority: P2 | Size: M | Status: not started
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Flags created offline sync later without duplicates
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-006 Offline queue and sync: done`

## [ ] VER-007 Privacy notice and staff disclosure
- Priority: P0 | Size: S | Status: in progress (notice approved by yves 2026-12-11 for any market; sent from Human Resources > Send to staff as a policy staff must acknowledge; left: the legal review, recorded per country before a venue there turns the checks on)
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Plain-language notice shown in app; legal review recorded
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-007 Privacy notice and staff disclosure: done`

## [ ] VER-008 Evaluation set and accuracy report
- Priority: P2 | Size: M | Status: not started
- Depends on: haccp, inventory, notifications-tasks, ai
- Acceptance: Labelled sample; false-positive rate published before enabling
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `VER-008 Evaluation set and accuracy report: done`
