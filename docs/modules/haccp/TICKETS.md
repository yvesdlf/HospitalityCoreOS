# Tickets: HACCP and food safety

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] HAC-001 Points and equipment
- Priority: P1 | Size: M | Status: done (0190: haccp_limit_templates EU/GB/US with sources, haccp_points, adopt_haccp_limit_template; equipment is the maintenance asset register)
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Template adopt and edit; limits per country
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-001 Points and equipment: done`

## [x] HAC-002 Task scheduler
- Priority: P1 | Size: M | Status: done (0191: haccp_shifts, haccp_tasks ledger, generate_haccp_tasks hourly, haccp_task_status; Today's checks panel)
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Tasks from frequency and shift times; missed tasks stay visible
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-002 Task scheduler: done`

## [x] HAC-003 Readings and pass-fail
- Priority: P1 | Size: M | Status: done
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Computed on save; failure forces corrective action
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-003 Readings and pass-fail: done`
- Evidence: migration 0156 decides the breach in the database from the form's limits on every insert and edit (it can turn a breach on, never off); 0035 enforce_haccp_breach then refuses it without a corrective action. supabase/tests/95_the_breach_is_decided_here.sql: a client sending breach=false for 9 °C is refused, then stored as a breach with the reading named, opens a request, edits cannot launder it; dropping the trigger turns 4 checks red.

## [x] HAC-004 Corrective action verification
- Priority: P1 | Size: S | Status: done (0184: recorder and verifier stamped by the database, verifier differs, once, verified record closed, readings never edited)
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Verifier differs from recorder (SOD)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-004 Corrective action verification: done`

## [x] HAC-005 Cooling log
- Priority: P1 | Size: L | Status: done (0100 stages and limits; 0185 cooling_status with due and overdue, a missed stage or early finish is a breach needing a corrective action; Hygiene, Cooling tab with countdowns)
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Stage timers and prompts; breach creates failed log
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HAC-005 Cooling log: done`

## [x] HAC-006 Severity alerts
- Priority: P1 | Size: M | Status: done (0188-0189: graded breaches, per-venue routes, critical always delivered, overdue cooling sweep)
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
