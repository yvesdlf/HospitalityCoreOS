# Tickets: Notifications, tasks and checklists

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] NOT-001 notify() function
- Priority: P1 | Size: L | Status: not started
- Depends on: identity-rbac
- Acceptance: Recipients by user, role, duty manager; tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-001 notify() function: done`

## [x] NOT-002 Inbox, push, email, digest
- Priority: P1 | Size: L | Status: done (no push or digest; see PROGRESS)
- Depends on: identity-rbac
- Acceptance: Unread count; quiet hours
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-002 Inbox, push, email, digest: done`

## [x] NOT-003 Tasks table and UI
- Priority: P1 | Size: M | Status: done
- Depends on: identity-rbac
- Acceptance: Create from alerts; overdue flags
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-003 Tasks table and UI: done`
- Evidence (audit 2026-12-07, ported code): Shared front door: requests table (0066) with owner, respond_by, answeredLate; UI pages/requests.tsx (late banner :111-130); overdue/escalation 16_escalation.sql, 73_the_front_door_and_who_answered.sql; created from alerts: HACCP breach opens a request (0072; 19_hygiene_by_unit.sql:78), checklist failure (0102; 44_checklists.sql:107).
- Scope note: Note: implemented as "requests", not a table named tasks, and requests are intake rather than personal to-dos; judged to satisfy the acceptance text.

## [ ] NOT-004 My day screen
- Priority: P2 | Size: M | Status: not started
- Depends on: identity-rbac
- Acceptance: Tasks, HACCP, prep, cleaning for the signed-in person
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-004 My day screen: done`

## [ ] NOT-005 Checklist builder
- Priority: P1 | Size: L | Status: not started
- Depends on: identity-rbac
- Acceptance: Item types incl. photo, signature, temperature
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-005 Checklist builder: done`

## [x] NOT-006 Checklist versioning and runs
- Priority: P1 | Size: M | Status: not started
- Depends on: identity-rbac
- Acceptance: Past runs keep questions; score
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-006 Checklist versioning and runs: done`
