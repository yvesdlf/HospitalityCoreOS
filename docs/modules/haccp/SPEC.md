---
module: haccp
prefix: HAC
phase: P2 Operations
status: not-started
---
# HACCP and food safety

**Source requirements:** Gap Brief Part 1 section 5
**Depends on:** notifications-tasks, identity-rbac

## Purpose
Monitoring points, scheduled tasks, temperature and cooling logs, and corrective actions that stand up to an inspection.

## In scope
- Starter points template (chillers, freezers, cooking, hot holding), editable per country
- Scheduled tasks by shift
- Pass or fail computed on save
- Corrective action required for a fail
- Cooling logs with stage timers
- Equipment register
- Severity alerts

## Out of scope
- IoT sensor ingestion (source field reserved)

## Data entities
- haccp_points
- haccp_equipment
- haccp_tasks
- haccp_logs
- haccp_corrective_actions

## Business rules
- Logs are append-only.
- A failed reading cannot be saved without a corrective action.
- The person who recorded an action cannot verify it.
- Critical alerts notify the duty manager and ignore quiet hours.
- Default cooling rule 60 to 21 C in 2 h, then to 5 C in 4 h, editable.

## Permissions
- view_haccp
- record_haccp
- verify_haccp
- manage_haccp_points

## Integrations
- Notifications
- Receiving temperatures
- Checklists
- Branded forms

## Security notes
- Append-only; audit all reads of exports

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Country-specific default limits

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
