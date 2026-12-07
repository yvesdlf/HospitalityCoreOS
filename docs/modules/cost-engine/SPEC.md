---
module: cost-engine
prefix: CST
phase: P1 Foundation
status: not-started
---
# Cost engine (Culinary Core OS module 1)

**Source requirements:** SRS 4.4; Appendix A; OPEN_SOURCE_PLAN P1 and P4
**Depends on:** platform-foundation

## Purpose
The first module to publish: a decimal-precise, cycle-safe costing engine that turns product prices into sub-recipe and recipe costs, with waste, yield and margins.

## In scope
- Pure TypeScript package packages/cost-engine using decimal.js
- Dependency graph with cycle detection and BFS cascade
- Waste-adjusted gross quantity and line cost
- Security margin at organisation, category and recipe level
- VAT handling and food cost percentage
- Cascade preview and report
- Cost snapshots

## Out of scope
- Database and UI (the package has none)
- Accounting ledger

## Data entities
- cost_snapshots
- cost_runs
- price_observations

## Business rules
- Gross qty = 100 x nett / (100 - Ref%).
- Line cost = gross qty x cost per unit.
- Total with margin = total x (1 + margin%).
- Food cost % = total with margin / price excl VAT x 100.
- Cascades are idempotent and atomic.
- Money uses 4 decimal places stored and 2 displayed.

## Permissions
- view_costs
- edit_costs

## Integrations
- Used by recipes, sub-recipes, menu, inventory valuation and insights

## Security notes
- No data access in the package; callers enforce permissions
- No client or supplier names in fixtures

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Final npm scope and package name after name clearance

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
