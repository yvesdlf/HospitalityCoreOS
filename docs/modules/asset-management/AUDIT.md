# Asset management: what already exists (AST-001)

Audited 2026-12-12 against the module spec, from the migrations as applied to a database rebuilt from empty, the Maintenance page, and the database tests. Every gap below was checked against the running database, not read off the migration text.

## What exists

### Database (0055, with 0106 and 0131 on top)

| Piece | What it does |
|---|---|
| `locations` | A tree of places (site, floor, room). A trigger refuses cycles and nesting deeper than twelve levels. |
| `assets` | The register: code (unique per venue), name, category, location, parent asset, manufacturer, model, serial, supplier, commissioning date, warranty end, purchase cost, criticality (critical, important, routine), status (in service, degraded, out of service, disposed), required certifications, manual URL, note. A trigger refuses cycles in the parent tree. |
| `custom_fields` on assets (0106) | A venue's own fields. |
| `maintenance_plans` | Planned work on an interval, against an asset or a location, with a statutory flag. A verified job moves the plan on (trigger). |
| `work_orders` and `work_order_events` | Reactive, planned, inspection and guest jobs with priority, assignment, downtime, parts by requisition, sign-off. Triggers assign a reference, check the assignee holds the certifications the plan or asset requires, refuse self-sign-off, and log every change to the events table. The Team tab sets open work against who is on the rota today. |
| `meters` and `meter_readings` | Energy, water, gas and running-hours meters; a trigger refuses a reading lower than the last one. |
| Views | `maintenance_due` (plans that have come round), `asset_health` (twelve months of jobs, downtime and parts spend per asset), `maintenance_manning` (who is on against open work), and the period report from 0131. |
| Access | Every table is behind the Maintenance section (read and write) and the venue. |
| Starting data | `seed_maintenance_defaults` registered as a seeder. |

### Screen

The Maintenance page has five tabs: Due, Jobs, Assets, Meters, Team. It opens on what is late. Assets are listed with their health; there is no asset detail page, no asset editor beyond the list, and no labels.

### Tests

`supabase/tests/02_maintenance.sql` (22 checks) covers the trees, assignment by certificate, sign-off by someone else, the plan advancing, readings not going backwards, and the report. `114_asset_cost_is_not_gated.sql` (new, 4 checks) records the cost gap below.

## Against the spec

| Spec item | State | Notes |
|---|---|---|
| Register with hierarchy, location, criticality, status | **Done** | 0055. |
| QR or barcode tags, printable labels | Missing | The QR helper from RCP-008 (`lib/qr.ts`) can be reused for the tag. |
| Documents: manuals, warranties, service reports, certificates | Partial | One `manual_url` per asset. No attachments; the media bucket and its retention policy exist and could hold them. |
| Calibration schedule linked to HACCP equipment | Missing | HACCP records name their location in free text (`haccp_records.location`). There is no equipment record on the HACCP side to link, so "one record, not two" is not yet true. |
| Warranty and service-contract expiry alerts | Partial | `warranty_until` is stored; nothing reads it. No service-contract field. |
| Whole-life cost, repair-or-replace signal | Partial | `asset_health` has twelve months of parts spend and downtime against purchase cost. Meters can name an asset (`meters.asset_id`) and carry a cost per unit, but nothing adds their consumption into the asset's whole-life cost yet. |
| Depreciation schedule | Missing | Needs a method decision per country (spec's open decision). |
| Spare parts linked to stock items | Missing | Parts arrive through requisitions on a work order; nothing links a product to the assets it fits. |
| Disposal and write-off with approval | Missing | Status can be set to Disposed by anyone with Maintenance write, and the row can be hard-deleted. No approval, nobody else signs. |
| Annual walk-round audit | Missing | |

## Gaps found

1. **Fixed in 0181 (12 December):** purchase cost now lives in `asset_costs`, read only with Costs; `asset_health` shows it blank to anybody else. Test 114 now proves the fix. **Purchase cost is not behind Costs.** The spec says it needs the cost permission. 0166 moved every money column off the catalogue tables so row security could keep them from people without Costs; `assets.purchase_cost` was not moved, and `asset_health` repeats it. Anyone with Maintenance read sees what each asset cost. Test 114 asserts this as it is, so it goes red when fixed. The fix is the same shape as 0166 (an `asset_costs` table behind Costs), which is a data-model change.
2. **Fixed in 0181 (12 December):** an asset that work orders, plans, meters or child assets refer to cannot be deleted; the message says to set it to Disposed. Status changes are field-audited, so who disposed of it is recorded. A second person approving a disposal is still not built. **An asset can be deleted outright, and its history comes apart.** Tried as the venue's owner, in a rolled-back transaction: deleting an asset with four work orders succeeded. The work orders were kept but lost their asset (the foreign key sets it to null), its maintenance plans were deleted with it (cascade), and nothing recorded the delete (assets carry a `version` column but no audit trigger). The spec says disposal is audited and needs approval. The product fix in PRD-001 (0176: refuse the delete when anything refers to it, archive instead) is the likely shape, with Disposed as the archive state.
3. **No asset detail screen.** Everything above is reachable only through the list and the work-order forms.

## What to reuse

- The register, its trees and the Maintenance section guard, as they are.
- `asset_health` and the 0131 report for whole-life cost; extend rather than replace them.
- Work-order sign-off (nobody verifies their own job) as the model for disposal approval.
- `lib/qr.ts` and the print-sheet pattern from RCP-008 for asset tags.
- The media bucket and retention policy for asset documents.
- `seed_organization_defaults` seeders for any starting data (for example calibration intervals).

## Decisions needed before building (data model)

- Moving purchase cost into a table behind Costs (gap 1).
- New tables the spec lists: documents, calibrations, parts, disposals, audits.
- Whether HACCP equipment becomes an asset row with a HACCP role, or a HACCP table that references an asset.
- Depreciation method defaults per country.
