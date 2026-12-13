# Tickets: Cost engine (Culinary Core OS module 1)

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] CST-001 Extract cost-engine package
- Priority: P0 | Size: L | Status: done
- Depends on: platform-foundation
- Acceptance: Standalone package with README, example and tests; clean install works
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-001 Extract cost-engine package: done`

## [x] CST-002 Core formulas with decimal.js
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation
- Acceptance: All Appendix A formulas covered; rounding tests
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-002 Core formulas with decimal.js: done`

## [x] CST-003 Dependency graph and cycle detection
- Priority: P0 | Size: M | Status: done
- Depends on: platform-foundation
- Acceptance: Cycles rejected at save; depth limit configurable
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-003 Dependency graph and cycle detection: done`
- Evidence: cycles refused at save by 0157 (see SRF-002); depth limit is organizations.max_preparation_depth (1 to 10, default 10; capped at the depth the 0111 views walk), enforced by the same trigger and tested in supabase/tests/96. Cascade walk stays cycle-safe (cascade.test.ts). Note: no settings screen for the limit yet; it is a venue column.

## [x] CST-004 Cascade propagation
- Priority: P0 | Size: L | Status: done
- Depends on: platform-foundation
- Acceptance: 1000 affected recipes under 10 s in benchmark; idempotent
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-004 Cascade propagation: done`

## [x] CST-005 Margin hierarchy
- Priority: P1 | Size: S | Status: done (resolveSecurityMargin in packages/cost-engine)
- Depends on: platform-foundation
- Acceptance: Recipe over category over organisation precedence
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-005 Margin hierarchy: done`

## [x] CST-006 Cascade preview report
- Priority: P1 | Size: M | Status: done (engine/cascade-preview.ts; price import shows old and new cost per affected item, CSV report)
- Depends on: platform-foundation
- Acceptance: Old and new cost per affected item before commit
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-006 Cascade preview report: done`

## [x] CST-007 Cost snapshots
- Priority: P1 | Size: M | Status: done (0197: daily immutable cost_snapshots, compare_cost_snapshots; Cost history on Food cost)
- Depends on: platform-foundation
- Acceptance: Daily immutable snapshots; compare any two
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-007 Cost snapshots: done`

## [x] CST-008 Unit conversion tests
- Priority: P0 | Size: S | Status: done
- Depends on: platform-foundation
- Acceptance: Fixtures for g, kg, ml, l, ea, bunch chains
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-008 Unit conversion tests: done`

## [ ] CST-009 Docs and diagrams
- Priority: P1 | Size: S | Status: not started
- Depends on: platform-foundation
- Acceptance: Archify dependency-graph diagram in README
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-009 Docs and diagrams: done`

## [ ] CST-010 Release v0.1.0 gate
- Priority: P0 | Size: M | Status: not started
- Depends on: platform-foundation
- Acceptance: Secret scan, licence check, fresh history, clean-install test pass
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `CST-010 Release v0.1.0 gate: done`
