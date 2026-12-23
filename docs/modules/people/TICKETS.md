# Tickets: People (rostering, time, leave, payroll export)

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] PPL-001 Staff records and documents
- Priority: P2 | Size: L | Status: done
- Depends on: identity-rbac, insights-reporting
- Acceptance: Expiry alerts; restricted fields
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-001 Staff records and documents: done`

## [x] PPL-002 Roster grid
- Priority: P2 | Size: L | Status: done
- Depends on: identity-rbac, insights-reporting
- Acceptance: Drag and drop, copy week, publish, notify
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-002 Roster grid: done`

## [x] PPL-003 Roster rule checks
- Priority: P2 | Size: M | Status: done (already built; ticked after checking)
- Depends on: identity-rbac, insights-reporting
- Acceptance: Overlap, rest, weekly hours, skills, certificates
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-003 Roster rule checks: done`

## [x] PPL-004 Clock-in kiosk and mobile
- Priority: P2 | Size: L | Status: done
- Depends on: identity-rbac, insights-reporting
- Acceptance: PIN and optional photo; geofenced mobile
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-004 Clock-in kiosk and mobile: done`

## [x] PPL-005 Leave and holidays
- Priority: P2 | Size: L | Status: done
- Depends on: identity-rbac, insights-reporting
- Acceptance: Balances, approval, Bali public holidays
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-005 Leave and holidays: done`

## [x] PPL-006 Timesheet approval
- Priority: P2 | Size: M | Status: done (timesheet_approvals awaiting yves's sign-off)
- Depends on: identity-rbac, insights-reporting
- Acceptance: Approve and lock; variance view
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-006 Timesheet approval: done`

## [x] PPL-007 Payroll export
- Priority: P2 | Size: L | Status: done
- Depends on: identity-rbac, insights-reporting
- Acceptance: Ordinary, overtime, night, holiday splits; CSV
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-007 Payroll export: done`

## [x] PPL-008 Training and certificates
- Priority: P3 | Size: M | Status: done (courses with material, quizzes marked against the course's pass mark, certificate issued with the course's expiry and chased (0034, 0083, 0269); 0285 fixed a member-employee's own pass being refused; test 201)
- Depends on: identity-rbac, insights-reporting
- Acceptance: Modules, quiz, certificate with expiry
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-008 Training and certificates: done`

## [ ] PPL-009 Branded payslip and roster PDFs
- Priority: P2 | Size: M | Status: not started
- Depends on: identity-rbac, insights-reporting
- Acceptance: Venue logo and legal entity details
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PPL-009 Branded payslip and roster PDFs: done`
