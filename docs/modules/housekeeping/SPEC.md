---
module: housekeeping
prefix: HSK
phase: P4 Scale
status: not-started
---
# Housekeeping (hotel module)

**Source requirements:** Gap Brief Part 2 (housekeeping section)
**Depends on:** notifications-tasks, people

## Purpose
Room status, cleaning tasks and inspections for hotel venues. Details are to be extracted from the Gap Brief before building.

## In scope
- Requirements to be extracted from Gap Brief Part 2 into this SPEC
- Room status board and task assignment
- Inspection checklists
- Rooms cleaned per attendant hour KPI (hotel only)

## Out of scope
- PMS replacement

## Data entities
- rooms
- room_status
- cleaning_tasks
- inspections

## Business rules
- Uses shared tasks and checklists; no second task engine.

## Permissions
- view_housekeeping
- manage_housekeeping

## Integrations
- PMS occupancy via the hub

## Security notes
- Guest data minimised

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Hotel scope timing

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
