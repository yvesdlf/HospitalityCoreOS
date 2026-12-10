# Permission model audit (IAM-001)

Taken 2026-12-10 against a database rebuilt from empty at migration 0169
(branch `iam/payroll-isolation`). Nothing in this report was applied; every
finding below is either already fixed in a named PR or listed as open.

## Roles

`org_role`: OWNER, ADMIN, CHEF, VIEWER. An owner holds WRITE on every section
of their own venue, checked per venue (AGENTS.md §1). Staff and suppliers on
the portals are not members of the venue (§7). They reach only rows keyed to
`auth_employee_id()` or `auth_supplier_id()`.

What each role gets when it joins is in `role_section_defaults` (0168). The
matrix is in the SRS, §4.15, USR-FUNC-RBAC-DEFAULTS. Two sections are never
granted by role. Costs is granted by the person's direct superior or an owner
(0165). Pay is granted by an owner (0064). A viewer is capped at READ (0163).

## How the SPEC's permissions map onto what is built

| SPEC permission | As built |
|---|---|
| view_costs | Costs READ (0165/0166) |
| edit_costs | Costs WRITE |
| view_supplier_prices | Costs READ, or Suppliers WRITE (0168) |
| approve_orders | Purchasing WRITE, plus the approval policy rows, plus the no-self-approval triggers |
| view_sales | Revenue READ |
| view_payroll | Pay READ, through `read_pay_rates` / `read_payroll_lines`, each read logged (0169) |
| manage_payroll | Pay WRITE |
| manage_users | Administration WRITE; `set_section_access` needs a reason |
| manage_branding | **Not built.** There is no branding yet (BRD-001) |

## Policies

- 187 tables in `public`. Every one has row-level security on.
- 583 policies. 126 tables carry a `*_section_guard` write trigger.
- 150 tables are listed in `section_read_rules`. 41 of those are marked
  shared, each with its reason. `25_section_reads.sql` refuses a gated table
  whose read policy relies on membership alone.

### Tables not in `section_read_rules`, by kind

**Global reference data** (no `org_id`, readable by anyone signed in, by
design): allergen_declarations, allergen_profiles, allergen_substances,
audited_fields, audited_tables, app_sections, plans, plan_sections,
role_section_defaults, section_read_rules.

**Their own rule, stricter than a section:**
- member_preferences and screen_layouts (own row)
- ai_usage (Administration)
- permission_changes (admin)
- privacy_actions (owner)
- ref_percent_changes (Recipes WRITE)
- field_changes (WRITE on the audited table's section)
- attachments (follows its parent)
- hr_case_participants (follows the case)
- report_schedules and report_runs (creator or admin)
- the pay_reads log (Administration or owner)

**Readable by any member of the venue:**
- organizations and organization_members (who works here; no emails are
  stored on the membership row)
- subscriptions, subscription_packs and ai_allowances (what the venue pays for)
- document_sequences (next document numbers)
- attachment_retention (how long photos are kept)
- board_posts (staff notice board)
- parameter_changes (old and new values of venue parameters, which every
  role can already read)

None of these carry money or personal data beyond what the role already
reads. They are listed here so that a later column added to one of them,
such as a price, is a deliberate decision.

## Findings

| # | Finding | Severity | State |
|---|---|---|---|
| 1 | Every chef was seeded Suppliers WRITE, so everyone read supplier prices | High | Fixed, PR 29 |
| 2 | Individual pay had no read log and no read path for staff | High | Fixed, PR 30 |
| 3 | 0114's `for all` write policy on payroll_lines was a second read route | High | Fixed, PR 30 |
| 4 | A pay read by a member of staff was logged under their own empty sign-up venue | Medium | Fixed before merge, PR 30 |
| 5 | `product_supplier_costs` has no `section_read_rules` row: 0166 changed a row that did not exist, so 25_section_reads does not cover it | Low | **Open.** Its policy is right (0168) and 106 tests it; add the row |
| 6 | Purchase orders, invoices and receipts show unit prices to anyone with Purchasing, which chefs get by role | Medium | **Open.** Needs a decision: a separate price column grant, or Purchasing READ for chefs |
| 7 | Labour-cost figures read rates through `pay_rate_on` and are not logged | Low | **Open**, named in PROGRESS |
| 8 | Existing members keep grants that the new defaults would not give | Info | By decision: lowering live access is the venue's call |

## UI gaps

The database is the control (AGENTS.md §1). These are places where the
screen does not make that control clear.

- The sidebar shows every group to everyone. A cook with no Purchasing access
  sees Purchasing, opens it, and gets an empty page with no reason given.
  The fix is to hide a group whose sections are all NONE, or label it
  "No access".
- 21 of the 29 top-level page files never ask the access store. Their create and
  edit buttons show for a reader, and pressing one returns the database's
  refusal as an error toast. The pages that do ask include People,
  Purchasing, Menus, Sales, Stocktake, Administration and product detail, plus
  every cost figure (PR 26).
- There is no screen for the pay-read log. Owners can only see it through the
  API.
- There is no screen for `role_section_defaults`. Changing a default is a
  database change until Settings gets a card for it.

## Suggested order

1. Add the missing `section_read_rules` row (5). It's small and goes with the
   next migration.
2. Add sidebar and page-level read-only states (UI gaps 1 and 2). This also
   prepares the "Fields shown" setting yves asked for.
3. Decide how purchase prices should be split (6).
4. Add the pay-read log card to Administration.
