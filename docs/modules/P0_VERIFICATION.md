# P0 tickets that looked built: checked against their acceptance

Checked 2026-12-10 against a database rebuilt at 0170 and the app on
`aud/version-store`. A ticket is ticked only when every acceptance line holds.
"Partial" means the feature exists and what is missing is named.

| Ticket | Acceptance | Verdict | What is missing |
|---|---|---|---|
| PRD-001 Product schema and CRUD | Workbook columns; soft delete; RLS tests | Partial | Soft delete is the DISCONTINUED status, which is enough. "All workbook columns" cannot be checked, because the workbook is not to be consulted |
| PRD-004 Status workflow | NEW > Actual; discontinued triggers notices | Partial | The statuses are ACTIVE, INACTIVE, PENDING and DISCONTINUED. Discontinuing a product notifies nobody about the recipes that use it |
| PRD-005 Bulk import | Preview, validation, duplicates; 657-row fixture | Blocked | The import exists with preview and duplicate detection. The 657-row workbook fixture is not in the repo |
| RCP-001 Recipe schema and CRUD | Draft saves; RLS tests | **Met** | Status NEW is the draft. RLS is covered in 102/104, approval in 0160 |
| RCP-002 Ingredient line grid | Autocomplete, drag reorder, groups, optional lines | Partial | Autocomplete exists. Drag reorder, line groups and optional lines do not; recipe_lines has no group or optional column |
| RCP-008 Kitchen and manager PDFs | Branded; with and without cost; QR | Partial | The print sheet exists with and without cost (PR 26). There is no branding (BRD-001) and no QR code |
| RCP-010 Workbook import | 85-recipe fixture within 0.01 / 0.1 % | Blocked | Needs the workbook fixture |
| SRF-001 Sub-recipe editor | Lines, batch yield, live cost per unit | **Met** | Live cost is shown to people with Costs (PR 26) |
| SRF-007 Workbook import | Fixtures within 0.01 | Blocked | Needs the workbook fixture |
| ALG-001 Allergen model | Three states per allergen; custom allergens | Not met | Allergens are a list of names plus one "needs review" flag. There is no "may contain" and no custom allergen. **Data model decision, reported** |
| ALG-002 Inheritance engine | Through sub-recipes with yield; removal rules | Partial | Inheritance exists (engine/allergens). The removal rule "inherited cannot be removed, only supplemented" is not enforced in the database |
| ALG-003 Offline allergen cache | Works offline on iOS | Not met | There is no iOS app. The web app has no offline cache |
| ALG-004 Filter and badges | High-contrast station mode | Partial | The matrix and badges exist. There is no station mode |
| NUT-002 Panel and RDA | Per 100 g and per portion; configurable reference values | Partial | Both views exist. The reference values are fixed |
| CST-001 Cost-engine package | Standalone package, README, example, tests | Not met | The engine is pure code, but it lives in apps/web/src/engine |
| CST-004 Cascade propagation | 1,000 recipes under 10 s; idempotent | Partial | The cascade exists with tests. There is no benchmark |
| CST-010 Release v0.1.0 gate | Secret scan, licence check, fresh history, clean install | Partial | gitleaks runs in CI. There is no licence check. "Fresh history" means rewriting history, which needs your approval |

**Met: 2 of 17.** RCP-001 and SRF-001 are ticked with this commit.
