---
module: people
prefix: PPL
phase: P3 Intelligence
status: not-started
---
# People (rostering, time, leave, payroll export)

**Source requirements:** Gap Brief Part 2 section 3; super_hr_app_outline
**Depends on:** identity-rbac, insights-reporting

## Purpose
Staff lifecycle, rostering, time and attendance, leave, labour cost and training, with payroll calculated elsewhere and exported.

## In scope
- Staff records and documents with expiry alerts
- Weekly roster with rule checks and publish
- Kiosk and mobile clock-in
- Leave with balances and holidays (Bali supported)
- Timesheet approval and lock
- Payroll export CSV
- Training modules and certificates

## Out of scope
- Payroll calculation, tax withholding and filings (stays with a payroll provider)

## Data entities
- staff
- roster_shifts
- time_entries
- leave_requests
- payroll_exports
- training_modules

## Business rules
- Payroll data in separate tables, default deny, owner-only until granted.
- Staff see only their own shifts and payslip.
- Corrections to time are new rows.
- Rest and hour limits are configurable per country.

## Permissions
- view_roster
- manage_roster
- approve_timesheets
- view_payroll
- manage_payroll

## Integrations
- Payroll providers via the hub
- Daily logs (PIC)
- Forecast for labour targets

## Security notes
- Most sensitive data class; audited reads; no payroll values in logs
- Legal review per country before launch

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Jurisdiction policy model
- Which payroll provider adapters first

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
