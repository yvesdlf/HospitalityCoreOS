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

The source is *CCOS Gap Brief Part 2*, sections 1 (scope note) and 4.1 to 4.3, in `docs/programme/`. The requirements below were first reconstructed from migrations 0056 to 0295. On 2026-12-23 they were checked against the brief itself; see "Checked against the Gap Brief" below.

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

## Checked against the Gap Brief (Part 2 §1, §4.1–4.3, §7.2; 2026-12-23)
| Brief says | Built | Gap |
|---|---|---|
| Separately licensable; can be switched off per organisation (§1) | No per-venue switch. A venue with no rooms simply sees empty screens. | **HSK-006** |
| Rooms with status: vacant dirty/clean, inspected, occupied, occupied dirty, out of order, out of service (§4.1) | Cleaning state (DIRTY, IN_PROGRESS, CLEAN, INSPECTED, OUT_OF_SERVICE; 0056) and occupancy (VACANT, OCCUPIED, ARRIVAL, DEPARTURE, STAYOVER, UNKNOWN) are two columns, which together give the brief's combinations. | Out of order and out of service are one state. **HSK-007** |
| room_status_events, append-only (§4.1) | room_state_events, append-only (0056) | none |
| public_areas with a cleaning frequency (§4.1) | Public areas are locations, with a PUBLIC_AREA task kind. No frequency, so nothing is raised on a schedule. | **HSK-008** |
| Occupancy from the PMS by inbound webhook, or a manual "today's movements" screen (§4.1) | Occupancy is set per room by hand and says when it was set. There is no arrivals/departures list and no webhook. | **HSK-009** (the webhook waits on a PMS, INT-) |
| Room board by floor, colour-coded, with attendant and priority: early arrival, VIP, late checkout (§4.1) | A board with filters by floor, state, occupancy and attendant (HSK-002) | No priority flags. **HSK-010** |
| Morning assignments balanced by credits, suggested automatically (§4.2) | Sheets are checked against rostered minutes, and an overfull sheet is refused. Nothing suggests a split. | **HSK-011** |
| Attendant app: their rooms, start and finish timed, mark issues, request maintenance, minibar and linen (§4.2) | My rooms on the portal, with start and finish times recorded, and notices (HSK-003). Work orders come from inspections. The portal's Report tab raises a request (0084). | The request is not linked to the room the attendant is cleaning. No minibar or linen log on the room. **HSK-012** |
| Finishing sets "vacant clean"; inspection with a checklist sets "inspected"; a failure goes back to the attendant (§4.2, §7.2) | Yes (0056, 0147, 0292, 0295) | none |
| Linen and amenity use recorded as stock consumption (§4.2) | Expected use per room type is forecast (housekeeping_replenishment). Nothing is posted to stock_movements. | **HSK-012** |
| Lost and found: statuses, photo, storage, 90-day retention, a disposal list, release needs claimant name and a signature or photo (§4.3) | Statuses, storage ref, hold_until defaulting to 90 days, release needs a name (0056) | No item photo, no disposal list, no signature or photo at release. **HSK-013** |
| Checklist items: yes/no, number, text, choice, photo, signature, temperature (§7.2) | Room checklists are pass/fail with a note (0292) | Other item types are for the shared checklist builder (NOT-005), not here |

## Open decisions
- Hotel scope timing. Decided on yves's behalf (DECISIONS.md, 2026-12-22): housekeeping ships with the rest of the app and is simply empty for a venue with no rooms. It is not held back as a later add-on.

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
