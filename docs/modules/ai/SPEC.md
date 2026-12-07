---
module: ai
prefix: AI
phase: P3 Intelligence
status: not-started
---
# AI import and assistant

**Source requirements:** SRS 4.12, 4.13; DOC5_AI_SYSTEM_DESIGN
**Depends on:** recipes, products, identity-rbac

## Purpose
Recipe and price-list import from photos, PDFs and text, and a conversational assistant that respects permissions.

## In scope
- Spreadsheet import first (migration)
- Photo, PDF, text and URL import with confidence and review
- Assistant with context, substitutions, cost insights
- Provider abstraction with fallback
- Usage and cost tracking

## Out of scope
- Auto-posting of money or stock

## Data entities
- ai_jobs
- ai_usage
- import_batches

## Business rules
- AI calls run from Edge Functions only; keys never in the client.
- AI output is shown for human review before posting.
- AI-estimated values are flagged.
- Assistant sees only what the user may see.

## Permissions
- use_ai
- approve_imports

## Integrations
- Claude API and other providers via the abstraction

## Security notes
- Prompt injection defences for imported documents
- No client or private data sent beyond what the task needs

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Default provider and fallback order

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
