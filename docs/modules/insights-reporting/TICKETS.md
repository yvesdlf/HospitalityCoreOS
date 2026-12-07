# Tickets: Insights and reporting

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [ ] INS-001 Metrics layer and METRICS.md
- Priority: P1 | Size: L | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Views for core KPIs with RLS; formulas documented
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-001 Metrics layer and METRICS.md: done`

## [ ] INS-002 sales_lines and CSV import
- Priority: P1 | Size: L | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Mapping by pos_item_code; validation preview
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-002 sales_lines and CSV import: done`

## [ ] INS-003 Theoretical consumption posting
- Priority: P1 | Size: L | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: sale_consume movements from recipes incl. modifiers
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-003 Theoretical consumption posting: done`

## [ ] INS-004 Role dashboards
- Priority: P2 | Size: L | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Owner, GM, head chef, HR
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-004 Role dashboards: done`

## [ ] INS-005 Daily flash report
- Priority: P2 | Size: M | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Emailed each morning with sales, covers, labour, waste
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-005 Daily flash report: done`

## [ ] INS-006 Forecast
- Priority: P2 | Size: L | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Same-weekday average plus holidays and events; forecast vs actual
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-006 Forecast: done`

## [ ] INS-007 Metric alerts
- Priority: P2 | Size: M | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Thresholds per organisation
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-007 Metric alerts: done`

## [ ] INS-008 Report builder and exports
- Priority: P3 | Size: L | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Four chart types; CSV, PDF, Excel, PNG; schedule
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-008 Report builder and exports: done`

## [ ] INS-009 BI API
- Priority: P3 | Size: M | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Power BI and Tableau access with scoped keys
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-009 BI API: done`
