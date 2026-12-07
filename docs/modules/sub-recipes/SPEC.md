---
module: sub-recipes
prefix: SRF
phase: P1 Foundation
status: not-started
---
# Sub-recipes

**Source requirements:** SRS 4.2; Appendix A.4
**Depends on:** products, cost-engine

## Purpose
Reusable preparations (sauces, doughs, stocks) costed per batch and used as ingredients in recipes and other sub-recipes.

## In scope
- Batch yield and cost per unit
- Nesting with cycle detection
- Batch scaling and prep sheets
- Where-used and impact view
- Shelf life tracking
- Index view

## Out of scope
- Production scheduling (see production)

## Data entities
- sub_recipes
- sub_recipe_lines
- sub_recipe_batches

## Business rules
- Cost per unit = total cost / batch yield.
- Nesting depth limit is configurable; cycles are rejected at save.
- A cost change cascades to all parents.
- Sub-recipe allergens and nutrition flow to parents.

## Permissions
- view_recipes
- edit_recipes
- view_costs

## Integrations
- Cost engine
- Nutrition and allergens
- Production

## Security notes
- Cost fields hidden from cooks

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Use cost per unit with or without margin when used as an ingredient (organisation setting)

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
