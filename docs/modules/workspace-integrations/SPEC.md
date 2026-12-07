---
module: workspace-integrations
prefix: WSP
phase: P4 Scale
status: not-started
---
# Workspace integrations: Drive, file sharing, calendar, video meetings

**Source requirements:** Roadmap review 2026-12-07
**Depends on:** integrations-hub, documents-sop, identity-rbac

## Purpose
Let a venue link Google Drive for files, share files safely, create meeting and tasting requests on calendars, and attach a video meeting link.

## In scope
- Google Drive connector using the narrowest scope (files the app creates or the user picks); store links and metadata, not copies, unless the owner chooses
- Share a document or report with staff, suppliers or auditors by expiring, permission-checked link; no public links
- Calendar: create supplier meetings, tastings, interviews and training sessions on Google or Outlook calendars; read free/busy only for scheduling
- Video meetings: create a Meet, Teams or Zoom link through the calendar event; no embedded video client
- Webhook-free first: user-initiated actions, then optional sync

## Out of scope
- Building a video client
- Reading mailboxes
- Syncing entire Drive folders

## Data entities
- workspace_connections
- shared_links
- meeting_requests
- calendar_event_links

## Business rules
- Each connection belongs to a person or the organisation and is revocable.
- A share link inherits the source document's visibility and expires.
- Candidate or staff personal data is never put in invites without explicit owner authorisation (repo hard limit).
- Meetings are requests: invitees accept in their own calendar.

## Permissions
- manage_workspace_connections
- share_files
- create_meetings

## Integrations
- Google Drive and Calendar APIs
- Microsoft Graph (Outlook, Teams)
- Zoom API (optional)

## Security notes
- OAuth tokens in a secrets vault, scoped per connection, never in the client
- Least-privilege scopes; verification review by Google may be required for sensitive scopes
- Log every share and invite; revoke on role removal
- Check provider terms before launch

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Which provider first (recommend Google)
- Whether file copies are ever stored

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
