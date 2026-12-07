# Tickets: Identity, roles and permissions

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] IAM-001 Permission model audit
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation
- Acceptance: Report listing roles, permissions, policies and UI gaps; nothing applied
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-001 Permission model audit: done`

## [ ] IAM-002 Per-area permission seed
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation
- Acceptance: New permissions seeded with defaults per role; SRS matrix updated
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-002 Per-area permission seed: done`

## [ ] IAM-003 Cost and price isolation migrations
- Priority: P0 | Size: L | Status: not started
- Depends on: platform-foundation
- Acceptance: Written and reviewed; STOP for approval before applying
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-003 Cost and price isolation migrations: done`

## [ ] IAM-004 Payroll table isolation
- Priority: P0 | Size: L | Status: not started
- Depends on: platform-foundation
- Acceptance: Owner-only default; staff own-record policy; audited reads
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-004 Payroll table isolation: done`

## [ ] IAM-005 Per-role database tests
- Priority: P0 | Size: L | Status: not started
- Depends on: platform-foundation
- Acceptance: pgTAP covers cook, chef, purchasing, finance, viewer, owner across recipes, costs, prices, orders, payroll
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-005 Per-role database tests: done`

## [ ] IAM-006 Server-side membership flows
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation
- Acceptance: Invite, role change and removal run through server functions; client cannot self-assign
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-006 Server-side membership flows: done`

- Progress (2026-12-07): role change and removal now run through server functions (0158) and the 0024 rules are tested through them (supabase/tests/97). Still open: invitations are created by a direct insert guarded by RLS, not a server function.
## [ ] IAM-007 Organisation switcher
- Priority: P1 | Size: S | Status: not started
- Depends on: platform-foundation
- Acceptance: Switch without sign-out; data cache cleared per org
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-007 Organisation switcher: done`

## [ ] IAM-008 VIEWER UI
- Priority: P0 | Size: S | Status: not started
- Depends on: platform-foundation
- Acceptance: No Save, create or delete controls for viewers; DB still refuses writes
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-008 VIEWER UI: done`

## [ ] IAM-009 MFA and Apple sign-in
- Priority: P1 | Size: M | Status: not started
- Depends on: platform-foundation
- Acceptance: TOTP and Sign in with Apple work; MFA mandatory for owner and admin
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-009 MFA and Apple sign-in: done`

## [x] IAM-010 Permission change audit
- Priority: P0 | Size: S | Status: done
- Depends on: platform-foundation
- Acceptance: Every grant, revoke and role edit is logged with actor and reason
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-010 Permission change audit: done`
- Evidence: migration 0158 permission_changes ledger (append-only; read by owners and admins) records every JOINED, ROLE, REMOVED, GRANT and REVOKE with actor and reason. A signed-in user's role edit, removal, grant or revoke without a reason is refused; change_member_role, remove_member and the five-argument set_section_access carry it. Settings and Administration ask for the reason. supabase/tests/97_who_changed_access_and_why.sql (24 checks); dropping the guards turns 9 red.
