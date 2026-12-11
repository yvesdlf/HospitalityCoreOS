# Ticket audit, 2026-12-07

What the code ported from CulinaryCoreOS (eff248e) already meets, ticket by ticket. MET means every acceptance criterion is met by existing code **and** a test; PARTIAL lists what is missing; MISSING is not built. Read from code and tests, not from PROGRESS.md. Playwright specs here are smoke and accessibility tests, so none was counted as proof of a ticket. Ticks in TICKETS.md and TRACKER.md follow this file.


Method: grep/read only. No DB run, so DB-suite checks are judged from test source, not executed. Nothing in the TICKETS.md files is ticked, so none of this is self-reported.

## identity-rbac
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| IAM-001 | Permission model audit | MISSING | No report document anywhere in docs/. Only incidental audit prose inside migration headers (0057 "close the section gaps", 0036). | The deliverable: report of roles, permissions, policies and UI gaps. |
| IAM-002 | Per-area permission seed | PARTIAL | 0036_access_control.sql: `app_sections` seeded (12 sections) and `member_access` grid with per-role defaults; 0064 adds PAY section. supabase/tests/13_pay.sql: "a new administrator is granted most of the platform ... Pay is the one section they are not". | Spec permissions (view_costs, edit_costs, view_supplier_prices, approve_orders, view_payroll, manage_payroll, manage_branding...) are not seeded; model is section x NONE/READ/WRITE, not named permissions. Roles are only OWNER/ADMIN/CHEF/VIEWER (0004:42); no manager/cook/purchasing/finance/auditor. "SRS matrix updated" not evidenced. |
| IAM-003 | Cost and price isolation migrations | MISSING | No cost/price table split or view_costs gate. 0126 header states catalogue read is deliberately shared ("a cook needs it, a costing needs it"). `products` still carries all price columns (0001_init.sql). | Any cost/price separation; the stop-for-approval written proposal. |
| IAM-004 | Payroll table isolation | PARTIAL | 0064_pay_rates.sql: separate `PAY` section, nobody has it by default "not even an ADMIN"; 0137, 0114. supabase/tests/13_pay.sql: "somebody with no Pay grant sees no rates at all", "owner sees every one". | Staff own-record policy for payslip/pay (no payslips exist). Audited reads (no read log; 0126 audits writes only and deliberately withholds employee_private values). Owner-only default is "no grant" rather than explicit owner-only. |
| IAM-005 | Per-role database tests | PARTIAL | Custom SQL harness supabase/tests/_harness.sql + 94 files, run by run.sh, many `act_as` users; 01_access.sql, 11_access_by_unit.sql, 13_pay.sql, 25_section_reads.sql cover grid, pay, unit scoping. | Not pgTAP. Fixture roles are only OWNER and CHEF (_fixtures.sql:82-85) plus grant-less users; no cook, purchasing, finance, viewer personas. Coverage across recipes/costs/prices/orders/payroll is by section, not by named role. |
| IAM-006 | Server-side membership flows | PARTIAL | 0024_membership_management.sql: `enforce_membership_rules` trigger (no self role change, only owner grants ownership, last owner protected), `organization_invitations`, `accept_invitation()`; 0025 invited signup. | Role change and removal are direct table writes from client (apps/web/src/data/people.ts:128-144 `removeMember`), guarded by trigger rather than server functions. No DB test of the four trigger rules (grep for last-owner/own-role in supabase/tests finds nothing; 01_access.sql:40 only tests an invitation role update). |
| IAM-007 | Organisation switcher | PARTIAL | 0118 `set_active_org()` + `member_preferences`; apps/web/src/components/layout/venue-picker.tsx; auth-store.ts:108-135 `switchVenue` re-hydrates catalogue, access and venue stores. supabase/tests/59_choosing_a_venue.sql tests switch, refusal for non-member, active org does not move. | No JS test of switchVenue or cache clearing (auth-store.test.ts covers only memberships fetch). No Playwright test of switching. Cache is re-fetched, not asserted cleared. |
| IAM-008 | VIEWER UI | PARTIAL | apps/web/src/components/shared/permission-gate.tsx: `useCanWrite`/`PermissionGate` disable (not hide) write controls for VIEWER, used in ~39 files; DB refuses writes via section guards (supabase/tests/01_access.sql). | No test (unit or Playwright) that a viewer sees no Save/create/delete. Controls are disabled with explanation rather than absent. Gate keys off org role, not the section grid. |
| IAM-009 | MFA and Apple sign-in | MISSING | auth-store.ts:158 only `signInWithPassword`; no mfa/totp/apple code in apps/web/src; supabase/config.toml has no mfa/apple. | TOTP, Sign in with Apple, MFA enforcement for owner/admin. |
| IAM-010 | Permission change audit | PARTIAL | 0126: `member_access` registered (read gate ADMIN), fields section_code/level/business_unit_id audited with actor; supabase/tests/66_an_edit_leaves_a_trace.sql:335-348 grants/changes recorded. Parameter changes also logged (0036 `parameter_changes`). | `organization_members.role` edits are not in the audit registry; no reason field captured; revokes/role edits not evidenced in tests. |

## audit-versioning
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| AUD-001 | Audit log table and trigger helper | MET | 0126_who_typed_this_number.sql: `field_changes` ledger, `field_changes_are_append_only` trigger, registries `audited_tables`/`audited_fields`, helper `install_field_audit()` (:376) attaches triggers from the registry. supabase/tests/66: "nor can an entry be removed ... cannot be deleted", registry/column wiring checks, UPDATE/DELETE capture; 23_exposure.sql covers helper privilege. | Note: registry-limited field-level log, not a generic all-table action log. |
| AUD-002 | Entity version store | PARTIAL | Only optimistic-lock counters: recipes/preparations version and products.version (0015_product_version.sql trigger `bump_product_version`). | No snapshot per save, no immutable version table, nothing to read back older versions. |
| AUD-003 | Version compare view | MISSING | No version diff UI. Only per-field old->new list in components/shared/edit-history-panel.tsx and settings/venue-changes-panel.tsx. | Side-by-side diff for recipes and products. |
| AUD-004 | Revert as new version | MISSING | grep for revert/restore-version finds none. | Entire feature. |
| AUD-005 | Audit search and export | PARTIAL | apps/web/src/data/edit-history.ts `fetchVenueEditHistory`; components/settings/venue-changes-panel.tsx filters by table only. | Filter by user, action, date; CSV export; no tests. |
| AUD-006 | Change notifications | MISSING | No notify call on recipe edits (notify used in 0027, 0041, 0045, 0094 price moves, 0104, 0123, 0148 only). | Owner notified when another user edits their recipe. |

## products
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| PRD-001 | Product schema and CRUD | PARTIAL | 0001_init.sql products table (pricing, packing, ref/yield, nutrition, status enum ACTIVE/INACTIVE/PENDING/DISCONTINUED), later 0046/0090 etc.; pages/products/*; archive = status DISCONTINUED (lib/archive.ts, engine/deletion.ts + deletion.test.ts). supabase/tests/01_access.sql:17 "cannot edit products". | Soft delete is an archive status in UI; DB does not prevent hard delete beyond FKs, no test of it. "All workbook columns" not verified/evidenced. RLS tests limited to one write-refusal check on products (no read/insert/delete matrix). |
| PRD-002 | Unit conversion engine | PARTIAL | apps/web/src/engine/unit-conversion.ts + unit-conversion.test.ts (bunch->g, density, "refuses rather than guessing", `unresolvedMessage`); 0090_a_bunch_can_be_costed.sql; supabase/tests/32_unit_conversions.sql (outstanding-conversions view). | Chains are NOT supported: test "reaches a unit the row does not name" asserts bunch->kg returns ok=false ("chaining two routes ... not supported on purpose"). ea>bunch>g chain fails the acceptance line. Missing path does warn. |
| PRD-003 | Waste factor with history | PARTIAL | 0126 registers products.ref_percent (:493), so changes are logged with actor/time (supabase/tests/66 exercises products edits). | Reason capture; Ref% >50 warning (no code); no ref-specific test; no product_ref_history table. |
| PRD-004 | Status workflow | PARTIAL | product_status enum, archive/DISCONTINUED action (product-detail-page.tsx:375-383); status-workflow.ts is recipes only. | NEW>Actual workflow for products; discontinued notices to recipe owners; tests. |
| PRD-005 | Bulk import from workbook CSV | PARTIAL | engine/price-import.ts + price-import.test.ts (~20 tests: preview, bad rows, ambiguous names, duplicate in file), components/products/price-import-dialog.tsx; engine/duplicates.ts. | Updates prices/nutrition of existing products only ("reports an unknown name instead of creating"); cannot create products. No 657-row fixture test (golden JSON is dishes, used only by scripts/reconcile-cogs.ts). |
| PRD-006 | Search and barcode lookup | PARTIAL | products-page.tsx:107-125 substring search + category/status filters; 0113 + components/products/barcode-panel.tsx; supabase/tests/54_barcodes_and_labels.sql ("scanning it finds the product"). | No fuzzy search, no <100 ms offline test, no camera scanning (no BarcodeDetector/getUserMedia anywhere), no iOS. |
| PRD-007 | Export | PARTIAL | products-page.tsx:150 `exportCsv` (honours filters, round-trips with import); lib/csv.ts + csv.test.ts. | PDF export; test of the export itself. |

## cost-engine
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| CST-001 | Extract cost-engine package | MISSING | packages/ contains only shared and tokens. Engine lives in apps/web/src/engine/cost-engine.ts. | Standalone package, README, example, clean-install test. |
| CST-002 | Core formulas with decimal.js | PARTIAL | engine/cost-engine.ts (decimal.js) + cost-engine.test.ts: gross qty, line cost, COG, tax, margins, sub-recipe cost/unit, recommended price, roundToNearest; 3 COGS reference dishes. | Appendix A examples not reproduced literally (no test of 33.07%, 0.0625/g, 62.50, A.1 product derivation, kcal 190). A.1 product derivation not in cost-engine.ts. Model differs (waste/inflation buffers). |
| CST-003 | Dependency graph and cycle detection | PARTIAL | engine/cascade.ts `getDependents` is cycle-safe; cascade.test.ts "terminates on a mutual reference", "survives a self-reference", "does not hang when re-costing through a cycle"; 0001 `sub_recipe_no_self_reference` check; 0111 depth cap 10. | Cycles are tolerated, not rejected at save (0001:91-93 says app logic enforces it; no such code found). Depth limit hard-coded (10), not configurable. |
| CST-004 | Cascade propagation | PARTIAL | engine/cascade.ts `cascadeFrom`; 0005_atomic_cascade.sql; supabase/tests/58_cascade_is_one_transaction.sql; cascade.test.ts ordering and "leaves untouched entities identical". | No 1000-recipe benchmark/time test; no explicit idempotency test. |
| CST-005 | Margin hierarchy | PARTIAL | Per-recipe buffers and org parameters (0036/0038 TARGET_FOOD_COST, 0006 per-entity waste/inflation); cascade.test.ts "applies each recipe's own buffers". | Category tier absent; no precedence resolver or test. |
| CST-006 | Cascade preview report | PARTIAL | components/products/price-impact.tsx runs real `cascadeFrom` on a copy, shows was/now food cost % per affected dish. | Only for a single product price in product detail; no sub-recipe rows, no cost (money) old/new report, not wired to price import commit, no test. |
| CST-007 | Cost snapshots | MISSING | No snapshot table/job (cron used only for reports, 0087/0155). | Daily immutable snapshots and compare. |
| CST-008 | Unit conversion tests | PARTIAL | unit-conversion.test.ts covers g/kg/ml/l, density, bunch->g. | ea and chained (ea>bunch>g) fixtures; chaining explicitly unsupported. |
| CST-009 | Docs and diagrams | MISSING | No cost-engine README or dependency-graph diagram in repo. | README and diagram. |
| CST-010 | Release v0.1.0 gate | MISSING | Repo-level gitleaks/SECURITY.md (PLT-001) exist, but no package, licence check or clean-install test for cost-engine. | Everything specific to the package release. |

## sub-recipes
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| SRF-001 | Sub-recipe schema and editor | PARTIAL | 0001 sub_recipes/sub_recipe_lines + batch yield; pages/sub-recipes/sub-recipe-detail-page.tsx recomputes via components/sub-recipes/batch-cost-panel.tsx (calculateSubRecipeCostPerUnit); cost-engine.test.ts "divides batch cost by yield". | No behavioural UI test of live-as-you-type (only visual.spec.ts snapshot). |
| SRF-002 | Nesting and cycle guard | PARTIAL | Nesting works (cascade.test.ts, supabase/tests/52_nested_preparations.sql); direct self-reference blocked by DB check (0001 `sub_recipe_no_self_reference`). | Indirect cycles not rejected; no clear message; autocomplete (ingredient-autocomplete.tsx) offers all sub-recipes incl. self; no test. |
| SRF-003 | Batch scaling and prep sheet | PARTIAL | Printable sheet: sub-recipe-print-page.tsx, lib/recipe-sheet.ts; engine/production.ts scales batches from covers. | Scale by quantity or multiplier in the sub-recipe UI; no test. |
| SRF-004 | Where-used and impact | PARTIAL | components/shared/where-used.tsx (used in sub-recipe and product detail) lists transitive parents via `getDependents` (tested in cascade.test.ts). | No direct vs transitive distinction, no cost delta (shows food cost % only). |
| SRF-005 | Shelf life and expiry alerts | MISSING | No shelf-life field on sub_recipes; use-by logic (0061, supabase/tests/10_use_by.sql) is for stock/lots. | 75% warning, expired flag. |
| SRF-006 | Index and bulk status | PARTIAL | pages/sub-recipes/sub-recipes-page.tsx: search, category and status filters. | Sortable columns, bulk status change (no bulk code). |
| SRF-007 | Workbook import | MISSING | engine/recipe-import.ts imports dish lines and only references preparations by name; no sub-recipe import. | Sub-recipe template parser and totals-within-0.01 fixtures. |

## recipes
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| RCP-001 | Recipe schema and CRUD | PARTIAL | 0001 recipes/recipe_lines, status NEW (draft); pages/recipes/*; tenancy RLS 0004; section guards 0036/0057. | No DB test of recipes write/read refusal (01_access.sql tests products and collection_recipes only). No test that a draft save works. |
| RCP-002 | Ingredient line grid | PARTIAL | components/recipes/ingredient-lines-table.tsx, ingredient-autocomplete.tsx (products + sub-recipes). | Drag reorder, groups, optional lines (none found); no tests. |
| RCP-003 | Cost summary panel | PARTIAL | components/recipes/cost-summary-panel.tsx; components/shared/food-cost-indicator.tsx (bands, percentage always written); cost-engine.test.ts food-cost %, price-incl-tax tests. | No test reproducing Appendix A.3 examples (33.07% etc.); no test of colour bands. |
| RCP-004 | Status workflow and approval | PARTIAL | engine/status-workflow.ts + status-workflow.test.ts (no draft->live, chef cannot approve, requirements list); 0014 `recipe_status_events` append-only log; components/recipes/status-control.tsx. | Enforced in client only; no DB trigger for transitions or SOD; not routed through the approval engine. |
| RCP-005 | Scaling and reverse scaling | MISSING | No recipe scaling code in recipes UI/engine (only production.ts batch scaling from covers). | Scale by yield, cost, target food cost %. |
| RCP-006 | Duplicate and compare | MISSING | No duplicate-recipe action or compare view (engine/duplicates.ts is catalogue duplicate detection). | Whole feature. |
| RCP-007 | What-if scenarios | PARTIAL | price-impact.tsx simulates a product price change on a copy of the catalogue without writing. | Recipe-level override/substitution scenarios, saved scenarios, tests. |
| RCP-008 | Kitchen and manager PDFs | PARTIAL | pages/recipes/recipe-print-page.tsx (VenueLogo, browser print), lib/recipe-sheet.ts. | Variant without cost, QR to digital version, real PDF generation; no test. |
| RCP-009 | Search and filters | PARTIAL | recipes-page.tsx search, category, status filters, CSV export. | Allergen and cost filters; <200 ms offline test. |
| RCP-010 | Workbook import | PARTIAL | engine/recipe-import.ts + recipe-import.test.ts (13 tests), recipe-import-dialog.tsx; apps/web/scripts/reconcile-cogs.ts uses tests/fixtures/cogs-v5-golden.json (119 dishes). | No automated test asserting 85-recipe totals within 0.01 and food cost within 0.1%; reconcile is a script, not in a test file. |

## nutrition
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| NUT-001 | Nutrition calculation engine | PARTIAL | engine/nutrition-engine.ts (line, sum, per portion, kcal, `deriveSubRecipeNutrition`); cascade.ts re-derives through sub-recipes. | No test of the calculation itself (no nutrition-engine.test.ts; allergens.test.ts only tests `nutritionCoverage`; cascade.test.ts fixtures use zero nutrition). "Matches workbook examples" untested. |
| NUT-002 | Panel display and RDA | PARTIAL | components/recipes/nutrition-panel.tsx toggles per 100 g / per portion, macro split. | RDA/reference values (grep for rda finds nothing in app code), configurability; no tests. |
| NUT-003 | Label formats | MISSING | No label/regulation code found. | UAE and EU label formats, rounding tests. |
| NUT-004 | Claims validation | MISSING | No claims code. | Low fat/high protein checks. |
| NUT-005 | USDA import | PARTIAL | engine/food-lookup.ts + food-lookup.test.ts: local reference table (not USDA), proposes nutrition and allergens needing review. | USDA FoodData Central integration, import with a source flag. |
| NUT-006 | Analysis dashboard | PARTIAL | nutrition-panel.tsx macro split percentages (fat/carbs/protein). | Contribution by ingredient; no test. |

## allergens
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| ALG-001 | Allergen model and declarations | PARTIAL | products.allergens text[] + `allergens_need_review` (0010); 0119 `allergen_substances`/`allergen_declarations` profiles (EU/US); supabase/tests/60_allergen_profiles.sql; lib/allergens.ts + tests. | Three states (contains / may contain / free-from) not modelled (list of present allergens + needs-review only). Custom allergens: substances are reference data, not venue-editable (0119 comment). |
| ALG-002 | Inheritance engine | PARTIAL | engine/allergens.test.ts "unions products and sub-recipes", "keeps a value it cannot map"; cascade.test.ts "carries an allergen up through nesting", "withdraws a free-from claim"; allergen-breakdown.test.ts; 0007 `derive_allergens()`. | "With yield" not implemented; no test that removing an allergen upstream removes it from parents; inherited-cannot-be-removed rule/override not present; DB derivation untested. |
| ALG-003 | Offline allergen cache | MISSING | No service worker/PWA/IndexedDB/offline code in apps/web (grep finds none). | Offline cache, iOS support. |
| ALG-004 | Allergen filter and badges | PARTIAL | components/shared/allergen-badges.tsx; tests/accessibility.spec.ts:266 and screen-reader.spec.ts:151 (names not codes); visual.spec.ts:126. | Allergen filter on lists; high-contrast station mode. |
| ALG-005 | Menu matrix PDF | PARTIAL | pages/allergen-matrix.tsx and components/recipes/recipe-allergen-matrix.tsx: matrix with key, Print (window.print), CSV download. | Branding (no logo in matrix page), real PDF, test. |
| ALG-006 | Change alerts | MISSING | No notification on allergen change; no re-issue flag. Only review notice component (allergen-review-notice.tsx). | Head chef notification; matrix re-issue flag. |


Paths relative to repo root. DB tests are supabase/tests/NN_*.sql; unit tests apps/web/src/engine/*.test.ts. No Playwright spec exercises any of these features beyond a page-loads/a11y check (apps/web/tests/accessibility.spec.ts lists /menus, /suppliers Scorecard tab etc.).

## menu
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| MNU-001 | Menu builder | PARTIAL | Migration 0093 menus (active_from/active_to, business_unit_id), menu_items (category, selling_price, pos_item_code), modifiers; pages/menus.tsx + data/menus.ts; tests/35_menus.sql (two prices per dish, refusals, modifiers, section guard). | No sections entity (only free-text `category`, not used in UI). Location override is only menu-level business_unit_id and UI creates menus with businessUnitId: null. No UI/unit test for dates. |
| MNU-002 | Menu engineering matrix | PARTIAL | engine/menu-engineering.ts + menu-engineering.test.ts (star/plowhorse/puzzle/dog, 70% rule); pages/menu-engineering.tsx recomputes via useMemo from live recipe cost. | No drill-down from a quadrant (no onClick/detail). Recompute-on-cost-change not tested. Source is imported sales periods, not menu items. |
| MNU-003 | Pricing what-if | PARTIAL | components/products/price-impact.tsx runs cascadeFrom (engine/cascade.ts, cascade.test.ts) on a copy of the catalogue for ONE ingredient price. | Not a batch simulation, not selling-price changes on a menu; no test of the component. |
| MNU-004 | Menu costing summary | MISSING | Only dashboard.tsx blended food cost, weighted by cost vs menu price (unweighted by sales mix). menu-engineering totals are contribution, not weighted food cost %. | No sales-mix-weighted food cost figure anywhere; no test. |
| MNU-005 | Menu versions and clone | MISSING | grep clone/restore/version in menus.tsx, data/menus.ts: none. 0093 only dates menus. | Clone, restore, versioning. |

## suppliers
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| SUP-001 | Supplier profiles | PARTIAL | 0020 suppliers (contact_name, email, phone, payment_terms_days, status), supplier_certificates; data/purchasing.ts upsertSupplier; RLS in 01_access/04. | upsertSupplier and certificates have NO UI caller (pages/suppliers.tsx header says it is derived from product strings, no table). No documents UI; no profile test. |
| SUP-002 | Supplier-product links and prices | PARTIAL | 0046 product_suppliers (is_preferred, unique partial index); 0094 supplier_prices history + PRICE_MOVED notification; tests/36_supplier_prices.sql (history appends, 5% threshold notifies, 21.5% notified); UI product-suppliers-panel.tsx, price-history-panel.tsx. | The primary (is_preferred) flag/one-per-product index has no test (grep is_preferred in supabase/tests: none). |
| SUP-003 | Catalog import | PARTIAL | engine/price-import.ts + price-import.test.ts (match, ambiguous, unknown, preview-only planner); components/products/price-import-dialog.tsx. | CSV only (accept=".csv"); no Excel reader (xlsx lib is export-only). Matches by product name, updates product price, not per-supplier catalogue/supplier_prices. |
| SUP-004 | Price comparison view | PARTIAL | components/products/product-suppliers-panel.tsx ranks suppliers by price_per_unit, flags cheapest and preferred-vs-cheapest gap (lines ~85-170). | Per-product only (inside product detail), no standalone view; no test of ranking/priceRank (grep: none). |
| SUP-005 | Scorecard | PARTIAL | 0110 supplier_scorecard, supplier_delivery_record (on-time, quantity_rejected %, price movement, invoices in EXCEPTION/DISPUTED); tests/51_supplier_scorecard.sql; suppliers/scorecard-panel.tsx. | No fill rate (ordered vs received) in 0110; "variance" only as price creep/dispute share. |

## purchasing
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| PUR-001 | PO and requisition flow | MET | 0021/0063 numbering trigger; tests/04_purchasing.sql (REQ-KIT-yymmdd-nnn, distinct refs, SOD, ledger no UPDATE/DELETE); tests/90 (no send until approved, sent once via outbox); engine/purchasing.test.ts (transitions, split to POs). | - |
| PUR-002 | Approval thresholds | MET | 0021 approval_policies; 0085 enforce_approval_rules (strictest tier by amount, role rank); tests/31_the_four_defects.sql ("requires the OWNER role"); tests/89 (tiers venue-owned); purchasing.test.ts "approval authority". | - |
| PUR-003 | Receiving | PARTIAL | 0022 goods_receipts/lines (quantity_received/rejected, rejection_reason, condition_note, vehicle_temperature_c); finance-tabs.tsx receiving form; tests/42 (temp -> haccp record); purchasing.test.ts "receiving progress"; 0095/37 returns. | No photos (media parents are only WORK_ORDER/HACCP_RECORD/STOCK_MOVEMENT; no UI). conditionNote hard-coded null in UI. Variance only as outstanding/over-delivery. |
| PUR-004 | Three-way match | MET | engine/invoice-matching.ts used by finance-tabs.tsx; invoice-matching.test.ts (price within abs/pct tolerance, invoiced > ordered, > received, none received, duplicate, header vs lines); matching_tolerances seeded (04 test). | - |
| PUR-005 | Auto-reorder drafts | PARTIAL | engine/inventory.ts parStatus/suggestions + inventory.test.ts; pages/purchasing.tsx ~758-777 drafts shortfall to par for out/reorder items, grouped by supplier. | MOQ (product_suppliers.minimum_order_qty) and pack size not applied to quantities; par is per product (no location). |
| PUR-006 | RFQ and comparison grid | PARTIAL | 0032 rfqs/quotes/rfq_awards; finance-tabs.tsx ~1393-1750 comparison grid, award with rationale; awardQuote inserts rfq_awards. | Award does not create a PO; no behavioural test (only expect_guarded in 01_access.sql). |
| PUR-007 | Tax configuration | PARTIAL | 0021 PO line tax_percent + header trigger totals; 0031 tax_rates/category_tax_rates, tax_percent_for(); tests/09 seeds. | UI uses single DEFAULT_TAX_PERCENT (purchasing.tsx 1300); no inclusive/exclusive entry; no test of line tax totals. |
| PUR-008 | AP aging and payment proposal | PARTIAL | 0098/0144 ap_aging, ap_by_supplier; tests/83_owed_by_the_venues_calendar.sql (bucket edges); engine invoiceAgeing + procurement-analytics.test.ts. | No weekly payment proposal. |
| PUR-009 | Spend analysis | PARTIAL | engine/procurement-analytics.ts spendBySupplier + test; finance-tabs.tsx "Committed spend by supplier". | By supplier only; no category or product. |

## inventory
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| INV-001 | Stock movement ledger | PARTIAL | 0016 stock_movements, only select+insert granted; tests/01_access.sql:65 UPDATE privilege false; 63_privilege_boundary lists it; product_stock view = sum. | Enforced by privileges, not a trigger. Balance view is current on-hand per product, not a running balance per movement; DELETE not explicitly asserted in 01. |
| INV-002 | Stock counts offline | PARTIAL | 0091 count sessions; tests/33_stocktake.sql (freeze, blank not zero, no self-approval, posting); engine/count-sheet.ts + test (blind sheet never prints expected); pages/stocktake.tsx. | No offline mode or sync (no service worker/IndexedDB); "guided" mode not evidenced. |
| INV-003 | Waste logging | PARTIAL | pages/inventory.tsx WASTE_REASONS select, record waste dialog; unit_cost captured on movement (0016); inventory.test.ts "values waste at what it cost when it happened". | No photo capture (media supports STOCK_MOVEMENT in 0059 but no UI); reasons are a hard-coded list, not codes table; "current price" vs captured price not tested end to end. |
| INV-004 | Par levels and reorder points | PARTIAL | products.par_level/reorder_point (0016); engine/inventory.ts parStatus + inventory.test.ts "par status". | Product-level only: no per-location or per-weekday par. |
| INV-005 | Transfers | PARTIAL | 0096 transfer_stock() two movements sharing transfer_id; tests/38_stock_locations.sql ("a transfer is two movements or none", refusals). | No request/approve workflow, no in-transit state; transfer is immediate. |
| INV-006 | Theoretical vs actual | PARTIAL | 0092/0097 food_cost_variance view; tests/34 ("theoretical against actual") and 39_variance_caveats; data/food-cost.ts, pages/food-cost.tsx. | No drill-down from a product row (no click/detail in food-cost.tsx). |
| INV-007 | Valuation report | PARTIAL | engine stockValue + inventory.test.ts "values stock at the current price", pages/inventory.tsx tile. | No as-of-date valuation (current only). |

## production
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| PRO-001 | Prep list generator | PARTIAL | engine/production.ts + production.test.ts (explode covers, nets off shelf, whole batches, deepest first); pages/production.tsx; 0060/0130 records. | Covers are typed by hand; no link to sales forecast (0107/forecast panel) or menu mix. |
| PRO-002 | Station tablet view | MISSING | pages/production.tsx has only a print tick-box ("PRO-FUNC-001 AC6"). | No station view, no check-off state, no offline. |
| PRO-003 | Batch scheduling | MISSING | grep schedule/shelf-life/conflict in production.tsx and engine/production.ts: none. | Scheduling, shelf-life awareness, conflict warning. |
| PRO-004 | Yield variance | PARTIAL | production_records quantity_made derived from batch yield (0060, tests/08); engine/production-records.ts + test "reading a variance" (ingredient usage vs expected, tolerance); tests/69 planned vs made. | "Actual yield" is never captured (made = batches x yield); variance is ingredient consumption, not output yield. |
| PRO-005 | KDS event interface | MISSING | grep kds / order event in src, migrations: none. | Order event definitions/types. |

## haccp
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| HAC-001 | Points and equipment | PARTIAL | 0035/0039 24 seeded forms with fields+limits, seed_haccp_forms; engine/haccp-import.ts + test (upload/update template by code, limits); tests/09 (every venue seeded). | No equipment entity; limits per venue parameter, not per country template; no test of in-app edit. |
| HAC-002 | Task scheduler | PARTIAL | haccp_outstanding view (frequency, days_since) 0035/0039; hygiene_by_unit 0072 + tests/19 (overdue per department). | No shift-time based generation; haccp_outstanding itself has no test. |
| HAC-003 | Readings and pass-fail | MET after 0156 (was MET with caveat) | engine/haccp-import.ts checkFieldLimits + unit tests; pages/hygiene.tsx computes breach on save; 0035 enforce_haccp_breach trigger; tests/30 (record_my_check breach decided in DB, refused without corrective action), tests/42 (cooling). | Caveat: back-office insert takes client-computed breach flag; DB enforces corrective action only. |
| HAC-004 | Corrective action verification | PARTIAL | verified_by_email/verified_at, verifyHaccpRecord (data/operations.ts:458), Verify button hygiene.tsx. | No verifier != recorder check (no trigger); not tested. |
| HAC-005 | Cooling log | PARTIAL | 0100 cooling logs/readings with computed breach; tests/42 (stage ok, overrun by clock = breach, cannot close without action). | No UI at all (grep cooling in apps/web/src: nothing); no timers/prompts. |
| HAC-006 | Severity alerts | PARTIAL | 0072 raise_request_for_breach creates a HIGH request; tests/19 ("at high priority"). | No critical/high/medium/low levels or routing. |
| HAC-007 | Branded HACCP forms | MISSING | Logo infra exists (0128, venue-logo.tsx, used on recipe/collection/report prints; tests/67). | No HACCP log sheet or corrective action form print/export. |
| HAC-008 | Compliance report | MISSING | Only hygiene_by_unit overdue list (0072). | No compliance percent by period and location. |

## daily-logs
Nothing named daily_logs/daily_log_periods/location_events exists in migrations or src (grep). Adjacent but not equivalent: shift handover (0071, tests/18_handover.sql, pages/handover.tsx); sales pace vs forecast (0142, tests/81).
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| LOG-001 | Audit and reuse map | MISSING | No report in docs/ (only the ticket and TRACKER). | The report. |
| LOG-002 | Schema and RLS | MISSING | No daily_logs tables/policies/tests. | All. |
| LOG-003 | Today's log screen | MISSING | No page. | All. |
| LOG-004 | Pull data | MISSING | No snapshot tables; no weather adapter. | All. |
| LOG-005 | Events | MISSING | No location_events. | All. |
| LOG-006 | Submit and addenda | MISSING | Handover publish is a different feature. | All. |
| LOG-007 | Share and PDF | MISSING | none | All. |
| LOG-008 | History and compare | MISSING | none | All. |
| LOG-009 | Flash report feed | MISSING | grep flash: none. | All. |


Read-only audit of the repository. Playwright specs in apps/web/tests are generic smoke tests (page renders, tabs open, a11y); none exercises a specific ticket behaviour, so no ticket counts a Playwright test as proof. Proof is unit tests (apps/web/src/**/*.test.ts) and DB suites (supabase/tests/NN_*.sql).

## people
| Ticket ID | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| PPL-001 | Staff records and documents | PARTIAL | Cert expiry: engine/people.ts:266 lapsingCertifications, unit test people.test.ts "lapsing certificates"; banner pages/people.tsx:520. Restricted fields: employee_private (0023:116), DB tests 23_exposure, 29_rechecks:132, 66 (audit without values). | Alert is only an on-screen banner; no notification raised for CERTIFICATE_EXPIRING (enum value exists, never raised). staff_documents (0041) have no expiry. No test of the banner/UI. |
| PPL-002 | Roster grid | PARTIAL | Publish per shift: rota-tabs.tsx:246-338; draft/publish rules tested 05_people.sql, 43_rota_patterns.sql (generate_rota_week drafts, swaps, availability). Swap/open-shift notify: 0148 + 87 test. | No drag and drop (no onDrag/draggable anywhere). No copy-week (only pattern generation). No notify on publish (notify only on swap/open shift taken). No grid test. |
| PPL-003 | Roster rule checks | PARTIAL | engine/scheduling.ts checkSchedule (overlap, 11h rest, 6h break, 24h weekly rest, 48h week) with scheduling.test.ts ("daily rest", "weekly limits", "reports an overlap"). Certificates enforced by DB trigger, tested 05_people.sql:18,27 ("cannot roster somebody into a role they are not certified for"). | "Skills" are not checked in the roster (competencies exist only in development-tabs, not wired to shifts). Rest/hours are warnings only, and are not tested at the DB. |
| PPL-004 | Clock-in kiosk and mobile | PARTIAL | Geofence: 0041 venue_geofences + enforce_geofence trigger, outside_geofence flag; portal clock-in (pages/portal.tsx:159); Administration geofence editor. time_entries source enum includes 'KIOSK' (0026:31). | No PIN, no photo capture, no kiosk screen. Geofence trigger has NO test (rg geofence in supabase/tests = 0 hits). |
| PPL-005 | Leave and holidays | PARTIAL | Balances: engine/leave-balance.test.ts (carry-in, pending, half days), 0112 + 53_leave_carryover.sql. Approval: 05_people.sql:50-69 (approved leave must record decider; rota refuses approved-leave staff). public_holidays table (0053) used by forecast (49 test). | No Bali public holiday data (only a comment citing Nyepi in 0053:38; no seed). No test of holiday table CRUD or UI. |
| PPL-006 | Timesheet approval | PARTIAL | Variance view: rota-tabs.tsx:355 shiftVariance, scheduling.test.ts "scheduled against actual". Time corrections table (0026) and approved corrections applied via time_entries_effective (0114), test 55_payroll_export.sql:49-90. | No timesheet-period approve-and-lock. Payroll run lock (0114) is the only lock and works on a pay period, not a timesheet approval. |
| PPL-007 | Payroll export | PARTIAL | 0114 payroll_runs/payroll_lines, cannot pay twice, supersede with reason; 55_payroll_export.sql (period overlap refused, who may run); CSV: components/people/payroll-panel.tsx:95-110. | Lines hold only hours, rate, gross: no ordinary/overtime/night/holiday split. No CSV unit test. |
| PPL-008 | Training and certificates | PARTIAL | 0034 training_courses/assignments/quiz_attempts; trigger issue_certificate_on_completion (0034:78) sets expires_on from valid_months; mark_quiz_attempt tested in 29_rechecks.sql:126 and 65_marking_a_written_answer.sql. | The certificate-issuing trigger and expiry computation have no test (no test inserts a completed assignment and reads employee_certifications). No UI test. |
| PPL-009 | Branded payslip and roster PDFs | MISSING | Only venue logo/branding exists (0128, data/branding.ts) and a PAYSLIP staff-document kind (0041:86). | No payslip or roster PDF generation anywhere under components/people or pages/people.tsx. |

## housekeeping
| Ticket ID | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| HSK-001 | Extract requirements | MISSING | docs/modules/housekeeping/SPEC.md still says "status: not-started" and "Requirements to be extracted from Gap Brief Part 2 into this SPEC"; git log shows only the initial module-spec commit touched it. | SPEC not completed from the Gap Brief or reviewed (the module itself was built via 0056 without updating it). |
| HSK-002 | Room status board | PARTIAL | pages/housekeeping.tsx board (housekeeping_board view, state chips, 0056); state rules tested 03_housekeeping.sql, 86_only_an_inspection_releases_a_room.sql, 71. | No user-facing filters (only derived worklists, no filter control). No offline support at all (no service worker/IndexedDB in apps/web). |
| HSK-003 | Cleaning tasks | PARTIAL | housekeeping_tasks (0056:159) with assignment, capacity rule, tested 03_housekeeping.sql "who may be given a room", 71. | Uses its own housekeeping_tasks table, not a shared tasks engine (the spec says "no second task engine"; no shared tasks table exists). |
| HSK-004 | Inspection checklists | PARTIAL | housekeeping_inspections (0056:209): pass/fail, score, findings required on fail; failed inspection returns room to DIRTY/task REJECTED (86 test: "a failed inspection sends it back"). | No inspection template and no template versions (generic checklist_forms 0102 not connected to housekeeping). A failure re-queues the same task rather than creating a new task. |
| HSK-005 | Productivity KPI | PARTIAL | housekeeping_workload view (0056:703) has rooms_finished and minutes_worked; housekeeping_report (0132) gives actual/standard minutes; tested 71_the_rooms_nobody_checked.sql:196-201. METRICS.md s13 points to the workload view. | No rooms-per-attendant-hour figure computed or shown in Insights/Reports; the ratio is never calculated or tested. |

## insights-reporting
| Ticket ID | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| INS-001 | Metrics layer and METRICS.md | PARTIAL | docs/METRICS.md (644 lines, 16 sections: food cost, revenue/labour/profit, payroll, forecast). Views/functions gated by RLS and tested: 23_exposure.sql "no view reads past RLS", 61, 75-81. | METRICS.md says "written against 0001-0114"; it has no entry for later report functions (labour_productivity, sales_by_channel, sales_by_weekday, sales_pace, profit_trend, payroll_report, housekeeping_report, maintenance_report, production_report etc.; grep count 0). |
| INS-002 | sales_lines and CSV import | MET | sales_lines (0018) + pos_item_code (0092); menu_items.pos_item_code unique per menu (0093:90). engine/sales-import.ts pure planner with sales-import.test.ts ("an unmapped code is not a problem", "matches a code whatever case"); preview in pages/sales.tsx:105; DB: 85_a_till_file_is_read_once.sql, 35_menus.sql. | None found. |
| INS-003 | Theoretical consumption posting | PARTIAL | post_sales_consumption (0092): movements kind USAGE reason 'sales', exploded through nested recipes; 34_sales_consumption.sql:146-160 (one movement per product, on hand falls, cannot post twice). | Modifiers are not included: menu_item_modifiers exist (0093:96, only schema tests in 35_menus.sql:97-111) but no sold-modifier data and no consumption from them. Movement kind is USAGE, not a "sale_consume" type. |
| INS-004 | Role dashboards | PARTIAL | screen_layouts (0143) per-role default + personal override, tested 82_what_each_person_sees_first.sql; unit_overview by grants (0074, 21_overview.sql); dashboard.tsx tiles. | No purpose-built Owner / GM / head chef / HR dashboards; the design is deliberately grant-driven, not role-driven. No HR tile in DASHBOARD_TILES (engine/screen-layout.ts). No shipped role defaults. |
| INS-005 | Daily flash report | PARTIAL | report_schedules (0155): DAILY cadence in venue hours, run_due_report_schedules, CSV with Outlet, Revenue, Covers, Labour cost, Cost of goods, Waste, GP; tests 94_a_report_arrives_on_its_day.sql. scripts/email-adapter.mjs exists. | The email does not carry the report: it carries a REPORT_READY notice ("Open Reports -> Schedules to download it", 0155:346). Email needs provider keys. Only profit and labour report keys; no dedicated flash with sales, covers, labour, waste on one page. No email test. |
| INS-006 | Forecast | MET | 0107 build_sales_forecast: same-weekday average, holidays removed from sample, known_events (add/override); forecast_accuracy; 0142 sales_pace. Tests 49_sales_forecast.sql ("a bank holiday is not a normal Tuesday", "what the average cannot know", "how good it turned out to be"), 81_the_pace_against_the_forecast.sql; UI components/sales/forecast-panel.tsx. | None found. |
| INS-007 | Metric alerts | PARTIAL | Per-org threshold alert exists for supplier price moves: 0094 PRICE_MOVED with venue parameter (default 5), tested 36_supplier_prices.sql:25,73-87. TARGET_FOOD_COST / FOOD_COST_TOLERANCE parameters (0038) flag dishes on screen. | No general metric alert (sales, labour %, waste, food cost) that fires a notification on a threshold. No alert-rule table. |
| INS-008 | Report builder and exports | PARTIAL | components/reports/export-menu.tsx + lib/report-export.ts: CSV, Excel, Word, PDF (print). Scheduling: 0155 (profit, labour only), tested 94. | No report builder. One hand-drawn chart (shared/trend-chart.tsx), not four types. No PNG export. No tests for export. Scheduling is limited to two reports. |
| INS-009 | BI API | MISSING | No Power BI/Tableau/OData/API-key code in apps, supabase or scripts (rg hits only in the ticket file and unrelated key-vault migrations 0088/0089). | Everything. |

## notifications-tasks
| Ticket ID | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| NOT-001 | notify() function | PARTIAL | public.notify (0027:354) writes notifications for a role or a supplier; used by triggers (0094, 0104, 0148, 0155) and exercised indirectly in 36, 46, 87, 94. employee_id column added later (0041:270). | Recipients are role or supplier only: notify() has no user or employee parameter, and there is no duty-manager concept (rg "duty_manager" = 0). No direct test of notify(). execute revoked from authenticated (0123). |
| NOT-002 | Inbox, push, email, digest | PARTIAL | Inbox with unread count: pages/messages.tsx:75-97. Quiet hours + preferences: 0105, 47_notification_preferences.sql, 17_outbox.sql (quiet hours across midnight). Outbox drain + backoff (0070), email adapter scripts/email-adapter.mjs. | No push channel, no digest. Email is "built except the part that emails" (0070:28 says so) and untested end to end. Unread count has no test. |
| NOT-003 | Tasks table and UI | MET | Shared front door: requests table (0066) with owner, respond_by, answeredLate; UI pages/requests.tsx (late banner :111-130); overdue/escalation 16_escalation.sql, 73_the_front_door_and_who_answered.sql; created from alerts: HACCP breach opens a request (0072; 19_hygiene_by_unit.sql:78), checklist failure (0102; 44_checklists.sql:107). | Note: implemented as "requests", not a table named tasks, and requests are intake rather than personal to-dos; judged to satisfy the acceptance text. |
| NOT-004 | My day screen | PARTIAL | Staff portal (pages/portal.tsx tabs: home, inbox, rota, leave, report, checks, rooms); floor.tsx checks (HACCP forms) and rooms; DB tests 30_portal_frontline.sql. | No single "My day" screen; no prep tasks; tasks/requests not shown per person; no unit or e2e test of a combined view. |
| NOT-005 | Checklist builder | PARTIAL | checklist_forms.items jsonb with types yes_no, number, temperature (min/max) and others, 0102; tested 44_checklists.sql ("a form, and a run of it", "answers are judged by the question as it was asked"). | No builder UI (no front-end uses checklist_forms; HACCP templates are CSV import only). Photo and signature are not real item types: they fall in the "else answering is passing" branch with no capture. |
| NOT-006 | Checklist versioning and runs | PARTIAL | form version bumped on edit; checklist_runs.form_version + items_at_the_time snapshot; tested 44_checklists.sql:80-105 ("the finished run still has its three questions", "recorded against version one"); complete refuses gaps (:61). | Score: runs only record a boolean passed (0102:84, passed = failed_count = 0); no numeric score. No UI for runs. |

## documents-sop
| Ticket ID | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| DOC-001 | Document storage and links | PARTIAL | staff_documents + staff-documents bucket with file_path (0041, 0042; PDF and images allowed), tested only for storage access in 29_rechecks.sql:20,77,103. attachments (0059) for photos/video on work orders, HACCP records, stock movements, requests. | No general document store linked to entities; no link/preview feature. No document expiry alerts (certificates and contracts have expiry; documents do not). Staff-document upload has no functional test. |
| DOC-002 | Access control by entity | PARTIAL | Attachments follow the parent: can_see_attachment / can_attach_to (0059:225-260), attachment_parent_section (0067). Tests 07_media.sql:212-232 (no Maintenance access cannot attach), :233-303 (other venue cannot read row, object or count). | Only four parent types and photos/video, not documents. No test that an in-venue member without the parent's section cannot READ; the tests prove venue isolation and write gating. |
| DOC-003 | SOP library | PARTIAL | staff_documents has requires_acknowledgement and staff_document_recipients per-person read tracking (0041:89-140), UI in people/staff-comms-tab.tsx. | No versions, no approval flow, nothing called SOP. No DB test of acknowledgement (rg acknowledg in tests only hits handover/requests). |
| DOC-004 | Offline SOPs | MISSING | apps/ios contains only README.md; no service worker or offline cache in apps/web. | Everything. |

## incidents-comms
| Ticket ID | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| INC-001 | Pre-shift briefings | PARTIAL | Closest feature is handovers (0071): one per department per day per service, acknowledgement by a different person; pages/handover.tsx; tests 18_handover.sql, 74. | Not a pre-shift briefing; keyed by business unit, not location; not shown on a My day/portal screen (no handover reference in portal). |
| INC-002 | Comments and mentions | MISSING | No comments or mentions table, trigger or UI (rg "mention", "comment_thread" returns nothing relevant). | Everything. |
| INC-003 | Incident log | PARTIAL | incidents table (0104:41): kind, severity, status, owner_employee_id, allergens, guest fields; serious ones notify (0104:129); DB tests 46_incidents.sql. | No UI (nothing under apps/web/src references incidents). Photos not possible: attachment_parent enum has no INCIDENT value. |
| INC-004 | Restricted visibility and close-out | PARTIAL | Read policy by kind (0104:172-181): Hygiene or Admin read, health kinds need People; tested 46_incidents.sql:74-120 ("and does not read an injury, which is health data"); close needs action + owner (:46). | Close-out does not use the approval engine (no approval_events). No UI. |

## integrations-hub
| Ticket ID | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| INT-001 | Adapter interface and run log | PARTIAL | Outbox adapters: message_deliveries with claim-before-send, 5 attempts with backoff then FAILED (0070), retry once (0152); tested 17_outbox.sql, 91_a_failed_message_is_seen_and_retried.sql; till files read once (0146, 85); integration_status (0154, 93 test). | No adapter interface or contract tests; no integration_runs log; no idempotency keys (dedupe is by delivery claim and file hash, not a key). Adapters are scripts (whatsapp-adapter.mjs, email-adapter.mjs) with no tests. |
| INT-002 | Webhook emitter | MISSING | No webhook table, signing (no hmac in supabase/ or scripts/) or events for PO approved, GRN posted or stock below reorder. | Everything. |
| INT-003 | Simphony adapter | MISSING | docs/POS_IMPORT_CONTRACT.md states "Scope today: files only... No live POS adapter exists"; Simphony appears only in docs and dashboard plan text. | Adapter, mock server, tests. |
| INT-004 | Accounting CSV journal | MET | 0145: ledger_accounts, account_mappings (config), invoice_posting_lines, accounting_exports/items, accounting_export_journal; UI purchasing/accounting-tab.tsx:256 CSV download; tests 84_every_line_knows_its_account.sql (unmapped refused, journal balances 1160000=1160000, same invoice not exported twice, retry after FAILED). | Scope note: covers approved supplier invoices only; takings, payroll and GRN are not journaled. |
| INT-005 | Xero and QuickBooks adapters | MISSING | Only mentioned as AWAITING_PROVIDER in 0154; no OAuth or push code. | Everything. |
| INT-006 | WhatsApp supplier orders | PARTIAL | scripts/whatsapp-adapter.mjs sends a template message (:117-130, default ccos_notification); an order is sent only once approved and only once, 0151 + 90_an_order_is_sent_once_approved.sql; failed sends retried (0152). | No consent/opt-in rules. The adapter script has no tests or mock server. Template is a generic notification, not a PO-specific template. |
| INT-007 | SevenRooms adapter | MISSING | docs/SEVENROOMS.md is a partnership research note only; code mention is AWAITING_PROVIDER in 0154. | Adapter, covers/bookings into the forecast. |
| INT-008 | Weather and events adapters | MISSING | Events are entered by hand in known_events (0107); no weather code or provider interface. | Provider interface, weather/events adapters, failure tolerance. |
| INT-009 | MCP server | MISSING | No MCP server anywhere (only supabase/functions/ai-proxy for the AI key). | Everything. |


## ai
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| AI-001 | Workbook import tool | PARTIAL | CSV planners with preview and per-line problems: apps/web/src/engine/recipe-import.ts (planRecipeImport), price-import.ts, haccp-import.ts, count-sheet.ts; dialogs components/recipes/recipe-import-dialog.tsx, products/price-import-dialog.tsx. Tests recipe-import.test.ts, price-import.test.ts, haccp-import.test.ts. | No .xlsx/workbook parsing (CSV only; COGS workbook is out of scope per AGENTS.md); no import_batches table; no rollback of an applied import (sample-data-card says "cannot be undone"); no consolidated validation dashboard. |
| AI-002 | Provider abstraction | PARTIAL | AiProvider interface engine/ai/types.ts; gemini/openai-compatible/anthropic adapters engine/ai/providers.ts; ai.test.ts "providers" block. Usage: migration 0115 ai_usage ledger + claim_ai_call/record_ai_usage, edge fn supabase/functions/ai-proxy/index.ts, DB test supabase/tests/56_platform_ai_key.sql. | No fallback to a second provider (grep "fallback" empty in engine/ai, ai-store). Usage tracking only on the PLATFORM key path; own-key calls (browser to provider) record nothing. |
| AI-003 | Photo and PDF import | PARTIAL | recipeParseRequest(source, images?) in engine/ai/tasks.ts; review/preview screen via recipe-import-dialog.tsx (plan, concerns from extractionConcerns, recipe-rows.test.ts). Assistant accepts photos (components/ai/assistant.tsx). | Import dialog is text-only (accept=".csv,text/csv" + paste box; never passes images); no PDF handling anywhere; no per-field confidence (only list of concern strings). |
| AI-004 | Text and URL import | PARTIAL | Text paste -> AI -> same planner (recipe-import-dialog.tsx readWritten; ai.test.ts "recipe parsing"; recipe-rows.test.ts). | No URL fetch/import; no schema.org / JSON-LD parsing first (grep schema.org/ld+json empty); AI is the only path. |
| AI-005 | Assistant core | PARTIAL | components/ai/assistant.tsx; page-context prompt assistRequest in engine/ai/tasks.ts; safety guard engine/ai/safety.ts; ai.test.ts "the assistant prompt", "refused claims". | Assistant only knows a static description of the current page; no retrieval of venue data, so no answers drawn from permissioned records and no links to records; no permission-aware test. |
| AI-006 | Substitution and cost suggestions | MISSING | No substitution/cost-impact logic in engine/ai (grep "substitut" only matches guard text and unrelated placeholders). | Everything: suggestion engine, cost and nutrition impact display. |
| AI-007 | AI audit | PARTIAL | ai_usage append-only (0115; triggers zz_ai_usage_append_only; requested_by_email column); test 56 "ledger is append-only". 0126 general edit ledger covers field edits only. | Only platform-key calls logged; own-key calls (default path) and AI-proposed imports/actions are not logged; stores email, not a user id; no log of what action the human accepted. |

## branding-documents
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| BRD-001 | HospitalityMark component | MISSING | grep HospitalityMark across apps/packages/supabase: no hits. Sidebar/login use text "CulinaryCore" (app-sidebar.tsx:155, login.tsx:62). | Component, 16-48 px sizes, tests. |
| BRD-002 | Sidebar venue block | MISSING | app-sidebar.tsx shows static "CulinaryCore"; no "Powered by"; VenueLogo (components/shared/venue-logo.tsx) is used on print sheets only. | Venue slot/name/Powered by block; permissioned upload in sidebar (upload exists only in settings/venue-logo-card.tsx). |
| BRD-003 | venue_branding schema and bucket | PARTIAL | Migration 0128: organizations.logo_path + private `branding` bucket (512KB, png/jpeg/webp) + storage policies; DB test supabase/tests/67_a_venue_puts_its_own_name_on_it.sql (admin-only write, cross-org refused, member read, column rule). | No venue_branding table (a single column instead); no recorded STOP/approval; no test for mime/size limits; no name/colour fields. |
| BRD-004 | Logo upload and sanitising | PARTIAL | data/branding.ts uploadLogo: type allow-list (SVG not accepted) and 512KB check; bucket allowed_mime_types in 0128; UI settings/venue-logo-card.tsx. SVG is rejected rather than sanitised (0128 decision 3). | No unit or DB test for the type/size rejection (test 67 only covers RLS); no content sniffing (client checks file.type only). |
| BRD-005 | Document shell | PARTIAL | Ad hoc print HTML: lib/recipe-sheet.ts (header/footer/@page margin), pages/collection-print-page.tsx, lib/report-export.ts pdf via window.print. | No shared document shell; no page numbering, page-size option, RTL, greyscale mode; no tests. |
| BRD-006 | Recipe card templates | PARTIAL | pages/recipes/recipe-print-page.tsx + components/recipes/recipe-sheet.tsx (one layout incl. cost section). | No separate kitchen vs manager variants; no tests. |
| BRD-007 | Operational forms | PARTIAL | Prep/pull list print in pages/production.tsx; count sheet CSV (engine/count-sheet.ts, count-sheet.test.ts); label print pages/label-print-page.tsx. | No printable HACCP form, waste log or branded count sheet document; no tests for printed forms. |
| BRD-008 | Commercial documents | PARTIAL | Report export csv/xlsx/docx/pdf (lib/report-export.ts, reports/export-menu.tsx). | No PO, GRN or invoice document templates; no branded report pack; no tests. |
| BRD-009 | Payslip and roster PDFs | MISSING | "PAYSLIP" exists only as a portal message category (data/people.ts:502, pages/portal.tsx:60). | Payslip/roster PDFs, legal entity block, restricted access. |

## ai-verifier
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| VER-001 | Rule-based checks library | MISSING | No verifier engine; docs/modules/ai-verifier has only SPEC/TICKETS. Unrelated sanity checks exist (engine/price-import.ts, production-records.ts). | Library and tests. |
| VER-002 | Flag queue and review UI | MISSING | No flags table/UI (migration and src grep empty). | All. |
| VER-003 | Owner settings | MISSING | none | All. |
| VER-004 | Model runtime spike | MISSING | No on-device model deps (apps/web/package.json), no report. | Spike, latency/size report, licence. |
| VER-005 | Photo checks | MISSING | none | All. |
| VER-006 | Offline queue and sync | MISSING | none (no offline layer, see PLT-007). | All. |
| VER-007 | Privacy notice and staff disclosure | MISSING | grep "privacy" in apps/web/src empty. | Notice, legal review record. |
| VER-008 | Evaluation set and accuracy report | MISSING | none | All. |

## workspace-integrations
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| WSP-001 | Connection model and vault | MISSING | No Google/Microsoft/OAuth code in src, migrations, functions. Nearest: message_channels with has_secret and integration_status (0154, tests/93_every_integration_in_one_place.sql) which is for messaging, not per-user workspace connections. | Connection table, token vault, revoke. |
| WSP-002 | Google Drive picker and links | MISSING | none | All. |
| WSP-003 | Expiring share links | MISSING | none | All. |
| WSP-004 | Calendar event creation | MISSING | none | All. |
| WSP-005 | Free/busy suggestions | MISSING | none | All. |
| WSP-006 | Video link on events | MISSING | none | All. |
| WSP-007 | Meeting request inbox | MISSING | none ("My day" exists in lib/today.ts but has no meeting requests). | All. |
| WSP-008 | Consent gate for people data | MISSING | Recruitment exists (0149, data/recruitment.ts) but no consent gate on interview invites; no calendar feature to gate. | Gate, owner authorisation, test. |

## asset-management
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| AST-001 | Audit existing asset features | MISSING | No audit/reuse-list document found (grep docs for AST-00/"asset audit" only hits SPEC/TICKETS/TRACKER). Underlying features: 0055 assets table, asset_health view, 0131 report. | The written report and reuse list. |
| AST-002 | Unify HACCP equipment with assets | MISSING | No HACCP equipment table in migrations (grep); assets in 0055 not linked to HACCP. | Migration plan, unification, approval STOP. |
| AST-003 | QR tags and labels | MISSING | QR/barcode code is for products only (0113, components/products/barcode-panel.tsx, data/labels.ts); 0055 header says QR deliberately not built. | Asset QR code, label, scan route. |
| AST-004 | Asset documents | MISSING | assets.manual_url text only (0055); media attachments are IMAGE/VIDEO only (0059). | Document/PDF upload, expiry alerts, signed URLs. |
| AST-005 | Calibration schedule | MISSING | maintenance_plans (0055) are generic planned maintenance; no calibration result/failure-to-incident. | Calibration schedule, result record, incident on fail. |
| AST-006 | Warranty and contract alerts | PARTIAL | assets.warranty_until stored and exposed (0055, asset_health view, data/operations.ts:506-549). | No 90/30/7-day alerts, no contract end date, no owner notification; no test. |
| AST-007 | Whole-life cost view | PARTIAL | asset_health view (0055:822) has purchase_cost and parts_cost_year; engine/maintenance.ts gradeAsset repair-or-replace signal; maintenance.test.ts "repair or replace" (4 tests). | No energy cost; only 12-month parts spend, not cumulative lifetime; no dedicated whole-life view. |
| AST-008 | Depreciation schedule export | MISSING | grep depreciat in src and migrations: none. | Straight-line/declining, CSV, tests. |
| AST-009 | Spare parts link | PARTIAL | Work order parts go through requisition chain (0055:308; tests/02_maintenance.sql). | No spare-part stock or reorder from the asset page; parts not linked to the asset record. |
| AST-010 | Disposal and write-off | MISSING | asset_status enum has 'DISPOSED' (0055:123) and views exclude it. | Approval, reason, audit trail, SOD trigger and test. |
| AST-011 | Annual asset audit | MISSING | none | Walk-round checklist, missing/found, variance report. |

## platform-foundation (re-check)
| Ticket | Title | Verdict | Evidence | Missing |
|---|---|---|---|---|
| PLT-004 | App shell | PARTIAL | components/layout/app-sidebar.tsx, command-palette.tsx, app-header.tsx (theme toggle via lib/theme.ts). PROGRESS.md:2436 says app switches to tokens package in PLT-004 (not done). | Not on tokens package; no HospitalityMark/venue block (still "CulinaryCore"); header buttons are icon-sm/size-8 not 44px; no board-A match check; no test for shell or 44px targets. |
| PLT-005 | Sign-in page | PARTIAL | pages/login.tsx has name, email, password; Playwright auth.setup.ts logs in. | No mark; text "CulinaryCore"; no match to Login board; no both-theme visual test for login. |
| PLT-006 | i18n layer | PARTIAL | Home-grown lib/i18n/core.ts + dictionaries.ts with en and id; tests core.test.ts, coverage.test.ts (en/id same keys, placeholders, plurals). | Not react-i18next (not in package.json; core.ts says deliberately "without a library"); no lint rule blocking hard-coded strings (eslint.config.js has none); only some screens translated. |
| PLT-007 | Offline sync ADR and spike | MISSING | No ADR in docs (DECISIONS.md only has an "Offline-first architecture" headline row); no IndexedDB/service-worker/sync code. | ADR, spike, conflict notice. |
| PLT-008 | Capacitor iOS shell | MISSING | No capacitor dependency, no ios folder. | Everything. |
| PLT-009 | Observability | PARTIAL | lib/error-reporting.ts (scrub + last-5 in memory, console), wired in main.tsx and error-boundary.tsx; error-reporting.test.ts. | No error-tracking provider (file says not chosen); no correlation IDs on API calls or Edge Function (ai-proxy has none). |

