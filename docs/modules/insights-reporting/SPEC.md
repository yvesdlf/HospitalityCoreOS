---
module: insights-reporting
prefix: INS
phase: P2 Operations
status: not-started
---
# Insights and reporting

**Source requirements:** SRS 4.14; Gap Brief Part 2 section 6
**Depends on:** cost-engine, inventory

## Purpose
One metrics layer for every KPI, sales import, forecast, role dashboards, daily flash and exports.

## In scope
- insights schema of views and functions respecting RLS
- docs/METRICS.md formula register
- sales_lines with CSV import first
- Core KPIs (food cost, prime cost, labour, waste, spend per cover)
- Forecast by weekday with events
- Role dashboards, daily flash email, metric alerts
- Custom report builder, exports to CSV, PDF, Excel, PNG, scheduled email, BI API

## Out of scope
- Embedded third-party BI tools

## Data entities
- sales_lines
- forecasts
- saved_reports
- metric_alerts

## Business rules
- Each KPI is defined once; UI reads only from the metrics layer.
- Importing sales posts theoretical consumption.
- Reports are branded and respect permissions.

## Permissions
- view_reports
- view_sales
- manage_reports

## Integrations
- POS adapters
- Daily logs
- Branded documents

## Security notes
- Reports never include fields the viewer cannot read

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
