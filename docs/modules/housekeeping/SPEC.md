---
module: housekeeping
prefix: HSK
phase: P4 Scale
status: in-progress
---
# Housekeeping (hotel module)

**Source requirements:** Gap Brief Part 2 (housekeeping section)
**Depends on:** notifications-tasks, people

## Purpose
Room status, cleaning tasks and inspections for hotel venues. Housekeeping exists so a room is never signed off as clean without being cleaned and checked.

The Gap Brief is kept outside this public repository and was not read for this. The requirements below were reconstructed on 2026-12-22 (HSK-001) from what migrations 0056 to 0295 build and cite. **Not yet reviewed against the Gap Brief:** yves, or whoever holds the brief, should check this page against its housekeeping section.

## In scope
- **Rooms and types** on the venue's location tree (0055). The room's cleaning state is the venue's own fact: DIRTY, CLEAN, INSPECTED, OUT_OF_SERVICE.
- **Occupancy is recorded, not known.** It comes from a person or a future PMS import, and every screen says when it was last set (0056).
- **Room status board** (HSK-002), with filters by floor, state, occupancy, attendant and room number. Offline use is still open.
- **Cleaning tasks** (HSK-003). These are assignment sheets per day, given out only under the rota's rules, listed on My day, with a notice to the attendant when rooms are given or taken (0295).
- **Inspection checklists** (HSK-004, 0292). Lists are versioned and per room type. A failed critical item fails the room. A failure raises a re-clean task and maintenance work orders.
- **Rooms per attendant hour** (HSK-005, 0286), on rostered time and the venue's day.
- **Housekeeping report** (0132). The rows are rooms, not tasks: the room that failed three times this week.
- **Lost property** and **replenishment** (linen and amenities per task kind) (0056).

## Out of scope
- PMS replacement: no reservations, guests or rates.
- Guest-facing messaging.

## Data entities
- room_types, rooms, room_state_events
- housekeeping_tasks (the cleaning sheet; one row per room per day per job)
- housekeeping_inspections, housekeeping_checklists
- lost_property, housekeeping_consumables

## Business rules (enforced in the database)
- Nobody inspects a room they cleaned. This is checked on the caller's sign-in, not on a field the client sends (0056).
- Only a passing inspection makes a room INSPECTED, the state that means sellable (0147).
- A room with an open EMERGENCY or HIGH work order cannot be released as clean (0056).
- A failed inspection must say what is wrong, sends the room back to DIRTY, and raises a re-clean task for the venue's today (0056, 0292).
- Work goes only to somebody rostered that day, not on approved leave, and still employed. A sheet larger than the attendant's rostered minutes is refused, not flagged (0056).
- A failed critical checklist item cannot pass, whatever score is typed (0292). An inspection without a checklist is still accepted: a named gap, see PROGRESS.
- "Today" is the venue's today in every view (0290, 0293).
- Uses the shared notifications and My day; there is no second task engine.

## Permissions
- Section HOUSEKEEPING: read to see the board and reports, write to assign, inspect and set states (require_section_write).
- Attendants use the staff portal (My rooms, notices). They are not venue members (AGENTS.md §7).

## Integrations
- PMS occupancy via the hub: not built. Occupancy is entered by hand until then.

## Security notes
- Guest data minimised: rooms and tasks store no guest names. Lost property holds a description, where it was found and who found it. Only `released_to`, a free-text field, can name a guest, when an item is handed back.

## Open decisions
- Hotel scope timing. Decided on yves's behalf (DECISIONS.md, 2026-12-22): housekeeping ships with the rest of the app and is simply empty for a venue with no rooms. It is not held back as a later add-on.

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
