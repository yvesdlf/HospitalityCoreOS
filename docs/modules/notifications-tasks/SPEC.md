---
module: notifications-tasks
prefix: NOT
phase: P2 Operations
status: not-started
---
# Notifications, tasks and checklists

**Source requirements:** SRS 4.17; Gap Brief Part 2 7.1 to 7.3
**Depends on:** identity-rbac

## Purpose
One notify function, a general tasks table and a versioned checklist builder used by every module.

## In scope
- notify(event_type, recipients, payload) with users, roles, duty manager
- In-app inbox, iOS push, email, digest, quiet hours
- Tasks with assignee, due date, entity link
- My day screen
- Checklist templates, runs, answers, versions

## Out of scope
- General chat tool

## Data entities
- notifications
- notification_preferences
- tasks
- checklist_templates
- checklist_runs
- checklist_answers

## Business rules
- Critical events ignore quiet hours.
- Templates are versioned; past runs keep original questions.
- Failed checklist items can create tasks.

## Permissions
- manage_checklists
- assign_tasks

## Integrations
- APNs via Capacitor
- Email provider

## Security notes
- Notification bodies carry no cost or payroll values

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
