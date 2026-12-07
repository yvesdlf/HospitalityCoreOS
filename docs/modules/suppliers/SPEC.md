---
module: suppliers
prefix: SUP
phase: P2 Operations
status: not-started
---
# Suppliers

**Source requirements:** SRS 4.8; Gap Brief Part 1 4
**Depends on:** products

## Purpose
Supplier profiles, many-to-many product links, price history and performance scores.

## In scope
- Profiles and contacts
- Supplier products with price and MOQ
- Price history and alerts
- Catalog import with preview
- Performance scorecard

## Out of scope
- Supplier self-service portal (later)

## Data entities
- suppliers
- supplier_contacts
- supplier_products
- supplier_prices

## Business rules
- One primary supplier per product.
- Price changes archive the old price.
- Scorecard uses delivery, fill, price variance, rejection and invoice exceptions.

## Permissions
- view_supplier_prices
- manage_suppliers

## Integrations
- AI import for PDF price lists
- Integrations hub

## Security notes
- Supplier prices hidden from cooks and chefs unless granted

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- None

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
