# Tickets: HACCP and food safety

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] HAC-001 Points and equipment
- Priority: P1 | Size: M | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Template adopt and edit; limits per country
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-001 Points and equipment: done`

## [ ] HAC-002 Task scheduler
- Priority: P1 | Size: M | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Tasks from frequency and shift times; missed tasks stay visible
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-002 Task scheduler: done`

## [ ] HAC-003 Readings and pass-fail
- Priority: P1 | Size: M | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Computed on save; failure forces corrective action
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-003 Readings and pass-fail: done`

## [ ] HAC-004 Corrective action verification
- Priority: P1 | Size: S | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Verifier differs from recorder (SOD)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-004 Corrective action verification: done`

## [ ] HAC-005 Cooling log
- Priority: P1 | Size: L | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Stage timers and prompts; breach creates failed log
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-005 Cooling log: done`

## [ ] HAC-006 Severity alerts
- Priority: P1 | Size: M | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Critical, high, medium, low routing
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-006 Severity alerts: done`

## [ ] HAC-007 Branded HACCP forms
- Priority: P1 | Size: M | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Log sheets and corrective action forms with venue logo
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-007 Branded HACCP forms: done`

## [ ] HAC-008 Compliance report
- Priority: P2 | Size: M | Status: not started
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Compliance percent by period and location
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-008 Compliance report: done`
