# Tickets: Housekeeping (hotel module)

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] HSK-001 Extract requirements
- Priority: P2 | Size: S | Status: in review (SPEC reconstructed from the built migrations; not yet checked against the Gap Brief)
- Depends on: notifications-tasks, people
- Acceptance: This SPEC completed from the Gap Brief; reviewed
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-001 Extract requirements: done`

## [ ] HSK-002 Room status board
- Priority: P3 | Size: L | Status: in progress (board with status per room since 0056; filters by floor, state, occupancy, attendant and room number added; offline not done)
- Depends on: notifications-tasks, people
- Acceptance: Status per room, filters, offline
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-002 Room status board: done`

## [x] HSK-003 Cleaning tasks
- Priority: P3 | Size: M | Status: done
- Depends on: notifications-tasks, people
- Acceptance: Assignment from shared tasks engine
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-003 Cleaning tasks: done`

## [x] HSK-004 Inspection checklists
- Priority: P3 | Size: M | Status: done
- Depends on: notifications-tasks, people
- Acceptance: Template versions; failures create tasks
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-004 Inspection checklists: done`

## [x] HSK-005 Productivity KPI
- Priority: P3 | Size: S | Status: done (0286 housekeeping_productivity: rooms finished per rostered hour per attendant, and the venue's figure under Reports > Housekeeping; test 202)
- Depends on: notifications-tasks, people
- Acceptance: Rooms per attendant hour in insights
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-005 Productivity KPI: done`
