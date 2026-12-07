---
module: incidents-comms
prefix: INC
phase: P3 Intelligence
status: not-started
---
# Incidents and team communication

**Source requirements:** Gap Brief Part 2 7.5, 7.6
**Depends on:** notifications-tasks, identity-rbac

## Purpose
Pre-shift briefings, comments with mentions and a restricted incident log with investigation and close-out.

## In scope
- Pre-shift notes per location and date (specials, 86s, VIPs, events)
- Comments with @mentions on any entity
- Incident log with type, severity, photos, actions, owner
- Restricted visibility by incident type; close-out through approval engine

## Out of scope
- General chat tool

## Data entities
- briefings
- comments
- incidents

## Business rules
- Incident visibility is restricted by type.
- Close-out uses the approval engine.

## Permissions
- write_briefing
- report_incident
- view_incidents
- close_incidents

## Integrations
- Daily logs link to incidents and briefings

## Security notes
- Incident data is sensitive; audited reads

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
