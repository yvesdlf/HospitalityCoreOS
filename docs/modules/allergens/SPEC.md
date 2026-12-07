---
module: allergens
prefix: ALG
phase: P1 Foundation
status: not-started
---
# Allergens

**Source requirements:** SRS 4.6; Gap Brief Part 2 5.4
**Depends on:** products, recipes

## Purpose
Allergen declarations at product level that flow through sub-recipes to every dish, with matrix, filters and change alerts.

## In scope
- Contains, may contain, free from per product
- Union of EU 14 and US 9 lists, configurable
- Automatic inheritance with yield
- Menu allergen matrix PDF
- Quick filter by allergen
- Change notifications and re-issue flag

## Out of scope
- Customer allergen profiles (later)

## Data entities
- allergens
- product_allergens
- recipe_allergens (derived)
- allergen_overrides

## Business rules
- Inherited allergens cannot be removed, only supplemented.
- Actual products need declarations.
- Product changes cascade to recipes.
- Available offline.

## Permissions
- view_recipes
- edit_allergens

## Integrations
- Branded documents
- Notifications

## Security notes
- Safety critical: never silently drop an allergen; tests cover cascade removal

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
