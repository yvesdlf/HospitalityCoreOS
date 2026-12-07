# Tickets: Audit and versioning

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] AUD-001 Audit log table and trigger helper
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Append-only; one helper adds auditing to any table
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-001 Audit log table and trigger helper: done`

## [ ] AUD-002 Entity version store
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Snapshot per save; immutable; sequential numbers
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-002 Entity version store: done`

## [ ] AUD-003 Version compare view
- Priority: P1 | Size: M | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Side-by-side diff for recipes and products
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-003 Version compare view: done`

## [ ] AUD-004 Revert as new version
- Priority: P1 | Size: S | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Revert creates version N+1; history intact
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-004 Revert as new version: done`

## [ ] AUD-005 Audit search and export
- Priority: P1 | Size: M | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Filter by user, entity, action, date; CSV export
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-005 Audit search and export: done`

## [ ] AUD-006 Change notifications
- Priority: P2 | Size: S | Status: not started
- Depends on: platform-foundation, identity-rbac
- Acceptance: Owner notified when another user edits their recipe
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-006 Change notifications: done`
