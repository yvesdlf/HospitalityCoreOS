---
module: products
prefix: PRD
phase: P1 Foundation
status: not-started
---
# Products and ingredients

**Source requirements:** SRS 4.3; Appendix A.1
**Depends on:** platform-foundation, identity-rbac

## Purpose
The master ingredient database: units, waste factors, supplier links, nutrition and allergens that every cost starts from.

## In scope
- Product CRUD with soft delete
- Unit conversion per product (purchase, base, working units)
- Waste factor (Ref%) with history
- Status workflow
- Bulk import and export
- Barcode lookup

## Out of scope
- Supplier price history (see suppliers)
- Nutrition calculation (see nutrition)

## Data entities
- products
- product_units
- product_conversions
- product_ref_history
- product_status_log

## Business rules
- Ref% = waste / gross x 100; Yield% = 100 - Ref%.
- Cost per nett unit = cost per gross unit / (Yield% / 100).
- A product used by any recipe, sub-recipe or PO cannot be hard-deleted.
- Only Actual products can be used in active recipes.
- Discontinuing a product notifies owners of recipes that use it.

## Permissions
- view_products
- edit_products
- view_supplier_prices

## Integrations
- Supplier catalog import
- USDA FoodData Central (nutrition lookup)

## Security notes
- Cost and price fields sit behind view_costs and view_supplier_prices

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Table split for cost fields (see identity-rbac)

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
