# Tickets: Insights and reporting

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] INS-001 Metrics layer and METRICS.md
- Priority: P1 | Size: L | Status: not started
- Depends on: cost-engine, inventory
- Acceptance: Views for core KPIs with RLS; formulas documented
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-001 Metrics layer and METRICS.md: done`

## [x] INS-002 sales_lines and CSV import
- Priority: P1 | Size: L | Status: done
- Depends on: cost-engine, inventory
- Acceptance: Mapping by pos_item_code; validation preview
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-002 sales_lines and CSV import: done`
- Evidence (audit 2026-12-07, ported code): sales_lines (0018) + pos_item_code (0092); menu_items.pos_item_code unique per menu (0093:90). engine/sales-import.ts pure planner with sales-import.test.ts ("an unmapped code is not a problem", "matches a code whatever case"); preview in pages/sales.tsx:105; DB: 85_a_till_file_is_read_once.sql, 35_menus.sql.

## [x] INS-003 Theoretical consumption posting
- Priority: P1 | Size: L | Status: done (data model awaiting yves's sign-off)
- Depends on: cost-engine, inventory
- Acceptance: sale_consume movements from recipes incl. modifiers
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-003 Theoretical consumption posting: done`

## [x] INS-004 Role dashboards
- Priority: P2 | Size: L | Status: done
- Depends on: cost-engine, inventory
- Acceptance: Owner, GM, head chef, HR
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-004 Role dashboards: done`

## [x] INS-005 Daily flash report
- Priority: P2 | Size: M | Status: done
- Depends on: cost-engine, inventory
- Acceptance: Emailed each morning with sales, covers, labour, waste
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-005 Daily flash report: done`

## [x] INS-006 Forecast
- Priority: P2 | Size: L | Status: done
- Depends on: cost-engine, inventory
- Acceptance: Same-weekday average plus holidays and events; forecast vs actual
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-006 Forecast: done`
- Evidence (audit 2026-12-07, ported code): 0107 build_sales_forecast: same-weekday average, holidays removed from sample, known_events (add/override); forecast_accuracy; 0142 sales_pace. Tests 49_sales_forecast.sql ("a bank holiday is not a normal Tuesday", "what the average cannot know", "how good it turned out to be"), 81_the_pace_against_the_forecast.sql; UI components/sales/forecast-panel.tsx.

## [x] INS-007 Metric alerts
- Priority: P2 | Size: M | Status: done (metric_alert tables awaiting yves's sign-off)
- Depends on: cost-engine, inventory
- Acceptance: Thresholds per organisation
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-007 Metric alerts: done`

## [x] INS-008 Report builder and exports
- Priority: P3 | Size: L | Status: done (Chart on every report: bars, stacked bars, line, pie; PNG beside CSV, Excel, Word and PDF. Fifteen reports can be scheduled, rendered on the server as CSV (0307). A scheduled run is CSV; charts and PDF are drawn in the app)
- Depends on: cost-engine, inventory
- Acceptance: Four chart types; CSV, PDF, Excel, PNG; schedule
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-008 Report builder and exports: done`

## [x] INS-009 BI API
- Priority: P3 | Size: M | Status: done
- Depends on: cost-engine, inventory
- Acceptance: Power BI and Tableau access with scoped keys
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `INS-009 BI API: done`
