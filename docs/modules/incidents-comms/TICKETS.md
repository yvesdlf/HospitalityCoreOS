# Tickets: Incidents and team communication

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] INC-001 Pre-shift briefings
- Priority: P2 | Size: M | Status: done (briefings awaiting yves's sign-off)
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Per location and date; shown on My day
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INC-001 Pre-shift briefings: done`

## [x] INC-002 Comments and mentions
- Priority: P2 | Size: M | Status: done (record_comments awaiting yves's sign-off)
- Depends on: notifications-tasks, identity-rbac
- Acceptance: On recipes, POs, incidents
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INC-002 Comments and mentions: done`

## [x] INC-003 Incident log
- Priority: P2 | Size: L | Status: done
- Depends on: notifications-tasks, identity-rbac
- Acceptance: Types, severity, photos, follow-up owner
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INC-003 Incident log: done`

## [x] INC-004 Restricted visibility and close-out
- Priority: P2 | Size: M | Status: done (incident_close_decisions awaiting yves's sign-off)
- Depends on: notifications-tasks, identity-rbac
- Acceptance: By type; approval engine
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INC-004 Restricted visibility and close-out: done`
