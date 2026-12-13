# Tickets: Daily logs

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] LOG-001 Audit and reuse map
- Priority: P1 | Size: S | Status: done (docs/modules/daily-logs/REUSE.md)
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Report of what exists; reuse list
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-001 Audit and reuse map: done`

## [x] LOG-002 Schema and RLS
- Priority: P1 | Size: L | Status: done, data model awaiting yves's sign-off (0199; built under the standing instruction to decide on their behalf)
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Tables, policies, tests; STOP for approval
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-002 Schema and RLS: done`

## [x] LOG-003 Today's log screen
- Priority: P1 | Size: L | Status: done (pages/daily-log.tsx; photos on notes not yet, see PROGRESS)
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Header, PIC, notes, autosave, offline drafts
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-003 Today's log screen: done`

## [x] LOG-004 Pull data
- Priority: P1 | Size: L | Status: done (0200 pull_daily_log_figures; weather typed by hand until INT-008)
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Sales, pax, weather snapshots with source and time
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-004 Pull data: done`

## [x] LOG-005 Events
- Priority: P1 | Size: M | Status: done (known_events, the forecast's table, edited from the log)
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: location_events CRUD; feeds forecast inputs
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-005 Events: done`

## [x] LOG-006 Submit and addenda
- Priority: P1 | Size: M | Status: done (lock enforced in 0199; UI in components/daily-log/submit-and-addenda.tsx)
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Lock on submit; addenda with author and time
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-006 Submit and addenda: done`

## [x] LOG-007 Share and PDF
- Priority: P1 | Size: L | Status: done (0201, 0202 share_daily_log; print sheet at /daily-log/print)
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Notify, PDF per permission, email digest
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-007 Share and PDF: done`

## [ ] LOG-008 History and compare
- Priority: P2 | Size: M | Status: not started
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Calendar, search, same-weekday compare
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-008 History and compare: done`

## [ ] LOG-009 Flash report feed
- Priority: P2 | Size: S | Status: not started
- Depends on: insights-reporting, notifications-tasks, integrations-hub
- Acceptance: Yesterday log appears in daily flash
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `LOG-009 Flash report feed: done`
