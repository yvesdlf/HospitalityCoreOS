# Tickets: Workspace integrations: Drive, file sharing, calendar, video meetings

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] WSP-001 Connection model and vault
- Priority: P2 | Size: L | Status: not started
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Per-user and per-organisation connections; revoke works; tokens never reach client
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-001 Connection model and vault: done`

## [ ] WSP-002 Google Drive picker and links
- Priority: P2 | Size: M | Status: not started
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Attach a Drive file to recipe, supplier, SOP or incident as a link
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-002 Google Drive picker and links: done`

## [ ] WSP-003 Expiring share links
- Priority: P2 | Size: L | Status: not started
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Permission-checked, expiring, audited; no public access
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-003 Expiring share links: done`

## [ ] WSP-004 Calendar event creation
- Must call require_people_data_in_invites(org, 'CANDIDATES' | 'STAFF') before putting a candidate's or employee's details in an event (WSP-008, 0180).
- Priority: P2 | Size: M | Status: not started
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Supplier meeting, tasting, training, interview events from the app
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-004 Calendar event creation: done`

## [ ] WSP-005 Free/busy suggestions
- Priority: P3 | Size: M | Status: not started
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Suggest times from free/busy only
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-005 Free/busy suggestions: done`

## [ ] WSP-006 Video link on events
- Priority: P3 | Size: S | Status: not started
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Meet or Teams link created with the event
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-006 Video link on events: done`

## [ ] WSP-007 Meeting request inbox
- Priority: P3 | Size: M | Status: not started
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Accept, decline, reschedule shown in My day
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-007 Meeting request inbox: done`

## [x] WSP-008 Consent gate for people data
- Priority: P0 | Size: S | Status: done (0180: owner sign-off per kind of person, withdrawn rather than edited; require_people_data_in_invites() is the gate WSP-004 must call)
- Depends on: integrations-hub, documents-sop, identity-rbac
- Acceptance: Interview invites blocked until owner authorises; test
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `WSP-008 Consent gate for people data: done`
