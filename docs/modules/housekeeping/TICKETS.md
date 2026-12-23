# Tickets: Housekeeping (hotel module)

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] HSK-001 Extract requirements
- Priority: P2 | Size: S | Status: done (SPEC checked against Gap Brief Part 2 §4.1–4.3 on 2026-12-23; gaps raised as HSK-006 to HSK-013)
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

## [ ] HSK-006 Switch housekeeping off per venue
- Priority: P3 | Size: S | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: A venue owner can turn the hotel module off; its screens and notices disappear and its data stays (brief §1)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-006 Switch housekeeping off per venue: done`

## [ ] HSK-007 Out of order separate from out of service
- Priority: P3 | Size: S | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: Out of order (cannot be sold, repair needed) and out of service (held back, sellable soon) are distinct states (brief §4.1)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-007 Out of order separate from out of service: done`

## [ ] HSK-008 Public areas on a cleaning frequency
- Priority: P3 | Size: M | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: A public area has a frequency and its cleaning tasks are raised on schedule (brief §4.1)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-008 Public areas on a cleaning frequency: done`

## [ ] HSK-009 Today's movements screen
- Priority: P3 | Size: M | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: Arrivals, departures and stayovers for the day, entered by hand now and by PMS webhook later; sets occupancy (brief §4.1)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-009 Today's movements screen: done`

## [ ] HSK-010 Room priority on the board
- Priority: P3 | Size: S | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: Early arrival, VIP and late checkout flags shown on the board and sorted first (brief §4.1)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-010 Room priority on the board: done`

## [ ] HSK-011 Suggested balanced assignments
- Priority: P3 | Size: M | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: The supervisor gets a suggested split by credits (departure > stayover) within rostered minutes, and can adjust it (brief §4.2)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-011 Suggested balanced assignments: done`

## [ ] HSK-012 Minibar, linen and amenities posted to stock
- Priority: P3 | Size: M | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: An attendant logs minibar and linen on the room; amenity use is posted as stock movements and costed (brief §4.2)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-012 Minibar, linen and amenities posted to stock: done`

## [ ] HSK-013 Lost and found: photo, disposal list, release proof
- Priority: P3 | Size: S | Status: not started (gap found checking the SPEC against Gap Brief Part 2, 2026-12-23)
- Depends on: housekeeping
- Acceptance: Item photo; a list of items past their hold date; release needs a signature or photo (brief §4.3)
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `HSK-013 Lost and found: photo, disposal list, release proof: done`
