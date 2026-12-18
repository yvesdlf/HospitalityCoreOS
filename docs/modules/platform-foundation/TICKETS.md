# Tickets: Platform foundation

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] PLT-001 Monorepo and CI
- Priority: P0 | Size: M | Status: done
- Depends on: none
- Acceptance: pnpm workspaces; lint, type-check, unit tests and secret scan run on every PR
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-001 Monorepo and CI: done`

## [x] PLT-002 Tenancy base schema and RLS
- Priority: P0 | Size: L | Status: done
- Depends on: none
- Acceptance: organizations, locations, memberships; cross-org read and write fail in tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-002 Tenancy base schema and RLS: done`

- Evidence: ported from CulinaryCoreOS. Tables `organizations`, `organization_members` (0004), `locations` (0055) under `business_units` (0058); org_id stamped by trigger, RLS through security-definer helpers. Cross-organisation reads and writes are refused in supabase/tests 06, 07, 11, 14, 20 and 24, and over Realtime by apps/web/scripts/realtime-probe.mjs (CI). Note: memberships are called `organization_members`.
## [x] PLT-003 Design tokens package
- Priority: P0 | Size: M | Status: done
- Depends on: none
- Acceptance: Midnight and Paper token sets exported to CSS variables and Tailwind; contrast tests at 4.5:1
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-003 Design tokens package: done`

## [x] PLT-004 App shell
- Priority: P0 | Size: L | Status: done
- Depends on: none
- Acceptance: Sidebar, command search, venue block and theme switch match board A; 44px targets
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-004 App shell: done`

## [x] PLT-005 Sign-in page
- Priority: P0 | Size: S | Status: done
- Depends on: none
- Acceptance: Mark, name, email and password, both themes; matches Login board
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-005 Sign-in page: done`

## [x] PLT-006 i18n layer
- Priority: P1 | Size: M | Status: done (own layer instead of react-i18next; see DECISIONS)
- Depends on: none
- Acceptance: react-i18next; en and id catalogs; lint rule blocks hard-coded strings
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-006 i18n layer: done`

## [x] PLT-007 Offline sync ADR and spike
- Priority: P1 | Size: L | Status: done (ADR 0001; stock count lines sync both ways; the version column awaits yves's sign-off; cold start offline needs PLT-008 or a service worker)
- Depends on: none
- Acceptance: ADR recorded; spike syncs one table both ways with conflict notice
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-007 Offline sync ADR and spike: done`

## [ ] PLT-008 Capacitor iOS shell
- Priority: P1 | Size: M | Status: not started
- Depends on: none
- Acceptance: App builds and runs on iPad simulator; secure storage for session
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-008 Capacitor iOS shell: done`

## [x] PLT-009 Observability
- Priority: P1 | Size: S | Status: done
- Depends on: none
- Acceptance: Error tracking and correlation IDs on API and Edge Functions
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-009 Observability: done`

## [x] PLT-010 SECURITY.md and dependency register
- Priority: P0 | Size: S | Status: done
- Depends on: none
- Acceptance: SECURITY.md published; DEPENDENCIES.md lists each package and licence
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `PLT-010 SECURITY.md and dependency register: done`
