---
module: menu
prefix: MNU
phase: P2 Operations
status: not-started
---
# Menu and engineering

**Source requirements:** SRS 4.7; Gap Brief Part 2 5.3
**Depends on:** recipes, insights-reporting

## Purpose
Build menus from recipes and see which dishes earn their place using the menu engineering matrix.

## In scope
- Named menus with sections and effective dates
- Location price overrides
- Stars, plowhorses, puzzles, dogs
- Pricing what-if
- Menu costing summary
- Version history

## Out of scope
- Digital signage push (later)

## Data entities
- menus
- menu_items
- menu_versions
- menu_sales_mix

## Business rules
- Popularity from sales_lines; margin from the cost engine.
- Suggested actions are suggestions only.

## Permissions
- view_recipes
- view_costs
- edit_menus

## Integrations
- Sales import and POS adapters

## Security notes
- Margins visible only with view_costs

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
