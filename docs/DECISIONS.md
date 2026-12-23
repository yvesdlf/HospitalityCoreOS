# Decision Log

Running record of decisions made during planning and development, so context
isn't lost between sessions. Newest entries at the top.

---

### 2026-12-06 — Accounting: export to a ledger, do not become one (P1.1)

- **Decision:** CCOS stays an operations system and exports to the venue's
  accounting package. It does not keep a general ledger, receivables, bank
  reconciliation or a trial balance.
- **Why:**
  - The specification asks for integration, not a ledger:
    - DOC1 §7.2: INT-ACC-001 export purchase data, Should Have;
      INT-ACC-004 chart-of-accounts mapping, Could Have.
    - FIN-FUNC-004: "versioned, idempotent exports; track posting status and
      reconciliation exceptions", Must Have.
  - PLAN.md and COMPETITIVE_ANALYSIS.md already reached the same view: a
    ledger is the largest and least differentiated thing we could build.
- **So, in order:**
  1. AP ageing. It existed (0098) and is now aged by the venue's day (0144).
  2. Account mapping, aligned to USALI as PLAN.md gap 41 asks, so exports
     need no translation.
  3. An export batch that can never post the same invoice twice and records
     what was posted.
  4. One provider adapter (Xero or QuickBooks), chosen by the owner, behind a
     function boundary.
- **Out of scope:** moving money, and holding bank credentials. Invoices stop
  at "approved for payment".

### 2026-07-26 — Working name: CulinaryCoreOS (CCOS)

- Project started from an SRS document that used "CulinaryCore" as a
  placeholder title. Verified it was not derived from the actual restaurant
  data (no occurrence anywhere in the source Excel workbooks).
- Investigated the source workbooks and identified the originating business
  (a restaurant group; named in private notes, not in this public
  repository).
- Decision: the product is being built as a **general-purpose, sellable
  hospitality operating platform**, not a restaurant-specific tool — so the
  name should NOT be tied to the originating venue. The workbook data is the
  origin of the requirements, not the brand.
- Brainstormed alternatives (Mise, Kitchara, Passform, Batchly, Yieldworks,
  GastroCore, KitchenOS, Recipeworks, HospitalityStack, etc.) — see
  `docs/NAMING.md` for the full list and rationale.
- **Final call for now: "CulinaryCoreOS" (CCOS)** — adopted as the working
  name to unblock development. Not treated as final; revisit before trademark
  filing or public launch. Claude has a standing reminder to periodically
  check in on this.

### 2026-07-25 — Stack decisions (inherited from SRS Appendix G)

| Decision | Rationale |
|---|---|
| Supabase as backend | RLS, real-time, open source, reduced ops overhead |
| React + TypeScript frontend | Type safety, ecosystem maturity |
| Offline-first architecture | Kitchen connectivity is unreliable |
| AI abstraction layer | Avoid provider lock-in, support on-device AI |
| Single codebase, multi-platform | Maximize code reuse |
| Capacitor for iOS/iPadOS | Better native API access than PWA |
| Tauri for macOS | Lightweight, Rust-based, better than Electron |
| DECIMAL for financial calculations | Floating point rounding errors unacceptable for money |
| Unlimited ingredient lines | Workbook's 26-line limit was arbitrary |

### 2026-07-25 — Environment / division of labor

- Claude (this chat interface) can research, draft files, and scaffold the
  repo, but has no access to the user's Mac, Xcode, Docker, or Supabase CLI.
- **Claude Code** (terminal/desktop app) is the tool for actually driving
  the local toolchain — git, xcodebuild, docker, supabase — on the user's
  machine.
- This repo is being prepared here and handed off for local development.


## HCOS

- 2026-12-07: HCOS is a port, not a rebuild (yves: "see what the best way"; recommendation accepted). Source: yvesdlf/CulinaryCoreOS at eff248e, copied with fresh history; CulinaryCoreOS stays untouched. Modules are reshaped to docs/modules one ticket at a time. Product strings, package names (`@ccos/shared`) and the `culinarycoreos` package name are left as they are until the rebrand ticket, because a brand change is a stop-and-report item.
- 2026-12-07: Local Supabase ports moved 5432x -> 5532x and project_id to `hospitalitycoreos`, so HCOS commands can never reset the CulinaryCoreOS database.
- 2026-12-07: Design tokens (PLT-003) live in packages/tokens and follow the Design Bible's Midnight Atelier and Paper values, with four contrast-forced deviations flagged for design review: midnight text-muted #8290a5 -> #8f9bae; paper text-muted #77849a -> #5e687a; paper ai-accent #8f661d -> #88611c; Paper module and status colours (absent from the Bible) are the Midnight hues darkened to pass 4.5:1. The inherited CulinaryCoreOS styles are not yet switched over; that is part of PLT-004 (app shell).
- 2026-12-07: IAM-003 (yves): who may see and edit costs is decided by the person's direct superior in the hierarchy. Implemented as a Costs section whose grant may be written only by the member whose employee record the person's employee record reports to (employees.manager_id), or by an owner; an administrator who is neither is refused, and joining a venue grants it to nobody. Whoever edits employees.manager_id (the People section) therefore decides who may grant. The rule covers Costs only; every other section is still granted from Administration.
- 2026-12-07: IAM-003: costs are computed in the browser, so a save by somebody without Costs would send zeros. The database drops figures from such a save and marks the dish needs_recost rather than refusing the save or writing the zeros. A selling price stays on the recipe; waste, inflation and tax percentages stay too. A supplier's pack price on a product link is readable and writable with Suppliers or Costs, because it is a copy of the supplier price ledger, which is a Suppliers table.
- 2026-12-10: ALG-001 (yves: "yes for the allergens"). An allergen on a product is in one of three declared states: contains, may contain (traces) or free from; not listed is "not declared", which is not a claim. The existing lists became "contains"; nothing became "free from". Stored as three code arrays on the product (`allergens` keeps its meaning, so every existing reader stays right), not a new table, because every reader already takes an array. A free-from claim is refused while the product's allergens still need review, and a code in two states is refused. Recipes and sub-recipes inherit "may contain" from their lines, minus anything they contain; free-from is never inherited. Venues add their own allergens in `custom_allergens`, whose codes may not shadow a regulatory one.
- 2026-12-11: VER-007 (yves: "i have read the staff policy and agree to proceed ... this should not be limited to Bahasa Indonesia or constrained to the indo market"). The automatic checks notice names no country; legal review is per country. Defaults taken where yves did not choose: staff data is never used to train the model (no consent asked); staff acknowledge with the date kept; who to ask is written in by the sender, and the notice cannot be sent without it.
- 2026-12-11: RCP-002 (yves: "keep recipe labels, remove optional lines"). A group is a label on the line (recipe_lines/sub_recipe_lines.group_label, 0173), shown as a heading with a subtotal where the label changes. There are no optional lines: every line is costed, so subtotals add up to the card's total.
- 2026-12-12: ALG-002. The database works out what a recipe or preparation contains from its lines at commit (0175): anything a line brings in is added, so a product change reaches every dish however it was made; removing an inherited allergen is refused, naming the ingredient; anything a person declared beyond the ingredients is not refused if removed, and today the screen's next re-cost removes it (gap below, waiting on a decision about storing declared allergens). A product losing an allergen does not strip it from dishes until they are re-saved: over-declaring is the safe error. No new column: "supplemented" is whatever is on the card beyond what the lines bring.
- 2026-12-12: ALG-002, declared allergens (yves: "dish should keep its own allergen which is auto populated from product level and can be modified by chef if needed"). Dishes and preparations keep a second list, declared_allergens (0178); the card's list is always the ingredients' allergens plus the declared ones. Read as: a chef can add allergens and remove their own, but not take off one an ingredient brings (still refused, 1169/2011 Art 21); that is changed at the ingredient. Existing cards were backfilled: anything beyond what the lines bring became declared. Custom (venue-defined) allergens are not yet offered in the picker; the column accepts them.
- 2026-12-12: NUT-002, per-venue nutrition reference (yves: yes). A column on organizations with a check against the two sets the app has figures for, rather than a table: a code with no figures would leave a panel with nothing to divide by. Adding a set means adding its figures in engine/nutrition-reference.ts and widening the check together.
- 2026-12-12: WSP-008 (yves: yes to recording the sign-off). Owner only, not administrators, because the spec's hard limit says owner. Two kinds, candidates and staff, signed separately. A sign-off is a record: withdrawn by a second stamp on the same row, never edited or deleted; signing again after a withdrawal is a new row. The gate is a function rather than a check on a table, because no invite table exists yet; WSP-004's ticket now says it must call it.
- 2026-12-12: AST gaps (yves: "proceed with the best solution"). Cost: same shape as 0166, a separate table behind Costs, not a column mask, because row security is per row and the rest of the asset must stay readable to Maintenance. Disposal: refuse delete when anything refers to the asset, as 0176 did for products; Disposed is the archive state that already existed. A second person approving a disposal is not built yet; it needs its own approval flow, and is left as an open item in AUDIT.md.
- 2026-12-12: AI-001 undo (yves: "proceed with the best solution"). Undo removes only records exactly as the import left it (a fingerprint of the row and its lines or price), never somebody's later work, and relies on the catalogue's own refusals (0176, 0177, foreign keys) for anything now in use. Runs as the caller, so it deletes nothing the caller could not delete by hand. Once only; an attempt in which every delete is refused is rolled back rather than spending the undo. Fingerprints are unreadable, because a hash of a row with a price in it lets somebody without Costs test guesses at the price.
- 2026-12-12: Fields shown (yves, 10 December: hide unneeded fields; display only; allergens from lists only). Scoped to the three catalogue lists for now, per venue and not per role: forms and detail pages keep every field, because a hidden required field would block saving and a hidden optional one would be filled by nobody. Per role, and forms, can follow if wanted.

## 2026-12-13 HACCP breach severity (HAC-006)

Decided on yves's behalf (they asked for the build to continue without approvals).

- **Grades:** LOW, MEDIUM, HIGH, CRITICAL. A breach takes the grade of its sheet. A CCP sheet starts CRITICAL, any other sheet MEDIUM, and the venue can change either per sheet. A cooling breach, or a cooling stage that passes its deadline unread, is always CRITICAL, because cooling is a CCP in every plan.
- **Who is told:** CRITICAL and HIGH go to the managers (owners and admins), MEDIUM to the chefs, and LOW stays on the record only. The venue can change these routes, but CRITICAL can never be set to nobody.
- **The duty manager is the ADMIN audience for now.** There is no rota-aware "who is on shift now" yet. A critical breach told to every manager is better than one told to somebody we guessed.
- **Existing breaches:** these took their sheet's grade on the day 0189 ran.

## 2026-12-13 HACCP points, equipment and country limits (HAC-001)

Decided on yves's behalf.

- **The equipment register is the maintenance asset register.** A monitoring point names an asset. The spec's `haccp_equipment` is not a second table, because two registers of the same fridges would drift apart.
- **Country default limits (the spec's open decision):** templates for EU, GB and US, each citing its source. A venue in any other country starts from the EU template. GB's chiller limit is the legal 8 °C, and the note says the FSA recommends 5 °C. The EU defaults are common national guidance, because 852/2004 sets no figures.
- **Adopting is deliberate, not automatic on sign-up.** It adds only the kinds the venue doesn't already have, and never overwrites a limit the venue set.

## 2026-12-13 HACCP tasks and shifts (HAC-002)

Decided on yves's behalf.

- **Shifts for checks are their own short list (`haccp_shifts`), not the rota's shift templates.** The rota says who works and when. The checks need "Morning" and "Evening", and the demo venue has no rota templates at all. Every venue starts with Morning 06:00–15:00 and Evening 15:00–23:00.
- **Tasks are stored as a ledger, not computed.** A missed check can't be deleted. If a sheet's frequency changes later, the tasks it already had stay as they were.
- **Weekly and longer tasks are dated from the first day of their period and are due when the period ends.** Weeks run Monday to Sunday.
- **A record names its shift.** A record that names no shift completes the earliest open shift that day. One naming a shift that doesn't exist completes nothing.

## 2026-12-13 Allergen matrix PDF (ALG-005)

Decided on yves's behalf.

- **The PDF is the browser's "save as PDF" from the print stylesheet,** as for reports and recipe sheets. Using one renderer means no second layout that can drift from the screen, and no new dependency.
- **The printed matrix shows the dishes on the menu (ACTUAL and UPDATE) by default.** "All dishes" is a choice on screen.
- **"May contain" is shown in its own way and is never merged into "contains"** (1169/2011 Art 36: precautionary information is voluntary and separate).
- **Branding waits for the branding module, which is on hold.** The sheet carries the venue's name only.

## 2026-12-13: calibration defaults and the failure incident (AST-005). Decided on yves's behalf

- **Defaults:** monthly, 1 °C tolerance, ice-point method. This follows the FSA's Safer Food Better Business probe check (iced water −1 to +1 °C, boiling 99 to 101 °C). A venue can change each plan.
- **Severity:** a failed check raises a SERIOUS incident, not a moderate one, because every HACCP reading taken with that probe since its last pass is in doubt. SERIOUS also notifies the administrators.
- **Incident kind:** OTHER, so the incident list's kinds don't change. The summary starts "Calibration failed:".
- **Who can raise it:** the database raises the incident, not the person recording the check. A technician with maintenance access but no hygiene access still triggers it.
- **The asset's status is not changed automatically.** The incident says to take the asset out of use, and a person decides.

## 2026-12-13: asset documents (AST-004). Decided on yves's behalf

- **Documents are never deleted.** Last year's certificate proves the asset was covered last year. Only the title, kind and expiry date can be corrected.
- **Renewals.** A renewal is uploaded alongside the old document. The expiry chase only follows the latest expiry of each kind on each asset.
- **Who is told.** Expiry notices go to the duty manager (ADMIN), because renewing means booking a contractor. Warranty and contract notices go to the owner (AST-006), as that ticket says.
- **Links.** Each link is signed for five minutes against the viewer's own session.

## 2026-12-13: revert is "bring back into the editor", not a one-click rewrite (AUD-004). Decided on yves's behalf

- **How it works:** a revert loads the old version into the editor. The person reviews it and presses Save, and that save becomes the next version.
- **Same rules as any edit:** the save goes through the normal checks (who can edit, the stale-edit lock, the approval workflow for a dish on the menu). A server-side revert function would have needed all of those rules rebuilt.
- **Not brought back:**
  - Status, because putting a dish on or taking it off the menu has its own approval.
  - Costs, because they aren't stored in versions (0166). Ingredient lines are re-costed at today's prices.

## 2026-12-13: shape of the daily log (LOG-001). Decided on yves's behalf

- **One per venue per day, not per department.** Business units are departments, and each department is a section of the log.
- **Events:** `known_events` (the forecast's events) is the spec's `location_events`. A second table would let the log and the forecast disagree.
- **Handovers are shown in the log, not copied into it.**
- **Permissions:** a new `DAILY_LOG` section, plus REVENUE read on sales rows enforced in RLS. Not under HANDOVER, because the log carries a manager's notes about staff and guests.
- **Weather:** typed by hand until a provider's commercial licence is checked under INT-008. That choice is left open because it is a licence question, not a technical one.

## 2026-12-13: daily log data model applied before sign-off (LOG-002). Decided on yves's behalf

- **Why it went ahead:** the spec says to stop for approval of the data model. yves's later standing instruction was to keep building without approvals.
- **Reviewable on its own:** it is applied locally only, in its own PR (0199), so it can be reviewed separately.
- **What would change if the model is rejected:** 0199, plus the thin LOG-003 to LOG-007 layers on top of it.
- **Choices worth a second look:**
  - DAILY_LOG is seeded by role, so a VIEWER can read the log.
  - Pulls can be deleted while the log is a draft.
  - A follow-up may point at nothing, as a plain note.

## 2026-12-13 — The shared daily log's email carries no sales and no single outlet's notes (LOG-007)

Decided on yves's behalf, while they were away.

Sharing a submitted log raises one notification, DAILY_LOG_SHARED. The app shows it to everyone who may read the daily log, and the outbox emails it wherever the venue has an email channel switched on. An email channel has a single address, and the database can't tell whether the person reading that inbox may see Revenue. The in-app notice is gated by DAILY_LOG alone. So the digest leaves out the sales figure, and leaves out notes written for a single outlet, since 0199 hides those from readers scoped to another outlet. It counts the outlet notes and says sales are on the log. The print/PDF sheet is drawn in the reader's browser under their own row security, so it shows exactly what that person may see. Only a submitted log can be shared, so what was sent doesn't change afterwards.

## 2026-12-13 — The verifier's first checks, and what "range" means (VER-001)

Decided on yves's behalf, while they were away. This answers the spec's open question "which checks ship first", which recommends HACCP and counts.

Seven rule checks, all needing no model and no connection:
- a temperature no kitchen probe reads;
- readings identical to another record of the same check, completed moments apart;
- a record completed before the day it covers;
- a record completed long after it was due;
- a cooling curve that warms up or whose times run backwards;
- a count many times more, or less, than expected;
- the same product counted twice in one place with different answers.

"Range" is about believability, not limits. A reading outside a point's limits is already a breach with a corrective action (0035) and an alert by severity (HAC-006). A second flag for it would only teach supervisors to dismiss the queue.

Every check starts switched off, because VER-007's per-country legal review comes first. The rules carry a version (`rules-1`), which is stored on every flag as its "model version". Model choice and runtime (the spec's other open question) stay open until VER-004.

## 2026-12-13 — The verifier's data model, and who decides a flag (VER-002, VER-003)

Decided on yves's behalf, while they were away. The spec says a data model is yves's to sign off, so the tickets are marked "awaiting sign-off", as LOG-002 was.

Migration 0203 adds four things:
- a VERIFIER section;
- `verifier_settings`: the seven checks for each venue, all seeded off;
- `verifier_flags`: append-only, one per finding;
- `verifier_flag_outcomes`: append-only, one decision per flag.

Who can do what:
- **Settings:** owner only. That is the spec's "manage_verifier", like WSP-008.
- **Supervisors:** chefs and admins hold VERIFIER write, which is the spec's "review_verifier_flags". Viewers have no access.
- **Your own work:** whoever completed a record, started a cooling log, took one of its readings, or made a count cannot accept or dismiss a flag on it (AGENTS §5).

Other rules:
- A dismissal must give a reason.
- A check that is switched off cannot raise a flag, even from a device with stale settings.
- The checks run in the supervisor's browser, over records they can already read. Nothing goes to a server or a model.
- Accepting a flag doesn't change the record; any follow-up happens where the record lives.
Correction, same day: the count checks read stocktake lines, not COUNT stock movements. A COUNT movement holds the correction a count made (counted minus expected), so "below zero" fired on every ordinary shortfall. The table already refuses a counted quantity below zero, so that check was replaced: a count more than ten times off the expected quantity, either way, which is usually a unit typed wrong.

## 2026-12-13 IAM-009: two-step sign-in for owners and admins (decided on yves's behalf, auth: awaiting yves's sign-off)

What is enforced (0204), and where:
- **Who:** owners and admins of a venue must confirm their sign-in with an authenticator app (TOTP, through Supabase Auth). Chefs, cooks and viewers may add one and are never made to.
- **What happens without it:** past the venue's deadline, an owner or admin signed in with a password alone can still open the app and read what their sections allow, so they can set the second step up. They cannot change the venue. Every section is at most READ. auth_can_write, auth_is_owner and auth_is_admin say no. Membership, invitations and a new report schedule refuse by trigger. What they can still do: change their own preferences, mark notices read, switch venue, and accept an invitation. The database holds this rule, not the screen. The screen sends them to a set-up page first.
- **Grace:** each venue gets thirty days (yves, 2026-12-18, was fourteen), `organizations.mfa_required_from`. That counts from creation for a new venue, and from this migration for existing ones, so a deploy locks nobody out. An owner may bring the date forward, never put it back. Otherwise the person the rule is for could switch it off the day before.
- **Read-only lists:** three lists only owners and admins read (privacy actions, report schedules, the permission log) stay hidden until the second step. Their read policies ask the same question as the writes. I accepted that rather than split the function.

Open, and awaiting sign-off:
- **A sole owner who loses their only device.** Nobody in the venue can remove the factor. The prompt says to contact support, and support would remove it through the Supabase dashboard after checking identity. The settings card tells people to add a second device. There are no recovery codes yet, because Supabase Auth has none for TOTP and building our own is its own ticket.
- **The first set-up is trust on first use.** An owner who has not yet added an app and whose password is stolen can be beaten to it: the attacker adds their own device, and the owner is then asked for codes they cannot produce. Supabase refuses a second app from a password-only session once one exists (the browser test proves that), but nothing stops the first. Closing this needs an emailed confirmation before the first app is accepted.
- **Reads without the second step include pay and HR cases.** Past the deadline, an owner signed in with a password alone can no longer change anything, but can still read what owners read. That includes pay, and HR cases (`can_see_case`), which are GDPR Art 9 health data where a sick note is attached. I kept reads open so nobody is locked out of their own venue. Narrowing what they can read is a choice for yves.
- **Hosted setup:** the hosted project needs TOTP switched on under Authentication > Multi-factor before this ships, or every owner hits a set-up screen that cannot work after thirty days.

Sign in with Apple:
- **Prepared, not live.** The button shows only when `VITE_AUTH_APPLE=on`, and the provider is commented out in `supabase/config.toml`. Apple's team id, Services ID and key belong in the hosted project's settings, never in the repository.
- **What a first sign-in does:** a first Apple sign-in carries no venue name, so `handle_new_user` (0078) names the venue after the part of the email before the @. If the person hides their email from Apple, that is a relay address, so the venue gets a meaningless name until they rename it. That needs checking against a real Apple account once keys exist.
- **Status:** IAM-009 stays in progress until then.

## 2026-12-14 Small gaps, batch 1 (decided on yves's behalf)
- **CST-009 diagram:** the ticket names "Archify". I could find no maintained tool by that name, so the dependency graph is drawn in Mermaid. GitHub and npm render Mermaid in the README with no build step. A unit test fails if the diagram names a function the package does not export.
- **INV-001 append-only:** the stock ledger refuses edits and deletions from a trigger, so the rule also binds security definer functions, which run as the table owner. Three exceptions:
  - A merge may repoint `product_id` (0103).
  - A deleted location, lot or unit may set its column to null. The movement stays but loses where it happened. That is a known gap: deleting a location ought to be refused instead.
  - Deleting a whole venue, and the test suite's teardown, may remove rows.
- **INV-001 running balance:** `stock_ledger_running` gives the balance after each movement, per product and location, in the order things happened.

## 2026-12-14 PLT-009: no error-tracking provider chosen on yves's behalf
Crash reports stay in the browser (console and the last five, scrubbed) until yves picks a provider. Sending them to Sentry or a similar service makes that service a processor of venue data under GDPR Art 28, and it costs money, so it is not a choice to make for him. Correlation IDs needed no such choice and are in place.

## 2026-12-14 PUR-005: a minimum order is counted in packs (decided on yves's behalf)
product_suppliers.minimum_order_qty never said what it was counted in. It is now read as packs, because that is how suppliers usually state it ("minimum two cases"), and the supplier dialog's label says "(packs)". No data moved: the demo sets no minimums.

## 2026-12-14 NOT-001: the duty manager is the rota's, and nobody on duty means every manager (decided on yves's behalf)
"Duty manager" is a job role flag (job_roles.is_duty_manager), set by the venue under Administration > Hiring. Whoever holds such a role on a published shift at that moment is told by name. A critical HACCP breach now goes to them, not to every ADMIN. If nobody is on duty, it goes to every ADMIN as before (0189), because an alert told to nobody is the failure that matters.

## 2026-12-14 PLT-009: crashes are kept in the system itself (yves)
yves: "if the errors can be saved on own system leave the build with that feature". Crash reports go to the venue's own database (client_errors, 0212), read by administrators, kept 30 days. No outside error-tracking service, so no venue data leaves for that purpose. This replaces the earlier note that the provider was theirs to choose.

## 2026-12-14 INV-003: one list of waste reasons for every venue (decided on yves's behalf)
Nine reasons: Spoiled, Expired, Overproduction, Quality issue, Prep trim, Cooking error, Dropped, Customer return, Staff meal. The spec's five plus the ones the kitchen form already offered. A venue cannot edit the list yet; if one needs to, the table gains an org_id and a seeder. Waste is valued at today's price from product_costs by the database, not by the browser.

## 2026-12-14 INS-003: modifiers sold are counted per sales line (decided on yves's behalf; data model awaiting sign-off)
A sales line records how many times each modifier went with it (sales_line_modifiers.times_applied), not one row per dish sold. A till reports totals, and a count per line is what a period's consumption needs. A modifier with no product or preparation ("large", "no onion") moves no stock.

## 2026-12-14: camera barcode scanning uses a bundled WebAssembly decoder (PRD-006), decided on yves's behalf
Safari on iOS ships no working BarcodeDetector, so "camera barcode on iOS" needs a decoder of our own. We use `barcode-detector` (MIT), whose ponyfill is ZXing compiled to WebAssembly (`zxing-wasm`, MIT). The .wasm (about 1 MB) is bundled and loaded only when someone opens the scanner. Loading it from the library's default CDN was rejected: it would put a third party on every scan and fail without signal. Native-only scanning was rejected because it would leave out every iPhone.

## 2026-12-14: menu sections and outlet overrides (MNU-001), decided on yves's behalf, data model awaiting sign-off
- Sections are rows (menu_sections) with an explicit order. They are not the free-text category, which stays because sales imports and reports group by it.
- An outlet's difference is a sparse override (menu_item_overrides: price and/or availability per dish and business unit), not a copy of the menu per outlet. Copies drift apart; an override shows exactly what differs.
- Both are guarded by the MENU section, like menus themselves.

## 2026-12-14: muting quiets the count, not the inbox (NOT-002), decided on yves's behalf
A muted kind still appears in the person's inbox; it only stops counting towards the unread badge. Hiding records because a person found them noisy would make "I was never told" true in a way nobody could check. Kinds the venue marks always_deliver cannot be muted, and the screen shows them as such rather than offering a switch that does nothing.

## 2026-12-14: PLT-006 keeps the in-house translation layer, not react-i18next, decided on yves's behalf
The ticket names react-i18next. lib/i18n/core.ts already does lookup, interpolation, per-language plurals and an English fallback in about a hundred lines, and its header records why a 40 kB library was rejected for tablets on hotel wifi. Switching would change every call site for no new behaviour. The part the ticket really asks for is that hard-coded text cannot creep back. That is now a lint rule (hcos/no-literal-ui-text), scoped to the staff portal, which is the translated surface by an earlier decision.

## 2026-12-15: INT-001 connections, run log and credentials, decided on yves's behalf (data model and permissions awaiting yves's sign-off)
- **Permissions.** The spec names manage_integrations and view_integration_logs. This codebase guards by section, so both map to ADMIN: writers manage connections and decide parked items, and readers see the logs. The scheduler acts as the service role.
- **Credentials.** A connection's credential is a Supabase Vault secret pointed at by that one connection, not a column. Webhook secrets are columns because the administrator has to copy them; an adapter password never needs to be shown. So it can be set, and whether one is set can be seen, but only the service role can read it back. A settings key that looks like a credential is refused.
- **Who decides a parked item.** A person, never the scheduler. Letting one go needs a written reason.
- **Simphony access route (the spec's open decision).** Use the venue's own Reporting and Analytics BI API account: client ID, API username and password, organisation short name, host and location reference. Not a vendor-programme integration. It needs no partnership with Oracle, and it is what the venue's Oracle admin can create today.

## 2026-12-15: INT-003 how Simphony sales land, decided on yves's behalf
- **Sign in on every run; keep no tokens.** A run is daily, an id_token lasts 14 days, and a stored refresh token would be a second credential to protect for no benefit.
- **One sales period per connection per business day, source POS.** A corrected day replaces the earlier one, unless stock has already been consumed against it. Then it is refused and parked for a person.
- **Revenue centres and price levels are summed per menu item.** Two different till items that map to the same dish are refused, not summed, because sales_lines holds one figure per dish per period.
- **Units are slsCnt less rtnCnt.** Oracle's totals are stored as sent. net_sales is not derived until a live response shows the sign of dscTtl.
- **The last 3 closed days are asked for on each run**, so late corrections in Simphony are picked up. Unchanged days are skipped by their fingerprint.

### 2026-12-15 — Offline sync without a library (PLT-007), decided on yves's behalf
- Hand-written: a device queue of intents in IndexedDB, sent through the same database functions as online writes, with optimistic versions; a person decides every conflict. See docs/adr/0001-offline-sync.md. No new dependency.
- Sign-out keeps a person's unsent counts on the device (only they will see or send them) and removes cached count sheets.
- Awaiting yves's sign-off (data model): `stocktake_lines.version`, and that a signed-in person may change a count only through `record_count`.

### 2026-12-15 — Blind and guided counts (INV-002), decided on yves's behalf
- Blind is the default. Guided (expected figure shown while counting) is chosen when the count is created, fixed once counting starts, and shown on the count as weaker evidence. Awaiting yves's sign-off: `stocktakes.count_mode`.

### 2026-12-15 — Station ticks are not production records (PRO-002), decided on yves's behalf
- A tick on the station tablet says a preparation is done. It does not write stock: recording batches, with what they used and from which lot, stays on Production, where the variance comes from. The station is grouped by the preparation's category until preparations have a station of their own.
- Awaiting yves's sign-off (data model): `prep_ticks` (one row per sheet and preparation, versioned, written only through `record_prep_tick`).

### 2026-12-15 — Nutrition labels (NUT-003), decided on yves's behalf
- Small calculated amounts print as "<0.5 g" (or "<0.1 g", "<0.01 g"), never "0 g". Both are allowed for "no detectable amount", but a calculation has not detected anything. Only an exact zero prints "0 g".
- Saturates and sugars are typed per label, from a specification or analysis, and are not stored. Recording them per product needs a data-model change, which waits for yves.
- Nothing about a label is saved. It is printed from the dish's stored figures plus what was typed.

### 2026-12-15 — A batch's yield is its own record (PRO-004), decided on yves's behalf
- Weighed after the batch is made, often by someone else, so it is a separate insert-only row (`production_yields`), not a column filled in later on a record that must not change. One per batch. Awaiting yves's sign-off (data model).

### 2026-12-15 — PDF exports use the browser's print dialog (PRD-007), decided on yves's behalf
- "Save as PDF" in the print dialog rather than a PDF library: no new dependency, and the text stays text. The printed list follows "Fields shown"; the CSV keeps the importer's columns, so it can round-trip.

### 2026-12-15: Records can be edited with the executive chef's permission, and every change is dated (yves, standing rule)
- yves, answering the PR 95 sign-off: "everything should be able to be edited when required, however permission of executive chef is needed and the changes needs to be time stamped".
- How it is built, starting with batch yields (0233):
  - the record can be changed in place;
  - only the executive chef or their deputy may change it. That is the KITCHEN department approver, the same people who approve recipes (0160). A venue with nobody named falls back to ADMIN or above;
  - a reason is required;
  - a history row keeps the old value, the new value, the reason, who changed it and when. The database writes that row on every change, whoever makes it, and nobody can edit or delete it.
- Decided on yves's behalf:
  - for records that belong to another department (pay, housekeeping, the bar), "the executive chef" is read as that department's head, the approver in `department_approvers`;
  - existing write-once records are moved over one at a time, each with its own test. Candidates: production batches, stock movements, HACCP records, time punches, counts.
  - Until a record type is moved over, its correction is still a new record that names the old one. That also keeps the old value and a date.

### 2026-12-15 — Transfers between places (INV-005), decided on yves's behalf
- Anyone with Inventory write may approve, except the person who asked. The amount can change until the transfer is sent; a change sends it back for approval and is dated.
- When less arrives than was sent, the difference is the loss and the receiver must say why. More than was sent is refused: the extra is a separate delivery.
- 0096's one-step transfer stays for moves within one site.

## 2026-12-15 The morning flash (INS-005, LOG-009), decided on yves's behalf
- The flash is a scheduled report like profit and labour, not a separate mailer. It is rendered as the person who scheduled it, so a manager without Pay sees no labour figures, and somebody who cannot read the daily log gets the figures without it.
- Only a submitted log goes in. A draft is still being written, and sending it would put words in the duty manager's mouth.
- AUD-006: the "owner" of a recipe is whoever created it, according to the field audit. Recipes with no audited creator, such as seeded ones, notify nobody. A status change alone, or a change one trigger makes to another, is not an edit.
- PRO-005: only the event contract is built (engine/kds-events.ts). The ticket says there is no screen until a POS feed exists.

## 2026-12-15 Asset lifecycle (AST-007, AST-008), decided on yves's behalf
- The replace signal uses two rules a manager can check by hand: past the useful life, or repair parts in the last 12 months at least half the purchase cost (the facilities "50 % rule").
- Declining balance defaults to double declining (2 / life) and switches to straight line, so it ends on the residual value. Years run from commissioning, not the financial year. The CSV gives each year's dates so an accountant can re-cut them.
- Depreciation inputs live on asset_costs, so the Costs section guards every figure about an asset's worth. Awaiting yves's sign-off.
- AST-010: disposal follows the segregation-of-duties rule. Whoever approves needs Costs write, because a write-off is a cost. The proceeds are entered by the approver, so the request holds no money and all of Maintenance can see it. Reinstating a disposed asset is refused: an asset disposed of in error is registered again, and the record stays. Decided on yves's behalf.
- AST-011: an audit may close with lines unchecked, and they are reported as "not checked", never as missing. Closing applies moves to the register but disposes of nothing, because a loss goes through AST-010's approval. Decided on yves's behalf.
- MNU-003: the what-if rounds prices up to the step, because rounding to the nearest can undo a small rise. Volume is assumed unchanged unless a percentage is entered, and the assumption is printed beside the result. It is a calculator, not a forecast, and saves nothing. Decided on yves's behalf.
- HAC-008: "place" in the compliance report is the business unit the HACCP form belongs to. A record's free-text location is not used, because tasks have none and a percentage needs both sides counted the same way. Late counts as done but not compliant. Decided on yves's behalf.
- INS-007: metric alerts are personal. The rule's author sets it, is told about it, and only they can change it, and it is evaluated on their rights like a scheduled report. Setting one needs Pay read, because the figures come from unit_profit_daily. Decided on yves's behalf.
- MNU-005: a menu restore is saved at once, as a new version, rather than loaded into an editor like a recipe restore. A menu has no single editor, and the old version stays one click away. Restoring needs Menu write, the same as editing. It did not take the executive chef's approval: menus are not recipes, and the edit-permission rule has been applied to records one at a time. Decided on yves's behalf.
- LOG-008: the same-weekday compare uses the figures the log photographed (its newest pull, with any covers correction), not today's takings, over the four previous weeks. A week with no figure is left out of the average and counted. Decided on yves's behalf.
- NOT-004: My day shows a person their own items whatever their section access (keyed to their employee record). HACCP checks and prep, which belong to nobody in particular, show only with Hygiene or Production read. Checks are for the person's outlet plus venue-wide forms; someone with no outlet sees all. Decided on yves's behalf.
- INC-003: incident photographs are kept 6 years (Limitation Act 1980 ss 2, 5, 11). Adding one needs Hygiene write, the section the incident table is guarded by, so a People-only manager can read an injury's photos but not add them. Decided on yves's behalf.
- INC-004: closing an incident is asked for by one person and approved by another, who is neither the asker nor the owner. The approving role is set by severity through approval_policies (INCIDENT: 0 → CHEF, 2 → ADMIN), which a venue can change. Decisions have their own append-only table, because the purchasing approval_events table is guarded and read as Purchasing. Decided on yves's behalf; the data model awaits sign-off.
- INC-001: every member of the venue reads a briefing, and staff do too, through My day. It is what is said at the pass, so it is kept to that: guest detail stops at what the pass needs. Writing one needs Handover write. Decided on yves's behalf; the data model awaits sign-off.
- INC-002: comments cannot be edited or deleted. A correction is a new comment, so the thread stays a true record of what was said; the standing rule that a record can be edited with approval is about records, not conversation. Anybody who can read a record can comment on it, and a mention can only name a member of the venue. Decided on yves's behalf; the data model awaits sign-off.
- 2026-12-16, yves: the UAE nutrition label uses the generic Arabic translations of the nutrient names for now. A native speaker's check is deferred and no longer blocks printing.
- PUR-008: the weekly run covers invoices due up to the Sunday after next, so nothing falls due between two runs unpaid. Only invoices approved for payment are proposed. The proposal pays nothing: making it pay or mark invoices paid would be a money movement, which stays with a person. Decided on yves's behalf.
- PPL-006: a timesheet is approved per person per Monday-to-Sunday week, using the clock-in's UTC date because that is how payroll_lines already reads it. Approval locks the week's punches and corrections. Per yves's standing rule nothing is locked for good: the executive chef reopens a week (for staff outside the kitchen, the head or deputy of their department; ADMIN/OWNER where nobody is named), with a reason, never their own, and the reopening is stamped. Decided on yves's behalf; the data model awaits sign-off.
- Daily log (0258): reopening, not editing in place. A submitted log is reopened by the executive chef with a reason, becomes a draft, and is submitted again, with the reopening kept in a ledger. This keeps the submitter's signature honest: a submitted log is always exactly what was submitted. The daily log is venue-wide, so "the executive chef" here is the kitchen's approver, not a department head. Decided on yves's behalf; the data model awaits sign-off.
- HACCP records (0259): a reading is corrected in place by the executive chef with a reason. The old reading is kept in a ledger, and the record must be countersigned again because the countersignature was of the old reading. Under 852/2004 a kept record must show the system works, so the ledger is what makes an edited record acceptable. Decided on yves's behalf; the data model awaits sign-off.
- Stock movements: first left as a strict ledger (batch 20), then moved over at the coordinator's request, following yves's standing rule (0263). An in-place correction changes every balance after it, so the change ledger is what says why an old report and a new one disagree. A correction keeps the movement's direction. Decided on yves's behalf; data model awaits sign-off.
- NUT-005: USDA data comes in by file (FoodData Central's JSON download), not through the FDC API. This needs no API key in the browser or the repo, works offline, and makes the preview the same as the commit. The open decision "data source" is answered as FDC SR Legacy and Foundation, both public domain. Decided on yves's behalf; the four product columns await sign-off.
- DOC-001/002: documents on suppliers, products and recipes use their own register and bucket, like asset papers (0196), rather than the photo and video attachments table, which is built around short media and retention. Visibility is the parent's own read policy, evaluated live, with no copied access list. Decided on yves's behalf; the documents table awaits sign-off.
- DOC open decision, virus scan provider: none for now. A scan means sending each venue's files to an outside service, which is yves's call. Meanwhile the bucket allows only PDF, images, Word and plain text, up to 25 MB, and every file is opened through a short-lived signed link. Decided on yves's behalf, to be revisited.

## 2026-12-18: time corrections and counts under the standing edit rule (decided on yves's behalf)

- A time correction is decided by the person's head of department or deputy. Failing that, the executive chef decides it, and failing that ADMIN/OWNER. This is the same rule as reopening an approved week. Before, anybody with write access could decide one.
- A decided correction stays decided, and a further change is a new correction. Each keeps its own who and when, which is the timestamp the rule asks for.
- A posted count is final, so it cannot be posted twice. Its figures are corrected through stock movements (0263).
- An approved count that has not been posted can be reopened by the executive chef, with a reason, and is then signed off again by two people.
- stocktake_reopenings and the 0264 trigger change are data-model or auth changes, awaiting yves's sign-off.

## 2026-12-18: PPL-007 hour split (decided on yves's behalf)

- The payroll file splits hours and does not price them. Overtime, night and holiday premiums depend on the venue's contracts and jurisdiction, and the ticket names Bali while the venue's other settings point elsewhere. Guessing a premium in a payroll file is the costly kind of wrong.
- The defaults are overtime past 8 hours a day and night from 22:00 to 06:00. Every hour of a punch that starts on a listed public holiday is holiday. A venue can change the first two.
- The buckets: ordinary + overtime + holiday = hours, and night overlaps them, as a night allowance does.
- Days are the UTC days payroll already used, so the split always adds up to the line's hours. The night window and the holiday date use the venue's time zone.

## 2026-12-18: PPL-005 public holidays (decided on yves's behalf)

- No built-in holiday calendar, including the Bali one the ticket names. Nyepi and the Islamic holidays move each year, and a built-in list would be confidently wrong. The venue imports its authority's list, with a preview.
- A holiday the venue closes for is not taken from leave. A holiday it trades through is, because the person would have been rostered.

## 2026-12-18: yves approved PR 103

- yves (thread, 02:03 UTC): "consider pr 103 approved". That covers the RCP-007 what-if, the NUT-006 breakdown, and PPL-006 timesheet sign-off, including the 0257 timesheet_approvals data model, which is now signed off.
- It is not merged yet. PR 103 is stacked on the unmerged batch-18 PR, so it merges in stack order.

## 2026-12-18: PPL-004 kiosk (decided on yves's behalf)

- A kiosk is a tablet signed in by a manager with People write. Staff need no account; the PIN says who is punching, and the session says which device.
- Five wrong PINs lock that person for 15 minutes, and a manager can reset the PIN.
- Kiosk photos are off by default and kept 30 days unless the venue changes it, then deleted. A punch photo is personal data, and is justified only where buddy punching is a real problem.

## 2026-12-18 INS-004 role dashboards (decided on yves's behalf)
- HR is not a role in this system. Whoever runs HR holds People access; the People tile is in the ADMIN (GM) default and anyone can add it with Customise.
- A count the reader may not see is shown as "Not shared with you", never 0.
- Defaults: OWNER money, pace, venue, units, people, food cost, catalogue. ADMIN venue, people, pace, units, money. CHEF kitchen, food cost, venue, catalogue. No new table (screen_layouts rows), so no sign-off needed.

## 2026-12-18 INT-008 weather and events (decided on yves's behalf)
- Weather provider: MET Norway Locationforecast. Its terms (api.met.no/doc/TermsOfService, revised 2026-11-05, read 2026-12-18) allow commercial use under CC BY 4.0. Open-Meteo was not chosen: its free API is non-commercial only, and commercial use needs a paid plan, which is yves's call.
- Their terms are kept in code: credit shown wherever the data is, an identifying User-Agent with a contact (WEATHER_USER_AGENT, set per deployment, never a person's address in the repo), coordinates cut to four decimals, If-Modified-Since, a fixed HTTPS host, no requests on the hour.
- Events: no paid events API chosen. A venue names any public .ics calendar; the server fetches only https addresses that are not plainly a machine or an IP, follows no redirects, and reads at most 1 MB of the stream. A public name that resolves to a private address is not caught (residual risk). Events with no SEQUENCE or LAST-MODIFIED are re-applied once a day, so a same-day flip-flop corrects itself on the next pull.
- The venue's coordinates are sent to MET Norway. That is the only data that leaves.
- Data model awaiting yves's sign-off: weather_days; known_events.source_connection_id and external_uid.

## 2026-12-18 IAM-009 thirty-day cycle (yves)
- yves: "Owners and admins must use a second sign-in step within 14 days. Make this 30day cycle".
- Read as: thirty days to set it up, and then each device asks for the code again every thirty days. Held in the database (auth_mfa_pending reads when the code was entered from the token's amr claim); a token that does not say is not taken on trust. yves may narrow this to the set-up window only.

## 2026-12-18 PPL-007 payroll hour rules signed off (yves)
- yves, on PR 106: "keep your default rules as is". Overtime after 8 hours a day, night hours 22:00 to 06:00, holiday hours as built. Each venue can still change them (stamped).

## 2026-12-18 PPL-004 kiosk PINs are given by HR (yves)
- yves, on PR 107: "these will be added by HR Manager once onboarding is done".
- set_kiosk_pin is People write only (the person can no longer set their own), and only for somebody in probation, active or notice: not an applicant, an offer not yet taken up, or a leaver. The portal now says HR gives the PIN.

## 2026-12-18 AST-007/008/010 default depreciation and disposal history (yves; values decided on yves's behalf)
- yves, on PR 98: "By default use the best arguments for depreciation (years and months) add them as default - for disposals or write off of assets keep them in a history file that can be viewed for audit purpose".
- Useful life is held in months (0273), entered as years and months. A life that is not whole years ends on a short last year carrying its months' share.
- Starting defaults per asset category, decided on yves's behalf as house values (not taken from a published standard), all straight line with 0 % residual: cooking 8 y, refrigeration 10 y, ventilation 15 y, HVAC 15 y, electrical 10 y, fire safety 10 y, plumbing 15 y, anything else 5 y. Residual 0 because an auditor expects it unless the resale value is known, and because a blank residual keeps meaning 0. Each venue can change them under Costs; the field audit keeps who and when.
- Disposals: the asset's code, name and category are kept on the request; on approval the cost, residual, life, method, rate, commissioning date and proceeds are frozen; an asset with a disposal on record cannot be deleted; a venue-wide history (every status) with CSV sits on the Lifecycle tab. Money in it needs Costs.
- Per the standing edit rule, a disposal's frozen figures are corrected by the executive chef or deputy (ADMIN/OWNER where nobody is named) with Costs write and a reason; old and new figures, who, when and why go in asset_disposal_value_changes, which nobody edits or deletes.
- Data model (useful_life_months, asset_depreciation_defaults, asset_disposal_values, asset_disposal_value_changes, asset_disposal_history): awaiting yves's sign-off.

## 2026-12-18 INS-007 alerts start from the critical controls (yves; thresholds decided on yves's behalf)
- yves, on PR 99: "base the alert metrics on the critical control of the HACCP as default which can be adjusted by the user".
- Three metrics over the HACCP forms marked is_ccp: critical limit breaches, critical checks missed (only once their time has passed), critical checks done % (no checks due is no figure, not 100 %). Behind Hygiene, not Pay.
- Every venue starts with three venue rules: breaches above 0, missed above 0, done below 95 %. A venue rule has no author; anybody with Hygiene write changes its threshold, pauses or removes it (field-audited); its notice (CCP_ALERT) goes to everybody who reads Hygiene.
- The critical limits themselves stay the HACCP forms' own min/max, so changing a limit changes what counts as a breach at once.
- Known trade-off: the field audit on metric_alert_rules is read under Hygiene, so a personal Pay rule's threshold change is visible there to Hygiene readers. Thresholds only, no pay figures.
- Data model (created_by nullable, three metrics, CCP_ALERT): awaiting yves's sign-off.

## 2026-12-18 Data-model sign-offs (yves)
- yves, on the open-PR list: "everything marked as needed please add as needed", and on PR 101 "add as needed".
- Read as sign-off of every data-model and auth item that was marked "awaiting yves's sign-off" in PRs 50, 52, 53, 75, 82, 84, 85, 89, 91, 92, 93, 94, 95, 96, 98, 99, 101, 104, 105, 106, 107, built as described in each PR, with yves's later changes applied: kiosk PINs given by HR (PR 107), 30-day two-step cycle (PR 84), default payroll rules kept (PR 106), and PR 109's depreciation defaults, disposal history and critical-control alerts.
- Still open on PR 84, because they are not design choices this code can make: how a sole owner recovers after losing their phone, and turning on TOTP in the hosted Supabase project.

## 2026-12-20 Fixes from yves's first sandbox test (decided on yves's behalf)
- Recipe approval notices (0277): a dish sent for approval notifies the kitchen's named approver and deputy, or every admin and owner where none is named; the sender hears approved or sent back with the note. Sending back requires a note. A revision (UPDATE) is published straight by the approver and raises neither notice.
- First-run set-up is a checklist on the dashboard for owners and admins, not the spotlight tour DOC4 9.4 describes: the order of set-up is what a new owner lacks. Steps the database can answer are read from it; three with defaults are confirmed on the device and control nothing.
- Documents: a venue-wide register at /documents. Malware scanning stays undone: it means sending venue files to a third party, which is yves's call.
- Ref% is shown as "Trim %"; the database column keeps its name.

## 2026-12-20 IAM-010 sign-in: confirm email, a code first, then face or fingerprint (yves; details decided on yves's behalf)
- yves: "after the set-up, initial two-step authentication, email confirmation etc, and the other log in after be with biometrics ie face recognition or finger scan".
- New accounts confirm their email before they can sign in (Supabase Auth; config.toml locally, the hosted "Confirm email" switch).
- Every member sets up an authenticator app at their first sign-in (the app asks at once). The database holds everyone to it from the venue's deadline (0278; it used to be owners and admins only). The deadline stays thirty days from creation, because making it immediate would lock out every existing test and API caller at once. The demo venue (is_demo) is not asked at first sign-in, so shared demo and test logins keep working.
- After a code, the person is offered face or fingerprint (a passkey, WebAuthn). A passkey sign-in then stands in for password and code, on the same thirty-day cycle.
- A passkey counts only if it was added from a session that had just used the code (trust_passkey). Supabase Auth lets a password-only session register a passkey, and without this a stolen password could add one and skip the code for good. If any of a person's passkeys was not added that way, none of them count until it is removed.
- Known limit: Supabase asks for user verification as "preferred". Phones and laptops always check the face, finger or PIN. A bare security key may only be touched.
- Passkeys are a Supabase beta (experimental flag, supabase-js 2.105 or later). Hosted set-up: Authentication > Passkeys on, with the relying party set to the app's domain. Set it once, because changing it invalidates every passkey.

## 2026-12-21 Procedures (DOC-003), decided on yves's behalf
- Data model: sops, sop_versions and sop_acknowledgements, under the 2026-12-18 sign-off of "everything marked needed".
- Read follows the owning section, and write follows section write. Approval goes to the executive chef or deputy for Recipes, Hygiene, Production, Inventory, Menu and Traceability, and to an admin or owner otherwise. The writer of a version never approves it (AGENTS §5).
- Edits after approval are a new version, which matches the standing rule that everything can be changed with sign-off and a timestamp.
- Staff without a login acknowledge through the staff portal. An approved critical procedure is issued as a POLICY staff document to every probation, active and notice employee. Issuing is a People act.
- Rich text and photos in procedures are left for later. Plain text first.
- Offline caching (DOC-004) is left for the iOS shell.

## 2026-12-21 Report builder (INS-008), decided on yves's behalf
- The builder charts existing reports rather than raw tables. A second way to read the data would bypass each report's gate and drop its caveats.
- Chart choices are kept on the device (localStorage), not in a table. They are a viewing preference, and no data model sign-off is needed.

## 2026-12-21 Outside links, decided on yves's behalf
- Only an owner appoints who holds the keys. Nobody is appointed by default, so the owner appoints first and may appoint themselves.
- Simphony counts as a keyed link (it holds the Oracle password). It stays configured in the existing panel, where it runs, and is now visible only to appointees.
- Ollama over plain http is allowed, because a model on the venue's own machine or network rarely has a certificate.

## 2026-12-21 The venue's own AI, decided on yves's behalf
- Fallback order is set by the appointed administrator ("Order to try"), then oldest first. That answers the AI spec's open "default provider and fallback order" per venue.
- A local Ollama is called from the browser, because only the venue's machine can reach it. Its calls are still claimed and recorded.
- Chefs, admins and owners may use the venue's AI. Viewers may not.
- The default Anthropic model is claude-sonnet-5-5. Other providers need a model named.
- 2026-12-21: page import reads schema.org markup before any AI, and fetches only public addresses on the standard ports (decided on yves's behalf).

## 2026-12-21 A venue's day comes from its own time zone setting (decided on yves's behalf)
- Any date the system derives from a moment uses the venue's own time zone: organizations.timezone, read through org_timezone(org). This covers pay days, overtime, timesheet weeks, use-by dates, report days and blank dates. It does not use the browser's zone or the database session's.
  - The scheduler and emailed reports run in UTC, and a person can work at two venues in different zones. 0082 already sets an API request's session to the venue's zone; naming the row's own venue makes the answer independent of the session.
  - The labour law the rota enforces (2003/88/EC) is about the venue's working day.
- A venue with no zone set reads as UTC, which is what everything did before.
- Payroll runs already built are not rebuilt. A venue east or west of UTC may see a different daily overtime figure on its next run, and that new figure is the correct one.

## 2026-12-21 Reporting-tool keys read no pay (decided on yves's behalf)
- Power BI and Tableau keys can read takings and cost of goods only. Labour cost and profit per unit come from pay, and every pay read has to be traceable to a person (0169). A key is nobody, so it reads no pay.
- If an owner wants labour in Power BI, that needs a scope of its own and a person named as accountable for its reads. It is a later decision for the owner, not a default.

## 2026-12-22 Housekeeping ships with the app (decided on yves's behalf)
- The housekeeping SPEC left "hotel scope timing" open.
- Housekeeping is built through HSK-005. A venue with no rooms sees empty boards and nothing else changes, so holding it back would only hide finished work.
- It ships with the rest of the app. A PMS link stays out of scope until a venue asks for one.
- **Narrowed 2026-12-23.** This settles timing only. Gap Brief Part 2 §1 says room housekeeping is "a separately licensable workspace". Whether it is priced separately is yves's call, because licensing is pricing. The per-venue on/off switch it would need is ticket HSK-006.

## 2026-12-23 How AI agents reach the venue (INT-009, decided on yves's behalf)
- **Who turns it on.** The appointed connection administrator, per venue. It is off by default. This is the same person who holds the venue's other outside links (0282).
- **Who makes keys.** Each member makes keys for themself only. A key is that person: their venue, sections and units, and nobody else's. The administrator can revoke any key but cannot make one for somebody else, because then an agent would act for a person who never agreed to it.
- **How long a key lasts.** At most 90 days. Only its hash is stored.
- **Sign-in level.** An agent is a first-step sign-in. It never carries the person's second step, so where a venue requires two steps, the agent reads only (0204).
- **Postings need a person.** On the agent path every table refuses every write. The agent leaves a proposal; the person does it in the app with the usual controls and then marks it done, or declines it. The database refuses to let an agent settle its own proposal.
- **v1 scope.** 9 read tools and 2 proposal kinds: waste and a purchase requisition. Takings and approvals are never proposable.
- **Protocol.** MCP over HTTP: the stateless 2026-07-28 revision, plus the 2025 `initialize` handshake that most clients still use. The key goes in the Authorization header. OAuth is optional in the spec and is not built; a client that insists on OAuth cannot connect yet.

## 2026-12-23 Housekeeping details from the Gap Brief (decided on yves's behalf)
- **Who switches housekeeping off.** An owner, with a reason, per venue. Switching it off hides the section and stops new tasks. It deletes nothing.
- **Room use reaches stock in two steps.** Housekeeping logs the use. Somebody with Inventory rights posts it, as sales consumption is posted. Attendants do not need stock rights to say what a room used.
- **Linen is counted, never posted.** It comes back from the laundry. Linen that is lost or damaged is waste, recorded as waste.
- **Lost property photos are kept a year.** That is long enough to answer "you gave my bag to the wrong person", but people's belongings do not pile up for ever. A venue may change it.
- **A return needs a signature or a handover photo.** A name alone was allowed before; the brief asks for proof.

## 2026-12-23 Holding files past their retention (decided on yves's behalf)
- A hold is placed on a record, not on one file, so a photo added later is covered.
- Anyone who can edit the record's section can place a hold, with a reason. Only an owner can release one, with a reason, because releasing is what lets evidence be deleted.
- A hold has no end date. It lasts until somebody decides the matter is over. Limitation periods differ by claim and by country, so the system does not guess one.
