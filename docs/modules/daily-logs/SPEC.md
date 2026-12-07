---
module: daily-logs
prefix: LOG
phase: P2 Operations
status: not-started
---
# Daily logs

**Source requirements:** DAILY_LOGS_PROMPT
**Depends on:** insights-reporting, notifications-tasks, integrations-hub

## Purpose
One log per location per business day: PIC, pulled sales, pax, weather and local events, notes, follow-ups, then save and share.

## In scope
- Header with service periods and person in charge
- Pull data (sales, covers, weather) as stamped snapshots
- Events in the area table shared with the forecast
- Notes by section with photos
- Addenda after submit
- Share by notify, PDF, email
- History, calendar, same-weekday compare

## Out of scope
- Public share links
- AI weekly summary (later, suggestion only)

## Data entities
- daily_logs
- daily_log_periods
- daily_log_data_pulls
- daily_log_notes
- daily_log_links
- location_events

## Business rules
- Submitted logs are locked; corrections are addenda.
- Pax override needs a reason and shows both numbers.
- Sales need view_sales; server never sends hidden data.
- PDF built for the sharer permissions; no costs for cooks.

## Permissions
- view_daily_log
- write_daily_log
- submit_daily_log
- view_sales
- manage_events
- share_daily_log

## Integrations
- sales_lines
- Weather adapter
- Notifications
- Branded documents

## Security notes
- Weather provider licence check before launch
- Signed URLs for attachments

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Weather provider (commercial licence)
- Data model approval before applying

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
