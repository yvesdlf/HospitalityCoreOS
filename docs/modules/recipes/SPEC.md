---
module: recipes
prefix: RCP
phase: P1 Foundation
status: not-started
---
# Recipes

**Source requirements:** SRS 4.1; Appendix A.2, A.3
**Depends on:** products, sub-recipes, cost-engine

## Purpose
Recipe cards with live costing, scaling, status workflow, versions, print and export.

## In scope
- Recipe CRUD with unlimited lines and groups
- Cost summary panel
- Categories and status workflow
- Scaling and reverse scaling
- Duplicate, compare, what-if scenarios
- Kitchen (no cost) and manager PDF
- Search and filters

## Out of scope
- Menu engineering (see menu)
- AI import (see ai)

## Data entities
- recipes
- recipe_lines
- recipe_versions
- recipe_scenarios
- categories

## Business rules
- Draft > Pending > Actual; direct Draft > Actual is not allowed.
- Actual needs a valid selling price.
- Kitchen version never shows cost or margin.
- Edits to a published recipe create a draft version.

## Permissions
- view_recipes
- view_costs
- edit_recipes
- approve_recipes

## Integrations
- Cost engine
- Allergens and nutrition
- Branded documents

## Security notes
- Cost panel gated by view_costs on server and UI

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
