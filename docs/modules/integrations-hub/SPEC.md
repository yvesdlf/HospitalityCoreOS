---
module: integrations-hub
prefix: INT
phase: P3 Intelligence
status: not-started
---
# Integrations hub

**Source requirements:** SRS 7; Gap Brief Part 1 7.8, Part 2 7.7; COMPETITIVE_ANALYSIS
**Depends on:** platform-foundation, insights-reporting

## Purpose
Isolated adapters behind one interface for POS sales, accounting, payroll, PMS, messaging and weather, with signed webhooks and an MCP server.

## In scope
- Adapter interface with idempotency, retry, dead-letter queue, freshness
- Signed outbound webhooks per organisation
- POS: CSV first, then Oracle Simphony adapter
- Messaging: WhatsApp Business API for supplier orders (Could Have)
- Reservations: SevenRooms adapter (last)
- Accounting: CSV journal first, then Xero and QuickBooks
- Payroll export adapters
- Weather and events adapters
- MCP server with the same RBAC as the UI

## Out of scope
- Payments (never)

## Data entities
- integration_connections
- integration_runs
- webhook_endpoints
- webhook_deliveries

## Business rules
- Each adapter is isolated; no adapter reads another's credentials.
- Every AI action is audited with the human it acted for.
- Money and stock postings always need human confirmation.

## Permissions
- manage_integrations
- view_integration_logs

## Integrations
- Oracle Simphony (verify current API access with Oracle)
- WhatsApp Business API
- SevenRooms
- Xero, QuickBooks
- Open-Meteo or another weather provider (licence check)

## Security notes
- Credentials in a secrets vault, scoped per connection
- Webhook signing with per-organisation secret
- Provider terms and rate limits reviewed per adapter

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Simphony access route (customer API keys vs vendor programme)
- Weather provider and licence

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
