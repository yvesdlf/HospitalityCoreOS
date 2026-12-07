# Tickets: Notifications, tasks and checklists

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] NOT-001 notify() function
- Priority: P1 | Size: L | Status: not started
- Depends on: identity-rbac
- Acceptance: Recipients by user, role, duty manager; tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-001 notify() function: done`

## [ ] NOT-002 Inbox, push, email, digest
- Priority: P1 | Size: L | Status: not started
- Depends on: identity-rbac
- Acceptance: Unread count; quiet hours
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-002 Inbox, push, email, digest: done`

## [ ] NOT-003 Tasks table and UI
- Priority: P1 | Size: M | Status: not started
- Depends on: identity-rbac
- Acceptance: Create from alerts; overdue flags
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-003 Tasks table and UI: done`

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

## [ ] NOT-006 Checklist versioning and runs
- Priority: P1 | Size: M | Status: not started
- Depends on: identity-rbac
- Acceptance: Past runs keep questions; score
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `NOT-006 Checklist versioning and runs: done`
