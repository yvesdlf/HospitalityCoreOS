---
module: nutrition
prefix: NUT
phase: P1 Foundation
status: not-started
---
# Nutrition

**Source requirements:** SRS 4.5; Appendix A.5
**Depends on:** products, recipes

## Purpose
Automatic nutrition per portion with regulation-aware panels, rounding and claim checks.

## In scope
- Per ingredient contribution using nett quantity
- Energy by Atwater factors
- Panels for UAE, EU, US, UK
- Claims validation
- Analysis dashboard
- Data source and verified flags

## Out of scope
- Legal sign-off of labels (a person does this)

## Data entities
- product_nutrition
- recipe_nutrition (derived)
- nutrition_claims

## Business rules
- Nutrition uses nett quantity.
- kcal = fat x 9 + carbs x 4 + protein x 4.
- Regulation-specific rounding.
- Unverified data shows a warning.

## Permissions
- view_recipes
- edit_nutrition
- verify_nutrition

## Integrations
- USDA FoodData Central
- Branded documents (labels)

## Security notes
- AI-estimated values always flagged as estimated

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Which regional label formats ship first

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
