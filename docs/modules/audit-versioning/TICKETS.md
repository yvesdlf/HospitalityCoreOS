# Tickets: Audit and versioning

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] AUD-001 Audit log table and trigger helper
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation, identity-rbac
- Acceptance: Append-only; one helper adds auditing to any table
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-001 Audit log table and trigger helper: done`
- Evidence (audit 2026-12-07, ported code): 0126_who_typed_this_number.sql: `field_changes` ledger, `field_changes_are_append_only` trigger, registries `audited_tables`/`audited_fields`, helper `install_field_audit()` (:376) attaches triggers from the registry. supabase/tests/66: "nor can an entry be removed ... cannot be deleted", registry/column wiring checks, UPDATE/DELETE capture; 23_exposure.sql covers helper privilege.
- Scope note: Note: registry-limited field-level log, not a generic all-table action log.

## [x] AUD-002 Entity version store
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation, identity-rbac
- Acceptance: Snapshot per save; immutable; sequential numbers
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-002 Entity version store: done`

## [x] AUD-003 Version compare view
- Priority: P1 | Size: M | Status: done (engine/version-diff.ts; Compare versions on recipe and product pages)
- Depends on: platform-foundation, identity-rbac
- Acceptance: Side-by-side diff for recipes and products
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-003 Version compare view: done`

## [x] AUD-004 Revert as new version
- Priority: P1 | Size: S | Status: done (Bring back vN fills the editor; the ordinary Save makes it N+1)
- Depends on: platform-foundation, identity-rbac
- Acceptance: Revert creates version N+1; history intact
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AUD-004 Revert as new version: done`

## [x] AUD-005 Audit search and export
- Priority: P1 | Size: M | Status: done (Administration → Changes: filters run in the database; CSV holds every match)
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
