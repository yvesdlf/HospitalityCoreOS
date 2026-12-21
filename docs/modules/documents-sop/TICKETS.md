# Tickets: Documents and SOP library

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] DOC-001 Document storage and links
- Priority: P2 | Size: L | Status: done (documents table awaiting yves's sign-off; no virus scan, see DECISIONS)
- Depends on: identity-rbac
- Acceptance: Upload, link, preview, expiry alerts
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `DOC-001 Document storage and links: done`

## [x] DOC-002 Access control by entity
- Priority: P2 | Size: M | Status: done
- Depends on: identity-rbac
- Acceptance: Visibility follows parent; tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `DOC-002 Access control by entity: done`

## [x] DOC-003 SOP library
- Priority: P3 | Size: L | Status: done (0280, /procedures)
- Depends on: identity-rbac
- Acceptance: Versions, approval, acknowledgements
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `DOC-003 SOP library: done`

## [ ] DOC-004 Offline SOPs
- Priority: P3 | Size: M | Status: not started
- Depends on: identity-rbac
- Acceptance: Recent and critical cached on iOS
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `DOC-004 Offline SOPs: done`
