---
module: production
prefix: PRO
phase: P2 Operations
status: not-started
---
# Production and prep

**Source requirements:** SRS 4.11; Gap Brief Part 2 5.2
**Depends on:** recipes, sub-recipes, inventory

## Purpose
Prep lists from forecast covers, batch scheduling and tablet checklists for the kitchen.

## In scope
- Prep list from forecast and events
- Batch scheduling with shelf-life rules
- Station tablet view with completion
- Yield logging
- Kitchen display later

## Out of scope
- Kitchen display until a live POS order feed exists

## Data entities
- prep_plans
- prep_lines
- production_batches

## Business rules
- Account for sub-recipe stock already made.
- Completion logs actual yield.

## Permissions
- view_production
- edit_production

## Integrations
- Sales forecast
- Notifications
- Daily logs

## Security notes
- Prep lists carry no cost data

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
