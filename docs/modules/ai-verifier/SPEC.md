---
module: ai-verifier
prefix: VER
phase: P4 Scale
status: not-started
---
# Offline AI verifier (checks staff work)

**Source requirements:** Roadmap review 2026-12-07
**Depends on:** haccp, inventory, notifications-tasks, ai

## Purpose
An on-device or on-premises model that checks submitted work (HACCP readings, counts, receiving, checklists, prep yields) and raises a flag for a person to review. It works with no connection.

## In scope
- Rules first: range, duplicate, timing and sequence checks that need no model
- Small local model for photo checks (label legible, chiller door shut, delivery temperature display) and free-text sense checks
- Runs offline on iPad or a venue box; queues results and syncs
- Flags go to a supervisor queue; the supervisor decides
- Per-check on/off and confidence thresholds set by the owner

## Out of scope
- Scoring or ranking individual staff
- Automatic discipline, pay or rota decisions
- Auto-correcting records

## Data entities
- verifier_checks
- verifier_flags
- verifier_model_versions

## Business rules
- Suggestion only: a flag never edits or blocks a record by itself, except existing hard rules like HACCP fail needs corrective action.
- Flags are about the record, not the person; no per-person league tables.
- Every flag stores the check, model version and inputs hash; a human outcome (accepted, dismissed) is recorded.
- Photos stay on the device or venue box unless the owner opts in.

## Permissions
- manage_verifier
- review_verifier_flags

## Integrations
- HACCP
- Inventory counts
- Receiving
- Checklists
- Notifications

## Security notes
- Employment and privacy law review per country before enabling; staff are told what is checked
- Model files signed and versioned; no staff data used to train without consent
- Prompt-injection safe: text from records is data only

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Model choice and runtime (on-device vs venue box); licence check
- Which checks ship first (recommend: HACCP and counts)

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
