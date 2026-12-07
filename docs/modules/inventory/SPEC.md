---
module: inventory
prefix: INV
phase: P2 Operations
status: not-started
---
# Inventory

**Source requirements:** SRS 4.10; Gap Brief Part 1
**Depends on:** products, recipes, purchasing

## Purpose
Stock by location and area, counts, waste, par levels, transfers and theoretical versus actual usage.

## In scope
- Append-only stock movements
- Counts with blind or guided mode, offline
- Waste log with reasons and photos
- Par and reorder points
- Transfers
- Theoretical vs actual variance
- Valuation

## Out of scope
- IoT scales and sensors (later)

## Data entities
- stock_movements
- stock_counts
- waste_logs
- par_levels
- transfers

## Business rules
- Movements are append-only; corrections are reversing entries.
- Sales import posts sale_consume movements from recipes.
- Count variance needs reason and approval.

## Permissions
- view_inventory
- adjust_inventory
- approve_counts

## Integrations
- Sales import
- Purchasing receipts
- Production output

## Security notes
- Valuation fields need view_costs

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Costing method for valuation (average or last price)

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
