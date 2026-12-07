---
module: documents-sop
prefix: DOC
phase: P3 Intelligence
status: not-started
---
# Documents and SOP library

**Source requirements:** SRS 4.18; Gap Brief Part 2 7.4
**Depends on:** identity-rbac

## Purpose
Secure documents linked to suppliers, products and recipes, plus a versioned SOP library with read-and-acknowledge.

## In scope
- Upload with type and size limits, virus scan
- Link to entities, tags, expiry alerts
- SOP rich text with photos, approval before publish, acknowledgements
- Offline recent and critical SOPs

## Out of scope
- E-signature (later)

## Data entities
- documents
- document_links
- sops
- sop_versions
- sop_acks

## Business rules
- Document visibility follows the parent entity.
- Critical SOPs need acknowledgement.

## Permissions
- view_documents
- manage_documents
- approve_sops

## Integrations
- Storage
- Notifications for expiry

## Security notes
- Signed URLs; type and size validation; scan on upload

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Virus scan provider

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
