---
module: audit-versioning
prefix: AUD
phase: P1 Foundation
status: not-started
---
# Audit and versioning

**Source requirements:** SRS 4.16
**Depends on:** platform-foundation, identity-rbac

## Purpose
Append-only audit log and immutable version history so every change is attributable and reversible.

## In scope
- Audit log for create, update, status change, approval, share
- Immutable versions for recipes, sub-recipes, products and menus
- Compare and revert
- Change notifications

## Out of scope
- Branching and merging of recipes (later)

## Data entities
- audit_log
- entity_versions
- version_diffs (derived)

## Business rules
- Audit and stock or financial history are append-only; corrections are reversing entries.
- Versions are full snapshots and immutable; revert creates a new version.
- Audit entries record actor, time, entity, old and new values.

## Permissions
- view_audit_log
- revert_version

## Integrations
- Notifications module

## Security notes
- No update or delete grants on audit tables
- Sensitive field changes (cost, price, permission) flagged

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Retention period per class (legal hold)

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
