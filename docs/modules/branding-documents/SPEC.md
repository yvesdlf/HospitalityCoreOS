---
module: branding-documents
prefix: BRD
phase: P2 Operations
status: not-started
---
# Branding and branded documents

**Source requirements:** WHITE_LABEL_BRANDING_PROMPT; DOCUMENT_BRANDING_SPEC
**Depends on:** platform-foundation, identity-rbac

## Purpose
Venue logo and name in the app, the Hospitality Core OS mark, and one document shell so every printed or exported document carries the right branding.

## In scope
- Venue block in sidebar
- Logo upload with light and dark variants
- HospitalityMark component
- Document shell for PDFs and print
- Per-document layouts

## Out of scope
- Venue colour theming (brand fills the logo slot only)

## Data entities
- venue_branding
- document_templates

## Business rules
- Gold is AI-only.
- SVG logos are sanitised or rejected.
- Branding never recolours the app.

## Permissions
- manage_branding

## Integrations
- Storage
- All modules that print

## Security notes
- Signed URLs; type, size, content checks; escape display names

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Whether Powered by can be removed (licensing and pricing decision)
- Data model approval

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
