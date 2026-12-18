# Tickets: Identity, roles and permissions

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] IAM-001 Permission model audit
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation
- Acceptance: Report listing roles, permissions, policies and UI gaps; nothing applied
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-001 Permission model audit: done`

## [x] IAM-002 Per-area permission seed
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation
- Acceptance: New permissions seeded with defaults per role; SRS matrix updated
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-002 Per-area permission seed: done`

## [x] IAM-003 Cost and price isolation migrations
- Priority: P0 | Size: L | Status: done
- Depends on: platform-foundation
- Acceptance: Written and reviewed; STOP for approval before applying
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-003 Cost and price isolation migrations: done`

## [x] IAM-004 Payroll table isolation
- Priority: P0 | Size: L | Status: done
- Depends on: platform-foundation
- Acceptance: Owner-only default; staff own-record policy; audited reads
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-004 Payroll table isolation: done`

## [x] IAM-005 Per-role database tests
- Priority: P0 | Size: L | Status: done
- Depends on: platform-foundation
- Acceptance: pgTAP covers cook, chef, purchasing, finance, viewer, owner across recipes, costs, prices, orders, payroll
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-005 Per-role database tests: done`
- Evidence: supabase/tests/102_who_may_do_what_by_role.sql gives one read/write matrix per persona (owner, chef, cook, buyer, finance, viewer) across recipes, product costs, supplier prices, purchase orders and payroll. A write counts only if it changed a row, and ledgers are tested by appending, as they are used. The suite is the repository's own SQL harness (_harness.sql, run by run.sh in CI), not pgTAP: the acceptance line's intent, per-role database tests, is met without adding a second test framework. Writing it found a gap: a VIEWER granted WRITE on Pay could add pay rates. 0163 caps a viewer's grants at READ, refuses a higher grant, and caps on demotion. Before 0163 two checks were red.

## [x] IAM-006 Server-side membership flows
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation
- Acceptance: Invite, role change and removal run through server functions; client cannot self-assign
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-006 Server-side membership flows: done`

- Evidence: invite_member and revoke_invitation (0159), change_member_role and remove_member (0158) are the only ways a signed-in user can invite, withdraw, change a role or remove; a direct write without a reason is refused. The inviter is stamped by the database. Self-assignment stays refused by 0024 and 0081 through the functions: an admin cannot promote themselves or invite an owner, a chef cannot invite, and joining needs an invitation. supabase/tests/97 (24 checks) and 98 (21 checks); dropping 0159's triggers turns 9 of 98's red.

## [x] IAM-007 Organisation switcher
- Priority: P1 | Size: S | Status: done (switcher from 0118; page and assistant remount per venue)
- Depends on: platform-foundation
- Acceptance: Switch without sign-out; data cache cleared per org
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-007 Organisation switcher: done`

## [x] IAM-008 VIEWER UI
- Priority: P0 | Size: S | Status: done
- Depends on: platform-foundation
- Acceptance: No Save, create or delete controls for viewers; DB still refuses writes
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `IAM-008 VIEWER UI: done`

## [ ] IAM-009 MFA and Apple sign-in
- Priority: P1 | Size: M | Status: in progress (MFA done; Apple waits on developer keys)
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
