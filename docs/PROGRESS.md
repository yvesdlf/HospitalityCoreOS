# Progress Tracker

> **How to read this file.** An item is ticked only where the behaviour has
> been exercised — in the browser against the real catalogue, or by a test that
> runs in CI. Anything partial says so. Claims made before 2026-08-01 were
> one-time checks on one laptop while CI was red; everything since is
> machine-checked on every push.

**Head:** `632035c` · 117 migrations · 643 unit tests · 1.307 database controls
· 6 browser spec files · 155 tables / 513 policies / 270 functions / 409
triggers / 83 views / 19 sections, rebuilt from empty on 2026-10-25.
Typecheck, lint, build, 643 unit tests, 1.307 database controls and 139
browser checks all green the same day. 65.609 lines of TypeScript under
`apps/web/src`, 31.866 of SQL in migrations.

> **These figures were re-measured on 2026-10-25, not edited.** The block
> above had said 75 migrations and 579 controls since 4 October — accurate on
> the day it was written and wrong by nearly half within three weeks. Counts
> in a document are a liability unless something re-reads them; the commands
> that produce every number here are in `AGENTS.md` and take under two
> minutes to re-run.

> **Stages 1 and 2 of `PLAN.md` are complete.** Stage 1 merged the two
> department lists into one tree (0058), gave permissions a unit axis (0062),
> turned Part C's add-a-department claim into a test and a form (0063 plus
> `12_department_contract.sql`), and split the 5.260-line `repository.ts` into
> six modules behind a barrel. Stage 2 added production records (0060), media
> (0059), pay rates (0064) and daily takings (0065). The control suite went
> from 98 checks to 579 over the same work.
>
> **Stages 3 and 4 are complete as well, bar two things that need accounts.**
> Stage 3 built the shared front door every department raises requests through
> (0066, 0067), escalation up the department tree (0068), a scheduler — which
> three earlier migrations had each said did not exist (0069) — the outbox
> worker (0070) and shift handover (0071). Stage 4 scoped hygiene per
> department and made a failed check open a request by itself (0072), added
> profit per department and an accounting export (0073), the role-less overview
> screen (0074) and bar pour cost (0075).
>
> **What those two stages do not include, said plainly.** No message has
> reached anybody's inbox: the outbox worker is built and tested, and the last
> hop needs a provider account the platform does not have. Nothing has been
> proved against a live WhatsApp or assistant account for the same reason.
> Supplier payments are not built, so a venue cannot answer "what do we owe"
> here. All three are asserted as gaps in the control suite, so the day any of
> them is built the suite fails and this paragraph has to change.
>
> Every migration in both runs was verified on a rebuild from empty, with its
> new rules falsified by hand, before it was merged. That found four things
> nothing else would have: 0060 silently dropped `seed_media_defaults` when it
> rewrote the organisation seeder — a new venue got no retention policy, so
> every photograph it took was kept forever; the production screen never named
> a lot, so the forward step of Article 18 came back empty for every lot in the
> venue; the database did not refuse food past its use-by date although
> PROGRESS.md and the traceability screen both said it did; and 0065 turned
> Administration scopable by business unit, which would have let somebody
> holding it for one department grant themselves anything in any other.

> The function count was recorded here as 118 for a fortnight and measured 120
> on a rebuild. No migration changed in between, so the figure was simply
> wrong when it was written. `DEPLOY.md` had the same shape of error in it,
> claiming 36 tables and 126 policies against an actual 98 and 373. Every
> figure in the paragraph above was measured on the day it was written, by
> rebuilding from empty and counting.

> **The database controls are tested, and now in CI.** `supabase/tests/` holds
> 1.307 checks in 58 files, run against a schema rebuilt from empty. They
> covered fourteen areas when this was written and now cover costing,
> allergens, traceability and the portal as well — the four the next
> paragraph used to list as missing. Proved to go red: dropping the
> work-order assignment trigger fails four of them. The CI step that calls them
> landed separately from the suite itself, because the token in use had no
> `workflow` scope and GitHub refuses a push that touches
> `.github/workflows` — so for one commit the suite was one command rather than
> automatic, which is most of the value and not all of it. Until 2026-09-20
> every "proved in SQL" claim in this file had been proved once, by hand, in a
> scratch file nobody kept.

> **The desktop baselines are current; the iPad ones are not.** The desktop
> project is 54 passes with no failures. The iPad project is 36 passes and 16
> failures, every one a screenshot comparison in `visual.spec.ts` — those
> baselines were last updated on 2026-08-02 and WebKit renders them anyway. The
> visual suite is excluded from CI on the grounds that macOS-rendered snapshots
> will not match Linux, which is true and also means the only check on them is
> a person remembering to run it. CI runs the axe, keyboard and screen-reader
> files on Chromium.
>
> The suite also used to leave its own fixtures in the seeded venue, so running
> the database controls before the browser tests turned seven desktop
> screenshots red — the screenshots were right and the database was dirty, and
> the suite that dirtied it reported 254 checks all passing on its way out.
> `_teardown.sql` now runs at both ends of a run, including after a failure.

> **CI is green, and now readable.** `gh` is authenticated and this working
> copy had simply lost its `origin`; it was re-pointed at
> `github.com/yvesdlf/CulinaryCoreOS` on 2026-09-19. The work sits on open
> PR #1, where CI has in fact been running all along — 58 runs, and a success
> on every one of the nine commits from `43bd350` through `626bc24`, the last
> on 2026-08-11. The caveat this replaces said no run had been read since
> `ec2c054`; the runs existed, nobody was looking at them.
>
> Note the workflow only fires on `pull_request` and on pushes to `main`, so
> a commit pushed to a branch with no PR open is not checked by anything.
>
> **`main` has caught up.** The seventeen commits that sat on a side branch
> were merged through pull requests across 2026-09-20, and five more branches
> have landed the same way since. `main` is `f504b51`, 110 commits, and is now
> the line this file describes rather than one well behind it.

## Where the app stands

CulinaryCoreOS is a working hospitality platform, no longer only a costing
tool. It holds the full ingredient chain (ingredients -> preparations ->
dishes), costs it to five decimal places, cascades a price change through
everything built on it, declares allergens, enforces a recipe approval
workflow, and produces the printed sheets a kitchen uses.

Around that now sit: stock with counts and an append-only ledger; procurement
end to end from requisition to three-way invoice matching; a vendor portal with
sealed-bid RFQs; HACCP control sheets a venue can upload its own version of;
Human Resources with rota, leave, training and exams; a staff portal every
employee signs in to; and an administration page where per-section access is
granted and the protected numbers are set.

The line the whole system is built on: **every control is enforced in the
database and proved by SQL that tries to break it.** See `AGENTS.md`. Since
2026-09-20 ninety-eight of those proofs run on every push rather than having
been run once by hand, which is the difference between a control and a claim
about a control.

Since then: every purchasing document carries one reference number for its
whole life — REQ becomes PR becomes PO becomes GRN becomes INV, allocated by
the database rather than computed in a browser; an AI assistant runs on every
page against the user's own API key; and Human Resources has the data model
and the home screen for staff self-service.

Two new sections now sit beside the kitchen ones: **Maintenance** — assets,
planned maintenance, work orders and utility meters — and **Housekeeping** —
the room board, assignment sheets, inspections and lost property. Both are
wired to HR for who may be sent, to Purchasing for what they order, and to
each other for whether a room may be sold.

Most recently the work has been on the things that make it safe to keep
building rather than on new modules: a database control suite that runs in CI,
eslint installed at last, and a pass over the interface — a grouped sidebar,
vertical tab rails on the two overloaded pages, and an empty state on every
screen that has one. No migration changed in that stretch.

Not started: AI recipe import, the wider reporting suite, and the native
shells (Capacitor/Tauri) in DOC1. Still not deployed anywhere, though the
configuration for it now exists.

## Done

### Costing
- [x] Cost engine on decimal.js — no float money anywhere. Gross qty from
      trim, line cost, waste and inflation buffers, tax, food cost %,
      contribution margin, recommended pricing. 26 unit tests, each encoding a
      bug that shipped or a figure from a real workbook.
- [x] Cascade: a price change re-costs every preparation and dish above it, in
      dependency order, safe against reference cycles. Uses the as-purchased
      price, because gross quantity already carries the trim — pairing both
      charged for waste twice and came out 25% high.
- [x] `recalculateAll` for whole-catalogue re-costing after a bulk import.
- [x] Per-entity waste, inflation and tax rather than global constants.
- [x] Reconciliation gate in CI against an independent golden master.

### Recipes and preparations
- [x] Full editors with live costing, ingredient autocomplete, nutrition and
      allergen panels.
- [x] **Method**: ordered preparation steps, prep and cook times, and internal
      notes that are excluded from printed sheets and exports.
- [x] **Status workflow** — SRS RCP-FUNC-006, RCP-BR-009/010. Draft -> Pending
      -> Actual with no shortcut; Actual requires a price, ingredients, a name
      and a method; only owners and admins may approve; every transition is
      written to an append-only audit table.
- [x] Guarded delete: refused while anything depends on it, with the blockers
      named and linked, and archiving offered instead. Archiving keeps every
      dish above it costing correctly.
- [x] Archived items hidden from lists by default, still findable by search,
      never offered in the ingredient picker (SRS AC5).

### Allergens
- [x] EU/UK 14 registry with codes, Lucide icons and alias mapping, per CPSM
      Appendix G. A code or icon never stands in for the written name.
- [x] Inheritance through the cascade, so an allergen reaches every dish built
      on the ingredient rather than only where someone saved a page.
- [x] Free-from claims derived from the registry, failing closed on anything
      unrecognised.
- [x] Menu-wide matrix with icons, printable and exportable, stating plainly
      that it is not a compliance record while unverified items remain.
- [x] Per-recipe attribution: which ingredient contributes which allergen, and
      through which preparation.
- [x] Verification workflow — inferred declarations are flagged with what to
      check, transitively, and cleared by a human.

### Output
- [x] Recipe sheets and preparation sheets to DOC4 §11.3 — single column, no
      chrome, in-house components asterisked and linked.
- [x] Collections: named packs that print as one document with a contents page.
- [x] Export as self-contained HTML files in a folder, including the
      preparations the dishes reference. ZIP writer written rather than
      depended on, validated with a real extractor.
- [x] CSV export of costings, products, suppliers and the allergen matrix,
      honouring on-screen filters.

### Data in
- [x] Supplier price-list import with a mandatory preview: unknown names,
      ambiguous names, unreadable figures and negative prices are reported, not
      skipped.
- [x] Recipe import from a sheet, resolving references and refusing to invent
      products.
- [x] Workbook-to-CSV converter, so a spreadsheet and a hand-written sheet are
      the same import.

### Data quality
- [x] Duplicate ingredient detection, graded by whether price, supplier and
      unit agree, with a transactional merge that repoints every line first.
- [x] Duplicate supplier detection and consolidation.
- [x] Nutrition distinguishes "no calories" from "nobody entered any", and
      labels partial coverage a minimum rather than a total.

### Inventory (SRS 4.10)
- [x] Stock held as an append-only ledger of movements, not a mutable number,
      so "why is this four kilos short" stays answerable a week later. The
      `authenticated` role has INSERT and SELECT on it and nothing else.
- [x] Par levels and reorder points per ingredient, editable on the product
      page. No par means "not stock-tracked" rather than "out of stock" —
      most of a 1.100-line catalogue is bought to order.
- [x] Stock list graded out / reorder / low / in stock, sorted by what needs
      attention, with the shortfall to par as a suggested order quantity.
      Untracked ingredients are hidden until searched for.
- [x] Receive stock and record waste against a reason, capturing the price at
      the time — so last month's waste stays valued at last month's price.
- [x] Count sheet with variance (INV-FUNC-002): expected quantities are hidden
      during entry, lines that agree are dropped from the review, and applying
      a count writes the correction it implies rather than overwriting history.
- [x] Movement history with who recorded what, and when.
- [x] Verified in the browser end to end against the local database: a receipt
      moved Shallot 3 -> 15 KG and re-graded it, a count of 9 against books of
      11 wrote a -2 COUNT movement and persisted across a reload.

Not built, and deliberately: multiple storage locations and transfers
(INV-FUNC-006), barcode scanning, photo documentation of waste, scheduled
count reminders, purchase-order integration, and theoretical-vs-actual usage
(INV-FUNC-005) — that last one needs production records the app does not yet
capture.

### Menu engineering (SRS 4.8)
- [x] Sales mix imported from a POS item-sales export. Verified against a real
      April export from another venue: 721 rows, 10 dishes matched, zero rows
      misread.
- [x] Finds the item table among the dozen summary tables a POS report stacks
      above it. Several of those also carry a "Name" column beside a "Count"
      column, so the header is chosen by how specific its quantity column is
      rather than by being first — taking the first read a table of cheque
      counts as a sales mix.
- [x] Stops at the blank row that ends the table, so the payment breakdown
      below it does not bury the skipped-rows list.
- [x] Category rows are filtered by not being the name of anything the kitchen
      cooks. These reports are hierarchical — a category row carries the total
      of the dishes beneath it — and importing one would count those sales
      twice. Every unmatched row is listed, biggest first, which is the only
      check that a real dish was not missed.
- [x] Refuses ambiguous names, duplicate rows, negative and unreadable
      quantities rather than guessing.
- [x] Classification crosses popularity against contribution in money, not
      food cost percentage: a dish at 36% food cost on a high price can
      contribute more per plate than one at 24% on a low price, and it is the
      money that pays the rent.
- [x] Popularity uses the Kasavana & Smith 70% rule rather than a plain
      average, which would put half of any menu below the line by construction.
- [x] Each quadrant states what to do about it.

- [x] An import is saved as a named period with dates, not held in the tab.
      A menu decision gets argued about, so everyone has to be able to open
      the same numbers. Periods can be switched between and removed.
- [x] Sample sales for three months, because the venue is not trading yet and
      the analysis cannot be seen working without units sold. Every period
      carries a SAMPLE flag and the page states in as many words that the
      figures are invented — so the day a real export arrives nobody has to
      wonder which months were real. Re-runnable from
      `supabase/seed_sample_sales.sql`, which leaves real imports alone.

Not built: the rest of Phase 6 — menus with sections, menu-level costing, and
menu allergen and nutrition summaries.

### Production planning (SRS 4.11)
- [x] Prep list from expected covers (PRO-FUNC-001 AC1, AC3): dishes explode
      through every level of preparation into what must be made, ordered so
      that anything a later preparation is built on comes first.
- [x] Whole-batch scaling. A preparation yielding 1 kg cannot be made 0,9
      times, so the sheet shows what is needed, how many batches, and what
      that actually makes — and the pull list covers the batches, not the
      exact need, which is what stops a prep cook running out mid-service.
- [x] Pull list with current stock subtracted (AC4), sorted so what is missing
      sits above what is merely needed, priced at current cost.
- [x] Refuses to add quantities in different units for the same ingredient,
      and reports it. Adding grams to kilograms would understate an order by a
      factor of a thousand and nobody would notice until delivery.
- [x] Missing ingredients, missing preparations, a preparation with no batch
      yield, and preparations used inside themselves are all reported rather
      than silently dropped.
- [x] Covers persist across a reload, and the sheets print apart — the prep
      cook and whoever opens the store are different people.
- [x] Verified in the browser against the local database: 10 covers each of
      two demo dishes produced 21 pull lines, of which one
      cured meat alone showed no shortfall because 22,5 kg was on the shelf.

Not built: production scheduling with dates, cooks and equipment conflicts
(PRO-FUNC-002), and kitchen display integration (PRO-FUNC-003) — both are
"Could Have" in the SRS and need a calendar and realtime infrastructure that
would dwarf the module. Theoretical-vs-actual usage (INV-FUNC-005) still
needs completion logging, which is PRO-FUNC-002 AC6.

### Jurisdiction and tax
- [x] Compliance profile per organisation: country, food-information regime,
      currency, standard and reduced VAT, and service charge — configurable
      rather than compiled in, so a second venue in another member state does
      not need a code change.
- [x] Set to EU food law (Regulation 1169/2011) at the EU standard VAT rate of
      21%.
- [x] Tax and service charge separated. The old 21% was documented as "11%
      Indonesian PPN + 10% service charge": identical arithmetic, different
      legal meaning. A service charge is the venue's revenue and is itself
      taxable; VAT is collected for the state. Folding them together works
      until somebody files a return or reclaims input tax.
- [x] Allergens already conform — the registry is EU FIC 1169/2011 Annex II.

Open, and needing a decision rather than a default: the reduced VAT rate is
deliberately null. Most EU member states put restaurant food on a reduced rate
and alcohol on the standard rate, so 21% is right for a drinks list and too
high for a food menu. Which reduced rate applies depends on the member state,
and guessing it would overstate tax on every food line.

### Purchasing (requisitions, approvals, orders)
- [x] Requisitions with cost centre, needed-by date, justification and lines,
      numbered per year from the highest existing reference rather than a
      count, so deleting one never causes a number to be reused.
- [x] Segregation of duties enforced by the database. An approval by the
      person who raised the document is refused by trigger, matched on both
      user id and email so a document raised before somebody had an account is
      still caught. Verified in SQL, not through a disabled button.
- [x] Approval authority by amount, held as policy data finance can change
      without a deployment. Seeded at: anyone with write access below 5
      million, ADMIN at or above it, OWNER at or above 25 million. Also
      enforced by trigger.
- [x] The screen states the rule before the button is pressed — who has to
      approve this amount, and whether you are disqualified for having raised
      it. A system that only reports refusals afterwards teaches people it is
      arbitrary.
- [x] Approvals are an append-only ledger capturing actor, role and the amount
      the decision was made against, so a later edit cannot re-describe what
      was approved. No update or delete grant.
- [x] Approved requisitions split into one purchase order per supplier, since
      an order is a contract with one company. Lines with no supplier are held
      back and named rather than guessed at.
- [x] Order totals, VAT and line totals maintained by trigger.

Receiving, invoices, three-way matching, budgets and committed spend were
written after this section and are recorded further down. What is still not
built: sending an order to a supplier — marking one "ordered" transmits
nothing to anybody.

### Traceability and food safety (EU)
- [x] Suppliers as records rather than a name typed on each product: legal
      name, VAT number, establishment approval number for products of animal
      origin under Regulation 853/2004, contact, terms and lead time. The 81
      free-text names became 74 suppliers — six spellings were one company
      typed twice, and 177 products were consolidated onto the largest.
- [x] Stock lots: lot code as printed, supplier, delivery reference, received
      date, expiry, and temperature on arrival as cold-chain evidence under
      Regulation 852/2004. Created as part of receiving, so the record exists
      because the delivery was booked in rather than as a separate chore.
- [x] Use-by and best-before are never conflated. Past a use-by date food is
      deemed unsafe under Article 14 and the system refuses it; past a
      best-before it says the food is still legal to use. A date with no kind
      stated is reported as unjudgeable rather than guessed — guessing one way
      throws away good food, the other way serves unsafe food.
      *This line was ticked from 0020 and was not true until 0061.* 0020
      refused a lot by its **status** — blocked, recalled, withdrawn — and said
      nothing about dates. The front end's own refusal was the whole control,
      which is one import route or one script away from no control at all, and
      the traceability screen told the reader "the database refuses to let it
      be used at all". Found by recording a batch in the browser and then
      asking what the database would actually accept. Nine checks in
      `10_use_by.sql` now hold it, including that writing the stock off as
      waste stays possible — a rule that refuses the write-off leaves a venue
      holding stock it cannot record getting rid of.
- [x] One step back (Article 18): supplier, lot, delivery note, date and
      arrival temperature for any lot, with anything missing named as missing
      rather than left blank. A gap in a traceability record is the finding.
- [x] Blocking, recall and withdrawal (Article 19) enforced by the database.
      A lot that is not OK cannot be consumed or transferred by any client —
      verified by SQL, not by a disabled button. Waste and returns stay
      allowed, because getting recalled stock off the shelf is the point.
- [x] Supplier certificates with expiry, surfaced 30 days ahead. An expired
      HACCP certificate is the same shape of problem as an expired ingredient.

Not built: one step forward beyond the kitchen — which service or batch a lot
was consumed by — needs production records the app does not yet capture.
Recall notification to the competent authority is stated on screen as the
operator's job, not automated.

### Platform
- [x] Supabase with multi-tenancy and RLS; anon revoked, cross-tenant reads and
      writes verified blocked.
- [x] TRUNCATE, TRIGGER and REFERENCES revoked from `anon` and `authenticated`
      on every table. TRUNCATE is not subject to row-level security, so the
      inherited platform grant would have let any signed-in user empty every
      tenant's data regardless of the policies.
- [x] Atomic cascade RPC — the fan-out commits or does not.
- [x] Optimistic concurrency on recipes, preparations and products.
- [x] Recipe status history shown in the editor.
- [x] Nutrition can arrive by import — optional columns on the product import,
      merged rather than replacing, so a file carrying only kcal does not blank
      macros entered by hand.
- [x] CI: three jobs, green. It failed on all seven of its first runs while
      reporting nothing, because it died at pnpm setup before a test ran. The
      static job runs typecheck, the unit tests, lint and the production
      build; the browser job runs the database controls against a schema
      rebuilt from empty before it starts a browser at all, because that step
      needs nothing but the schema and is the cheapest way to find a missing
      trigger.
- [x] WCAG 2.2 AA: axe, keyboard and screen-reader suites in both themes — 35
      tests on the desktop project. Defects found and fixed include unlabelled
      selects, a scroll region no keyboard could reach, tokens tuned against one
      background only, and a vertical tablist whose arrow keys moved along the
      wrong axis. That last one axe passed clean both before and after: a
      scanner cannot press a key.
- [x] Dark mode that survives a reload.
- [x] Catalogue re-reads when the tab regains focus, so a colleague's price
      change does not stay invisible until someone reloads.
- [x] Route-level code splitting and vendor chunks — app chunk 39 kB gzipped,
      down from 298 kB.
- [x] Command-K searching the whole catalogue, not four page links.
- [x] Dashboard as the food cost summary: blended cost weighted by money,
      dishes off target with suggested prices, and food cost by menu section.

## A red CI run that was not a regression

Two of three browser-job runs went red, including one whose only change was
a markdown file. The failing step was `supabase/setup-cli@v1`, not a test:
`version: latest` resolves the newest release on every run, and that network
lookup can simply fail. Pinned to 2.109.1. Worth remembering that a job dying
before any test executes looks identical to a test regression.

## Access control: the sixteen tables the grid never covered

- [x] **Audited every table with no section guard**, against a probe user with
      the CHEF role and every section explicitly NONE, reading each row back
      afterwards rather than trusting that the write had raised no error.
      Sixteen were writable. Four, by outcome:
      `job_roles.required_certifications` emptied — the array the rota and
      work-order assignment both read before letting anybody near a shift;
      `quiz_questions.correct_index` changed by the candidate;
      `board_posts.status` set to PUBLISHED, which 0053 had claimed no client
      path could do; and `leave_types.annual_entitlement_days` set to 99 on
      every type.
- [x] **Thirteen configuration tables now carry the guard**, under the section
      that owns them — including `department_approvers` under Parameters,
      because who may approve spend is a finance setting rather than an HR one.
- [x] **`parameter_changes` loses its UPDATE grant.** It records the value
      before and after every change to a protected number, and a record the
      same person can rewrite afterwards is not a record.
- [x] **Three self-service tables get an owner rule instead of a guard**,
      because a blanket guard would break the staff portal for the people it
      exists for: a sick note belongs to the person whose leave it is, and only
      the person a document was sent to may acknowledge it — acknowledgement
      is evidence they were told, not a box a colleague may tick.
- [x] Messaging gained the section it never had.
- [x] Re-proved after the fix, and self-service re-proved still working.

## Documents

- [x] `PLATFORM.md` — what the application has become: eight shared facts, a
      tree of units, capabilities rather than venue types, and a role as a
      capability at a scope. Replaces an earlier version that sorted customers
      into venue profiles, which was a tiering model wearing an analysis
      costume.
- [x] `UI_REVIEW.md` — a third-party interface review, assessed rather than
      transcribed. Noted, not scheduled.
- [x] Route slugs were rendering as page titles — "human-resources",
      "housekeeping". Five routes had no label and fell through to the raw
      path segment.

## Maintenance (EMS)

Assets, planned maintenance, work orders and meters. Roughly two thirds of it
is composition: a work order is the requisition machinery with a different
noun, and a maintenance plan is the HACCP control sheet with a different noun.

- [x] **One location tree for the whole venue**, not one per module, so
      "everything that ever happened in Villa 3" is one question. Guarded
      against cycles by walking up the tree rather than comparing to the
      parent — the cheap check catches A→A and the expensive failure is
      A→B→A, which hangs every recursive query instead of erroring.
- [x] **Asset register** with location, supplier, commissioning date,
      warranty, criticality and the certifications a job on it needs — the
      same vocabulary as job roles, deliberately, because a second one would
      mean a technician certified in one place and not the other.
- [x] **Work orders numbered in the existing per-unit daily sequence**
      (`WO-KIT-260919-001`), allocated by the database. Their own document
      type rather than the purchasing chain's shared stem: a work order is not
      a later name for a requisition.
- [x] **Assignment is refused, not warned about**, when the technician is on
      approved leave, no longer employed, or has no current certificate for
      the trade — checked against the day the work is *due*, not today, so a
      job next month cannot go to a ticket that expires next week. Proved in
      SQL: `Made Teknisi is not certified for this work on 22 Sep: ELECTRICAL`.
- [x] **The person who did the work cannot sign it off**, on the caller's JWT
      rather than on a field the client sends. A completion must also say what
      was done — forty rows saying "done" cannot explain why the same pump has
      failed four times.
- [x] **A plan advances on sign-off, never on completion.** Advancing on
      completion would let one technician clear a year of statutory
      inspections by marking them done.
- [x] **Meters with an append-only reading ledger.** Consumption is computed
      by trigger, so two clients cannot disagree about an interval. A
      cumulative meter reading lower than the last is refused unless the reset
      is declared and explained, and consumption across a reset is left null
      rather than guessed — a silent drop is how a month of utility cost goes
      missing.
- [x] **Parts are requisitioned through the existing chain**, linked back to
      the job. A stores process only engineering can see is how a venue stops
      knowing what it owns.
- [x] Views for what management reads: `maintenance_due`, `asset_health`
      (faults, downtime and parts spend against purchase cost) and
      `maintenance_manning` (open jobs and assigned minutes against who is
      actually rostered).
- [x] Repair-or-replace as a number rather than a feeling: repair spend as a
      share of purchase cost, with a critical asset watched sooner. An asset
      with no purchase cost is graded **unknown**, never healthy — grading it
      green would hide exactly the equipment most likely to be old.

Not built, and deliberately: photographs, QR scanning and the mobile shell.
All three need Supabase Storage and the Capacitor wrapper, which is
infrastructure rather than a column.

## Housekeeping

The room board, sheets, inspections and lost property.

- [x] **Room types carry two standards**, departure and stayover, because they
      are different jobs and costing them the same makes every sheet wrong in
      whichever direction the day leans.
- [x] **Sheets are balanced on minutes, never on room count.** Six villas and
      six standards are the same number and twice the work. Longest room first
      onto whoever has the most capacity left, deterministic on ties, because
      a proposal that shuffles between runs is one nobody accepts.
- [x] **Work cannot be assigned past somebody's rostered minutes**, refused by
      trigger rather than flagged. A sheet nobody can finish is the reason
      rooms get signed clean without being cleaned. Proved:
      `Nyoman Kamar is rostered 420 minutes on 19 Sep and this sheet would
      need 460`.
- [x] **An attendant cannot inspect a room they cleaned**, on the JWT, matched
      on both employee id and work email so somebody with no login is still
      caught. A failed inspection must say what is wrong.
- [x] **A room cannot be released as clean while an open emergency or high
      priority job stands against it.** The cross-check a standalone
      housekeeping product structurally cannot make — engineering has the job
      open, housekeeping has finished the room, and the front desk sells it.
      Only high and emergency block; a rule that blocked on a chipped
      skirting board would be switched off within a week.
- [x] **Occupancy is recorded, not known**, and the page says so. There is no
      PMS behind it, so the board shows how old each figure is and leads with
      how many are unconfirmed.
- [x] Clean is not sellable. Only inspected is — clean is the attendant's own
      opinion of their own work.
- [x] **Lost property held ninety days**, with a reference. Disposing early is
      possible and has to be written down; a return must name who it went to.
- [x] Amenities and linen are ordinary stock in the same ledger as the
      kitchen, so reordering goes through Purchasing like any other buy.
- [x] Append-only ledgers for room state and inspections; no update or delete
      grant on either.

Not built: a PMS integration, which is what would make occupancy real, and
public-area scheduling beyond ad-hoc tasks.

### Three bugs the testing found
- [x] A test harness that reported four controls working **that had never
      run**. The fixture they needed had aborted on an existing control (a
      leave decision must name its decider), so the later `UPDATE`s matched
      zero rows — which raises nothing. Replaced with a harness that asserts
      rows changed, not merely that no error was raised.
- [x] The work-order ledger recorded a sign-off **under the name of the
      technician who had just been refused permission to sign it off**, because
      the actor fell back to `completed_by_email` whenever there was no
      session. The control worked and its own audit trail contradicted it —
      the 0054 shape again.
- [x] A `CASE` over bare enum literals is `text`, so the inspection trigger
      was accepted by the migration and failed the first time a supervisor
      passed a room. Caught by inspecting a room, not by reading the SQL.
- [x] One test passed for the wrong reason: "an attendant on leave cannot be
      given a room" was actually firing the *not rostered* rule. Reaching the
      leave branch at all needs the shift published first and the leave
      approved after, because the rota already refuses the other order.

## Done since `121153f`

Stages 0 and 0.5 of `PLAN.md`. Six working branches, all merged to `main`
through pull requests on 2026-09-20 and 2026-10-03. Nothing in this section
added a table or a migration: it is testing, tooling and the interface.

### The database control suite

- [x] **98 checks in `supabase/tests/`, run by `run.sh` against any connection
      string**, across five areas: the section grid, the maintenance rules, the
      housekeeping rules, purchasing's segregation of duties, and the rota.
      Verified here on a schema rebuilt from empty: 98 checks, all passing.
- [x] **Proved to go red.** Dropping the work-order assignment trigger turns
      four checks red — one of them caught by reading the row back rather than
      by the write being refused — and the runner exits 1. A suite that cannot
      fail is decoration.
- [x] **Runs in CI**, before the browser suites and before the app is built,
      because it needs nothing but the schema and is the cheapest way to learn
      that a trigger has gone missing. It landed one commit after the suite:
      the token in use had no `workflow` scope, and GitHub refuses a push that
      touches `.github/workflows`.
- [x] The harness records the three false-pass modes this repository has
      actually produced, in `_harness.sql` rather than only in a commit
      message, because the next person to add a test needs them before they
      write it: an `UPDATE` matching zero rows raises nothing, a trigger may
      silently correct what it did not refuse, and a fixture that fails takes
      every later assertion with it. Now also in `AGENTS.md`.
- [x] Three of the suite's own assertions were wrong before they were right,
      each in a way it is built to catch: one passed because a column did not
      exist, one because the table was empty, and one because the user under
      test had been seeded as an administrator.

Honestly partial: 98 checks cover five areas, not forty-odd triggers one by
one. Costing, allergens, traceability and the vendor portal have no file here
yet — their controls are still proved only by the one-time SQL recorded further
up this document.

### eslint, and what it found

- [x] **`pnpm lint` runs.** The script had been in `package.json` since the
      first week and eslint was never installed, so the command failed and
      reported nothing. Measured here: 0 errors, 129 warnings.
- [x] **One real defect, found by `react-hooks/purity`**: `Date.now()` inside a
      `useMemo` on the housekeeping board. The memo was keyed on the board, so
      the staleness figure never changed as time passed and the same data
      rendered differently depending on when the component happened to
      re-render. Now measured from the moment the data arrived, which is also
      the more honest reading.
- [x] **29 pieces of dead code removed**, mostly imports left by refactors. The
      script that did it was wrong twice — it ate a name and left the `type`
      keyword in front of it, and it removed one `byId` that was in use because
      an identical unused declaration sat further down the same file. Lint
      caught the first and `tsc` the second, within a minute, which is the
      argument for having them.
- [x] The rule set is deliberately narrow and the reasoning sits at each rule
      in `eslint.config.js`: no style rules, no formatter, `any` warned rather
      than errored at the database boundary, and two React Compiler rules off
      because they describe what a compiler this project does not use would
      prefer.

### The sidebar, the rails and the empty states

- [x] **The sidebar is six groups rather than twenty items in a flat list** —
      Today, Culinary, Supply, Operations, People, System. The list had come to
      be ordered by the date each section shipped, which is the one ordering no
      user has a reason to know. Measured here: 20 destinations in 6 groups.
      Deliberately not collapsible: a collapsed group hides where something is
      from the person who least knows where it is, and the whole list still
      fits on a laptop screen.
- [x] **People and Purchasing have vertical grouped tab rails.** Eleven tabs
      and eight tabs are both past what a tab row carries. Still one tablist
      each, so arrow keys walk every tab in order and the group headings are
      hidden from assistive technology — which is what makes it a layout change
      rather than a restructuring.
- [x] **The `Tabs` component was styling vertical and behaving horizontal.**
      `orientation` was destructured out of the wrapper's props and used only to
      set a data attribute, never forwarded to the Base UI primitive. So in a
      vertical tablist Arrow Down did nothing and Arrow Right moved between
      tabs, which is the opposite of what WAI-ARIA specifies. It had been there
      since the design system landed and had never mattered, because nothing
      was vertical until now.

      Worth stating plainly: **axe passed with zero violations both before and
      after the fix.** Automated scanning cannot press a key. The only thing
      that found this was driving the keyboard, which is why that suite exists
      separately and why it now has a case for exactly this.
- [x] **A shared `EmptyState` component, adopted across the whole
      application** — an icon, what is not here, why, and where such a thing
      exists the button that fills it. Measured here: 40 uses across 13 files,
      and no one-line empty states left. The copy was mostly already good; what
      the screens lacked was shape and a way to act.

      `action` is optional and most of them do not take one, because most of
      these screens fill as a consequence of work done elsewhere — orders
      arrive because somebody ordered, certificates expire because time passed.
      Inventing a button that leads nowhere useful is worse than admitting the
      screen is waiting on something.

      The sixteen "Loading…" lines are untouched: a loading state is not an
      empty state and should stay one line.
- [x] A local component in `menu-engineering.tsx` also called `EmptyState` was
      predicted to collide the moment that file was converted, and did, on the
      first attempt. Renamed `ImportGuidance`, which is what it actually is.
- [x] Two things found while looking: "1 room have no recent occupancy", which
      only reads wrong when exactly one room is stale and so had survived being
      looked at several times; and the lost property screen offering "Book an
      item in" twice once the empty state grew its own button.
- [x] The header carries today's date beside the breadcrumb, computed once per
      mount rather than during render, because the purity rule refuses
      `new Date()` in a render path and is right to.

Two things the interface review asked for that are deliberately absent, and are
gaps in `PLAN.md` rather than oversights: a **service period** in the top bar
can only be derived from the clock, and no venue has told this application when
its services run — printing "Dinner" at six because six is usually dinner is
the guess refused everywhere else in this codebase. And **covers** live in one
browser's local storage, put there by the production page; putting a personal
working figure in a shared header presents one person's number as something
everybody agreed.

### Deployment configuration

- [x] **`vercel.json` states the install command, the build command, the output
      directory, and the rewrite every single-page application needs** — without
      which everything that is not a built asset 404s on reload. Assets get a
      long cache header, since their names are content-hashed.
- [x] The cause of a Vercel project failing on every pull request for months
      was not a broken build: there was no configuration in the repository at
      all, so Vercel was guessing at a pnpm workspace whose application lives
      in `apps/web`, and guessing wrong. Nobody noticed because `main` had not
      moved since August and the red check only appeared on a pull request
      nobody was merging.
- [x] `DEPLOY.md` corrected: it claimed the migration chain rebuilds 36 tables
      and 126 policies. It is 98 and 373. It now also says to run the control
      suite against the hosted database once the migrations are applied — a
      migration that applies is not the same as a trigger that fires.

**Still not deployed.** Two things remain and neither is a repository setting:
the Vercel Root Directory has to be the repository root rather than `apps/web`,
or `vercel.json` is never read and the workspace cannot be installed, and the
two environment variables have to be set in the dashboard. Worth knowing before
that happens: **without those variables the build still succeeds.** The
application checks `isSupabaseConfigured` and falls back to its mock catalogue,
so the failure mode is a deployment that looks perfectly fine and shows
invented data.

## Done since `546abcd`

Nine commits on `chore/pr-workflow-and-docs`, since merged to `main`.

### One reference number per transaction
- [x] **References say what, where and when**: `REQ-KIT-260809-001` is
      document type, business unit from the cost centre, the date, and a
      sequence restarting daily. It replaces `REQ-2026-0001`, which told a
      buyer nothing without opening the document.
- [x] **Allocated by the database, not the browser.** The old scheme read
      every existing reference and added one to the highest, so two people
      raising a requisition in the same second both computed 001 and the
      second was refused by a unique index mid-order. `next_document_reference()`
      holds a row lock for the statement; twenty concurrent psql clients
      produced a clean 001 to 020 with nothing refused.
- [x] **One document, one number, for its whole life.** REQ becomes PR on
      approval, PO on ordering, and the goods receipt and supplier invoice
      take the same number: `REQ-KIT-260809-003` → `PR-` → `PO-` → `GRN-` →
      `INV-`. "We are being chased for INV-KIT-260809-003, what was that?" is
      answered by eye instead of by a three-table join. A `purchasing_chain`
      view returns the whole transaction in one row.
- [x] **One requisition per supplier**, enforced where the requisition is
      raised. Two earlier commits invented numbering schemes for the pieces of
      a split request; the answer was that there is nothing to split. A
      request goes to one supplier, so it becomes one order, one delivery and
      one invoice. Lines with no supplier yet are grouped into their own
      request rather than refused — that pile is real and needs a decision.
- [x] A requisition that still ends up with two orders (imported data, or a
      venue that pre-dates the rule) leaves the chain visibly broken rather
      than colliding. That mismatch is the signal somebody needs.
- [x] Legacy references are recognised, kept, and deliberately excluded from
      counting, so the first new reference of the day does not follow
      `REQ-2026-0847` as 848.

### The assistant
- [x] **An assistant on every page, on the user's own API key.** DOC5
      specified a provider abstraction in July; this is the first thing built
      against it. Three providers behind one interface: Gemini by default
      (its free tier reads photographs, which is the capability a kitchen
      needs), OpenAI-compatible for Groq, OpenRouter and — the real reason —
      a local Ollama or LM Studio for venues that will not send their recipe
      book anywhere, and Anthropic for venues already paying for it.
- [x] The key stays in the browser. A key column in the database would be
      readable by everyone with access to the row, land in every backup, and
      still have to reach the browser to be used, because there is no server
      to call from. The settings screen states the limit that remains — a
      script on the page can read local storage — rather than implying
      otherwise. It is somebody's own money.
- [x] **The model may add an allergen and may never remove one** (DOC5 §6.1).
      Enforced by shape rather than by prompt: `mergeAllergenProposal` is a
      union, always, and the module exports no function that can remove one.
      Free-from and "safe to serve" claims are stripped from any answer, with
      the substitution shown rather than made silently.
- [x] Three bugs the tests found before a user could: `looseNumber` turned "a
      pinch" into a confident `0`; the free-from replacement text matched its
      own filter, so running the guard twice deleted its own warning; and
      Gemini reports a safety refusal as a `finishReason` rather than an HTTP
      error, which read as the model having nothing to say.

### Human Resources self-service
- [x] **The data model**: public holidays, birthdays, requests that are not
      absences, a community board and a company profile. A loan is not
      measured in days and a shift swap needs two shifts, so `staff_requests`
      carries a kind and a payload rather than forcing three shapes into
      `leave_requests`.
- [x] **The board is moderated before it is visible.** A post starts PENDING
      whatever the client asks for, and no client path writes PUBLISHED — the
      board carries a colleague's phone number and a price, and whoever has to
      deal with it going wrong should read it first.
- [x] **A decision can no longer be filed under somebody else's name.** The
      guard compared the caller's JWT email against the employee but recorded
      `decided_by_email` from the row the client sent, so the record could say
      Budi approved Budi's loan. It grants nobody an approval they could not
      already make; what it corrupts is the audit trail of a
      segregation-of-duties control, which makes the control decoration. The
      field is no longer read where there is a session.
- [x] **The HR home screen**: whether you are clocked in first, because that
      is done in a hurry twice a day; then what needs doing; then what has
      been sent. Four buttons rather than a menu — a menu is a question about
      where something is. A manager gets the same screen with approvals added,
      because a head chef is a member of staff who also approves things and
      splitting that in two means checking two places.
- [x] **Leave balances are a tested engine, not a query.** Pending requests
      count against the balance, because showing somebody twenty days when
      they have asked for fifteen invites a holiday they cannot take. Rejected
      and cancelled days give nothing back. Leave with no entitlement reports
      days used and never a remainder — "sick days remaining" reads as an
      allowance. An overrun shows as -3 rather than clamping to zero, because
      hiding it is how it reaches payroll unnoticed.

### Rules and workflow
- [x] **AGENTS.md** now holds the rules that have actually governed this
      codebase, each one traced to the failure that caused it. Three documents
      were stale, and `.github/copilot-instructions.md` was the worst of them:
      it told agents the repository contained no source files, through
      forty-six migrations and a working application.
- [x] A PR template whose load-bearing section is "how it was proved" — which
      flow was driven, which SQL was run to try to break a rule, and what the
      database said.
- [x] A false pass worth remembering, caught here: an UPDATE refused by RLS
      matches zero rows and raises no exception, so a test asserting "no
      error" proves nothing. Re-run with `get diagnostics row_count`.
- [x] **A second false pass, and a fourth way to produce one: an assertion
      that reads more rows than it asserts about.** "The kitchen department
      and the kitchen cost centre are one row" joined `departments` to
      `cost_centres` on the code and filtered only the `departments` side to
      the Demo venue. There are always five organisations while the suite
      runs — `_fixtures.sql` makes four auth users, each sign-up gets its own
      organisation, and each of those is seeded a KITCHEN unit — so the join
      matched five rows, one true and four false, and `expect_value` does
      `execute … into`, which keeps the first and discards the rest. The
      answer therefore came from heap order: green while the Demo unit was
      the earliest KITCHEN row, `got 'false', expected 'true'` as soon as an
      update, a vacuum or a different plan moved it. Read as a flake for as
      long as it was noticed, but the schema was correct on every one of
      those runs and the check had never once proved what it claimed. Fixed
      by naming the organisation on both sides of the join, which the unique
      index on `(org_id, lower(code))` then holds to exactly one row. The
      shape to grep for is a join between two org-scoped tables on anything
      other than a primary key; every other one in the suite joins on `b.id`.

## In progress / next up

> **Realtime sync** and everything else still open now live in one place:
> "Known gaps", at the foot of this document. That section was reconciled
> against the tree on 2026-10-25; this one is kept for the items it already
> records as done.

- [x] **The Playwright session token is not in this history.** This item
      claimed one sat at `3bbcc97` and that clearing it needed a force-push
      nobody had authorised. `3bbcc97` is not a commit in this repository, and
      a scan of all 85 commits finds no `tests/.auth/` path in any tree and no
      token string in any blob. `.gitignore` has excluded `**/tests/.auth/`
      since the near-miss that prompted the rule. Nothing to rewrite — which
      matters, because the repository is public.

## Found by the stage 0.5 interface work

- [x] **`react-hooks/purity` does not catch what its config comment claims.**
      The rule was added on the strength of finding `Date.now()` inside a
      `useMemo`, and it fires inside hook callbacks only — plain render bodies
      and `.map` callbacks sail through. The one that mattered was
      `development-tabs.tsx:144`, a late / not-late training badge computed
      from "today" at render time, so a page left open across midnight showed
      yesterday's judgement until something unrelated re-rendered it.

      That one, `rota-tabs.tsx`, `menu-engineering.tsx` and `settings.tsx`
      were fixed earlier by `lib/today`. The three print pages were not:
      `collection-print-page.tsx` (two calls), `sub-recipe-print-page.tsx` and
      `recipe-print-page.tsx` — which was not on this list and had the same
      shape. All now read the date once through `useNow()`.

      Worth knowing: on the collection pack the two calls were on the same
      sheet, so a pack printed at midnight could carry one date on its
      contents page and a different one in its footer, and the footer date is
      what "costs as at" means.

      The three print pages also hardcoded `id-ID`, so they were the only
      screens that stayed Indonesian whatever language the app was set to.
      They use the reader's locale now.

      The lint rule still does not catch this shape. Nothing was added to make
      it — a rule that would flag every `new Date()` in a `useState`
      initialiser as well would be noise, and the sweep that found these is
      recorded here instead.

- [x] **The avatar is a colour per person.** The constraint in this item was
      right and its conclusion was wrong: the only families clearing 4,5:1
      against their own initials in both themes were the four status colours,
      and a danger-red disc beside somebody's name in a row that also carries
      a status chip reads as a statement about that person. The answer was not
      to give up on colour but to add six tokens that are not status colours.
      `--avatar-tint-1` to `-6`, hashed from the whole name so colliding
      initials differ, measured 10,1:1 to 12,2:1 in both themes.

- [x] **The table container was a vertical scroll container and nobody knew.**
      `overflow-x: auto` computes `overflow-y` to `auto`. That is why a naive
      sticky header did nothing, and why the keyboard tab-stop logic — which
      only measured the horizontal axis — would have left rows reachable by
      mouse and not by keyboard the moment a height was capped. It now measures
      both axes, and observes the table itself, because a capped container
      stops resizing and rows arriving from the database would never
      re-trigger the measurement.

- [x] **The visual baselines are green again.** They had been stale for eight
      weeks and fifteen of seventeen failed; CI excludes the suite, so nothing
      caught it. Regenerated once for the whole stage, and rebound from
      `seed_catalogue.sql` — which `DEPLOY.md` applies at deployment and
      `db reset` does not — to `seed.sql` alone, so a fresh clone can
      reproduce them. ~~The iPad baselines are still stale and need their
      own pass.~~ Done with the CI work above: two of the seventeen were
      failing, both `sub-recipes-list`, and the diff was a sidebar item added
      since the baseline was taken shifting four labels down a row.
      Regenerated, and the iPad project runs in CI as well — the container
      has WebKit, so there was no reason to leave half the suite unchecked.

## Backlog

> Every item that used to be listed here — the organisation switcher,
> notifications, field-level audit history, the US allergen profile, the
> `refPercent` decision, AI recipe import, the untested network calls and the
> HR-case participant path — was also listed under "Known gaps" at the foot of
> this document, in different words. Nine items, each written twice, and the
> two copies had begun to disagree about what was done.
>
> **"Known gaps" is the list.** It was reconciled against the schema, the test
> suite and the source on 2026-10-25, and it says which items are still true,
> which had quietly been finished, and which was never a gap at all.

## Done earlier, up to `546abcd`

- [x] **Training, competency, reviews and HR cases now have screens**, as
      four more tabs on People. Competency is shown as a matrix — people
      across, competencies down — because that is the shape the question
      "who can cover the grill on Friday" is actually asked in.
- [x] **Hygiene: the venue's own HACCP control sheets**, numbered as their
      paperwork numbers them so an inspector asking for 3.1 finds 3.1. Taken
      from the real workbooks: cleaning schedules, hand-washing logs, cook and
      reheat temperatures, cooling, defrosting, dry ager, sushi rice pH, CCP
      monitoring, non-conformity, allergen testing, chemical inventory.

      The page leads with what has not been done rather than with the forms,
      because a folder of neatly completed sheets with three missing days is
      exactly what an audit finds and nobody notices in advance. A breach
      cannot be recorded without a corrective action — a recorded breach with
      nothing done about it is evidence you knew.
- [x] **Written quiz answers.** The venue's real quizzes are written, not
      multiple choice — "Please write the correct answer", then "List 3 items
      in Sushi Boat". A machine cannot mark that, so a question is now either
      auto-marked or marked by a named person, and the marker cannot be the
      person who sat it. Observation checklists are recorded separately,
      because passing a paper about carrying three plates is not the same as
      carrying three plates.

- [x] **Email adapter**, same shape as the WhatsApp one and for the same
      reasons. Written against a provider's HTTP API rather than SMTP,
      because a provider returns a message id in one request and handles
      deliverability, which is most of the actual work. Verified in dry run
      against a real queued message.
- [x] **Training, quizzes, competency, performance and HR cases.**

      Completing a course issues the certificate it grants, which closes a
      real loop: Budi was refused a Chef de Partie shift for a lapsed
      allergen certificate, passed the allergen course, and became rosterable
      in the same test.

      Quizzes are marked server-side and the correct answers are not granted
      to `authenticated` at all — a quiz marked in the browser is a quiz
      anybody passes by reading the page.

      Performance reviews carry no numeric rating, on purpose. The brief
      prohibits opaque scoring, and a number invites ranking people against
      each other rather than against what the job asks.

      HR cases are restricted to named participants plus owners, which is
      narrower than anything else in the system. A grievance readable by
      whoever opens the staff list is how an HR system becomes the thing
      people are afraid of.

- [x] **Tax rates are editable.** Rows with a name, percentage and note, one
      marked default, and a menu category can point at one. Nothing assumes a
      country. Seeded at the EU standard with the reduced rate carrying a note
      to set it to your member state's.
- [x] **Sourcing and RFQ**, both sides. A buyer creates a request, sends it to
      several suppliers, compares quotes side by side and awards with a
      required rationale. A supplier quotes through the portal and never sees
      another's price — proved in SQL, and the view behind their screen does
      not select another supplier's quote at all, so there is nothing to leak.
- [x] **WhatsApp adapter.** Runs outside the database, because a trigger must
      never make a network call — a slow provider holds a transaction open and
      a failing one rolls back the delivery that caused it. Reads the access
      token from the environment, never the database. Verified in dry run
      against real queued messages: it resolved a supplier's own number for a
      supplier message and the channel default for a venue one.
- [x] **The Playwright token is gone from history.** Force-pushed after
      confirming the remote was untouched, then reflogs expired and the
      repository garbage collected. Zero commits contain it, locally or
      remotely.

- [x] **Account deletion.** The membership guard refused the cascade from
      `auth.users`, so no account could be removed without disabling a
      trigger — and a GDPR Article 17 request could not have been honoured.
      The guard now stands aside when there is no session, which is a
      cascade, a migration or an administrator rather than a person using the
      app. Self-demotion is still refused.
- [x] **Contracts**, with effective-dated agreed prices, and an invoice check
      against them. That check is separate from the check against the order
      and not a substitute: an order raised at the wrong price makes the
      invoice agree with the order while both are wrong, and only the
      contract catches it. Notice dates lead the attention list, because
      `notice_by` is not `ends_on` and missing it is how a contract renews
      itself.
- [x] **Onboarding and offboarding.** Templates instantiated per person and
      copied rather than referenced, so editing the template next year does
      not rewrite what somebody was actually asked to do. Offboarding tasks
      can block: a leaver cannot be archived while their access is still live
      or their keys are still out, refused by trigger.

- [x] **Vendor portal.** A supplier contact is deliberately not a member of
      the organisation, so `auth_org_ids()` returns nothing for them and every
      existing policy in the system already denies them by default. Their
      access comes only from four narrow views. That is the safe direction to
      fail in: adding a supplier to the organisation and then subtracting what
      they must not see would mean every future table silently grants them
      something.

      Proved in SQL rather than asserted. A supplier sees exactly their own
      orders, and reads zero rows from `purchase_orders`, `products` and
      `recipes` directly. Acknowledging another supplier's order is refused.

- [x] **Communication cycle.** Requisition submitted and decided, order sent
      and acknowledged, delivery booked in, goods rejected, invoice held and
      approved, leave requested and decided. Raised by trigger rather than by
      the pages, so an import or a future mobile client tells the same people
      — a notification that only fires when somebody used the right screen is
      not a cycle. Venue and supplier audiences are separate, and the wording
      differs because what may be said differs.

- [x] **Shift scheduling and attendance.** A week rota, clock in and out, and
      rostered-against-worked variance.

      Working-time rules are the EU Working Time Directive (2003/88/EC), not
      invented thresholds — 11 hours daily rest, a break past 6 hours, 24
      hours weekly rest, 48 hours average weekly. Each warning cites its
      article so a manager can look it up. They are warnings rather than
      refusals: a manager sometimes has to break a rota rule and record why,
      and a system that simply refused would be worked around with a paper
      rota, after which nothing is visible at all.

      Two things the database does refuse outright, because they are unlawful
      regardless of intent: rostering somebody whose required certification
      has lapsed or is missing (852/2004 Annex II Chapter XII), and rostering
      somebody on approved leave. A draft passes; publishing is the
      commitment, so that is where the checks bite.

      A punch, once closed, cannot be edited — time becomes pay, so a record
      that can be quietly changed is one nobody can rely on. Corrections are
      separate records and cannot be approved by the person who asked for
      them. Both the original and the effective figure stay visible.

- [x] Membership management: invite by email, set roles, remove people, with
      privilege escalation refused by trigger. Was the blocker that made every
      segregation-of-duties control unusable — they need a second person and
      there was no way to add one.
- [x] Products carry a `version` column and get lost-update protection, the
      same as recipes and preparations. An earlier note claiming otherwise was
      stale.
- [x] Supplier and procurement module: requisitions, approvals, orders,
      receiving, invoice matching, budgets, analytics.
- [x] Menu engineering with real sales-mix, imported from a POS export.
- [x] RBAC and user management, in Settings.

### Access control and administration
- [x] **Per-section access.** Twelve sections, each person set to no access,
      read only or full edit, enforced by a trigger on every table the section
      owns rather than by hiding menu items.

      Migration 0036 shipped this with an ownership check that named no
      organisation. Sign-up creates an organisation and makes the new user its
      owner, so every user passed it and a member granted READ could write.
      0037 scoped it. The same hole existed twice in the hiring guard, which
      made department routing advisory. Both proved by test before and after.

- [x] Protected parameters with bounds and a full change log — target food
      cost, waste allowances, tax, and the spend above which an order needs an
      administrator or an owner.
- [x] Hiring approved by the department that pays for the person, with a named
      deputy. Self-approval refused.
- [x] Accounts added by invitation only. Nobody, including an administrator,
      sets or reads somebody else's password — which is what makes an approval
      in this system attributable to a person.

### The staff portal
- [x] **Every member of staff has an account**, and it is deliberately *not* an
      organisation membership. A portal user is denied by every existing policy
      by default; access exists only where a migration opens a door keyed to
      their own employee record. Proved: a commis chef sees 0 products, 0
      suppliers, 0 orders, 0 HR cases and exactly one employee row — his own.
- [x] Clock in and out with an optional geofence. A punch from outside is
      refused by a trigger naming the distance; one with no location is
      accepted and flagged rather than silently trusted.
- [x] Inbox for newsletters, rota, training material and policies. Opening
      marks read; acknowledging is a separate press, because "I opened this"
      and "I have read and understood this" answer different questions.
- [x] Exams graded in the database. The questions come from a view that does
      not select the answers, and there is no policy on `quiz_questions` for a
      candidate at all — so a score cannot be computed anywhere the candidate
      can reach. Results go to HR and to the named line manager.
- [x] Leave applications with a sick-note photograph. Health data under GDPR
      Article 9, so it is readable by the person and by whoever administers
      People, and by nobody else. Proved: a colleague sees zero.

### Hygiene
- [x] **A venue can upload its own HACCP templates** as CSV, with a preview
      before anything saves and header synonyms so a kitchen's own wording
      imports.
- [x] A form carries its own fields and limits, so a chiller log that knows
      5 °C reports "read 9.2 °C, above its limit of 5 °C" without anybody
      ticking a box — and the trigger then refuses the record until somebody
      says what was done about it.

### Inventory
- [x] **Periodic count sheets** download as CSV and upload back filled in. The
      sheet deliberately carries no expected quantity: a person who can see
      "expected 4" writes 4, and a test asserts the rendered sheet contains no
      stock figure so the column cannot be added back by accident.
- [x] A blank on a returned sheet is skipped, not zeroed.

### Products and purchasing
- [x] **Nutrition and allergens looked up from a product's name.** It proposes,
      never asserts: allergens always arrive with the product marked unverified,
      and silence is never turned into a free-from claim.
- [x] **A product can be bought from more than one supplier**, with each
      vendor's code, pack size, price and lead time, ranked on cost per unit
      derived by the database. Preference and price are kept apart — the screen
      says when you are ordering from the dearer one and does not reorder.
- [x] Ordering narrowed by supplier or by product category, with one button to
      add everything at or below its reorder point.

### Known gaps
> **Reconciled against the tree on 2026-10-25.** Every item below was checked
> against the schema, the test suite and the source rather than re-read. Eight
> were stale — done, and never ticked — and two pairs were the same item
> written twice in different sections. The stale ones are kept, struck through
> with what actually shipped, because a list that silently loses an item
> teaches nobody why it was there.
>
> The pattern worth noticing: every stale item was closed by work that had its
> own commit and its own tests, and nothing came back here afterwards. This
> document is written as the work happens and is therefore accurate about the
> day it was written and nothing else. **If you are deciding what to do next,
> verify before you start** — that is what this pass cost, and it is cheaper
> than building something twice.

### Still true

- [x] **A venue puts its own mark on its documents** (0128). Every printed
      sheet said CulinaryCoreOS in the footer and nothing about the venue but
      its name in text — the wrong way round, since the costing is ours and
      the document is theirs, and it goes to an accountant or a landlord who
      has never heard of us.

      A private `branding` bucket, `organizations.logo_path` holding the path
      rather than a URL, and the venue's mark at the head of the recipe
      sheets, the collection pack and every report PDF. Not in the
      application's own chrome: a logo on a screen the venue's own staff are
      already signed into is decoration, and a logo on a document is the
      point.

      **No SVG.** An SVG is not a picture, it is a document — it can carry
      script and reference things off the page. It is inert inside an `<img>`,
      which is the only way this is ever rendered, but these end up in PDFs
      sent outside the venue, and "safe because of how we happen to render it
      today" is a thinner promise than "it is a raster image".

      Whoever may change the venue's parameters may change its logo — the
      rule `organizations_update` already applies, said again on the bucket,
      because a column somebody cannot write and a file they can is not a
      control. 13 checks in `67_a_venue_puts_its_own_name_on_it.sql`, and
      writing them found two false passes of my own making: a fixture that
      assumed the bucket was empty, and a delete assertion that was being
      refused by `storage.protect_delete()` — which refuses *everybody* —
      rather than by the policy. It would have stayed green with no delete
      policy at all.

- [x] **A visual baseline that had been stale for two weeks.**
      `recipe-editor-dark-desktop-darwin.png` was last taken on 2026-10-18;
      the Reports item joined the sidebar on 2026-10-25 and that commit
      regenerated most of the set but missed this one. Found while checking
      something unrelated.

      Worth noticing *why* it survived: CI checks the Linux baselines and a
      developer checks the macOS ones, so the two sets can disagree
      indefinitely and only one of them stops a merge. The Linux set was
      current the whole time. Regenerated, and the only difference is the nav
      item that was supposed to be there.

- [x] ~~**Realtime sync does not work.**~~ It does, and the app uses it.

      The note this replaces said the channel subscribed without error and
      delivered nothing, and gave up there. It delivers. Reproducing the old
      result found why it looked otherwise, and it is the first false pass in
      `_harness.sql`: **the UPDATE used to test it matched no rows.** An
      UPDATE that changes nothing writes nothing to the WAL, so a working
      channel and a broken one are indistinguishable. I walked into the same
      trap on the first attempt here — the product id I was updating no
      longer existed after the database was rebuilt — and only saw it by
      asking how many rows the update had touched.

      Done, in 0127: `products`, `recipes` and `sub_recipes` are in the
      `supabase_realtime` publication with `replica identity full`, installed
      by a re-runnable function because `alter publication ... add table`
      raises on a table already in it. Full replica identity so a DELETE can
      still be filtered by venue — without it Realtime has only the primary
      key of a row that has gone and drops the event for everybody — and the
      cost is that every UPDATE writes the whole previous row to the WAL,
      which is why the list is three tables and not thirty.

      **Tenancy over the websocket is proved, not assumed.** Realtime is the
      one path that does not go through PostgREST, so none of the 1.461
      database checks covers it: a policy that holds for a REST read and
      leaks over a socket would be green in all of them.
      `apps/web/scripts/realtime-probe.mjs` puts three subscribers on one
      table and changes one row — a member of the venue, a member of another
      venue, and a client that never signed in. The member is told and gets
      the new value; the other venue is told nothing at all; the signed-out
      client receives `{"new":{},"old":{},"errors":["Error 401:
      Unauthorized"]}` — the event's existence and its table, with no venue,
      no row and no values. That last one is the platform's behaviour and is
      written down rather than left to be rediscovered: an unauthenticated
      socket can tell that some venue edited some product at some moment, and
      nothing more.

      **The client half**, in `use-catalogue-live.ts`: one channel on those
      three tables, and an event is a *signal* rather than data. The obvious
      design is to put the row from the event into the store, and it is where
      this would go wrong — a product row from the WAL is the product, not the
      costed view the stores hold, and `recalculateAll` is the only
      implementation of the rules that derive the rest. So the socket says
      "something changed" and `refreshCatalogue()` still says what.

      Coalesced on a 1,5 second trailing edge. One save here is one
      transaction that rewrites a product and every recipe the cascade
      reaches, so it arrives as a burst; a leading edge would re-read the
      catalogue mid-transaction and then stay quiet for the rows that
      mattered. Nothing happens on a hidden tab — a background tab re-reading
      1.100 products every time anybody saves spends a venue's bandwidth on a
      screen nobody is looking at, and `useCatalogueRefresh` already catches
      up on focus.

      **An open editor is safe, and that was checked rather than assumed.**
      The detail pages seed their form with a lazy `useState` initialiser, so
      a refresh underneath swaps the store and leaves the form alone. What it
      does change is the version the store holds — and the form still carries
      the one it loaded at, so saving on top of a colleague's edit raises the
      conflict it should, which `persistence.ts` already turns into a "Save
      conflict" toast with a Reload action rather than a silent overwrite.

      Proved end to end by `live-catalogue.spec.ts`: a second signed-in
      session renames a product, and the name changes on a screen that is
      already open, in about two seconds, with no reload. Falsified by
      unmounting the hook, which turns it red. CI runs it, and runs
      `realtime-probe.mjs` beside it — which meant taking `realtime` out of
      the services `supabase start` skips.

      **Two false signals cost time here and are worth knowing.** The first
      is the one that sank the original attempt: an UPDATE that matches no
      rows writes nothing to the WAL, and a channel that correctly reports no
      change is indistinguishable from a broken one. The second was mine —
      the test renamed a product to `T-live …`, which re-sorted it out of an
      alphabetically ordered, paginated list and out of the DOM. The screen
      was right and the test was looking in the wrong place. Both are written
      into the test's header, because the next person will reach for exactly
      those two shapes.

- [x] **Organization switcher** (0118). `member_preferences.active_org_id`,
      read by `auth_default_org_id()` — which is the point. That function is
      what `set_org_id()` stamps new rows with, so a switcher built in the
      client would have filtered the screen and left every write landing in
      the venue the database picked. The test writes a row after switching
      and checks which venue it went to; without the database half, it lands
      in the wrong one.

      The preference is checked against membership every time it is read,
      not only when it is set. Somebody removed from a venue they had
      selected would otherwise keep writing into it, with no cleanup job and
      a window as long as the row lives. A preference naming a venue they
      have left falls back to the existing order rather than failing — being
      shown the venue you still work at beats an application that refuses to
      load.

      The picker appears only for somebody who belongs to more than one.
- [x] ~~**Field-level audit history.**~~ 0126, and the general answer rather
      than a seventh ledger: `field_changes`, written by one trigger driven by
      a registry of 71 fields across 11 tables.

      **What a person enters, not what the engine derives.** Saving a price
      rewrites six columns on `products` and five of them are the cascade's
      work. Auditing all of them turns one edit into six lines and buries the
      one that matters — so the registry names the entered fields, which are
      also the only ones not reproducible from something else.

      **Three things it refuses to do, each for a reason worth keeping.** It
      does not copy the values of a bank account or a national ID: that would
      be a second copy of the most sensitive column in the database, under a
      different read gate, which 0080's erasure would then have to find.
      `values_withheld` marks those rows so a null is never read as "it was
      empty". It does not write one line per column on an insert or a delete,
      which is the row's creation restated twelve times. And it does not
      snapshot a deleted row, for the first reason again.

      **The read gate is WRITE on the section, not READ** — and the section is
      taken from the table's own `_section_guard` rather than restated, with a
      check that the two have not drifted. A cook needs the current price; the
      trail of who typed it is a supervisory question.

      **Two exceptions had to be found rather than designed.** Append-only
      refused the venue's own cascade, which made the foreign key impossible
      to honour — `supabase db reset` stopped dead on `seed.sql`. And the
      audit row for each cascade-deleted product failed that same key against
      a venue that was already gone. Both are now identified by the parent's
      absence, which no ordinary delete can produce.

      Screens: a History tab on the product, and Administration → Changes for
      the venue. Both say what they do not cover, because a trail that looks
      complete and is not gets used to rule things out.
- [x] **US allergen profile** (0119). Profiles are data: a venue picks one,
      `allergen_substances` names what is in the food without a
      jurisdiction, and `allergen_declarations` says which substances each
      profile requires declared and in what words — "crustaceans" in the EU,
      "crustacean shellfish" in the United States.

      Checking the stored data first changed the design. Nothing held an
      `EU14_` id: the tables carried informal tokens — `dairy`, `gluten`,
      `shellfish` — which the client resolved through an alias table on the
      way to the screen. Five distinct values in the whole database, so this
      was a normalisation rather than a six-table rewrite, and a trigger now
      keeps it normalised: `db reset` runs the migrations and *then* loads
      the seeds, so a one-time pass ran against an empty catalogue.

      **A profile never hides a substance.** Celery, mustard, lupin,
      sulphites and molluscs are not regulated in the United States and a US
      venue still sees them — on the label as "also contains", not among the
      declarations. The test pairs every US assertion with one proving the
      substance is still there.

      **Gluten is the interesting case.** The EU declares cereals containing
      gluten; the US declares wheat. A record saying "a gluten cereal" cannot
      be narrowed — nobody wrote down which — and dropping it is worse than
      over-declaring it. It is declared as wheat with `over_inclusive` set,
      and the sticker says it is a precaution. Wheat that is really rye
      inconveniences somebody; omitted wheat harms them.

      Still to do: the allergen matrix and the badges read the substance
      names rather than the profile's wording. The label — the legally
      dangerous surface — is profile-aware.
- [x] **AI recipe import.** A bridge, not a second importer.
      `recipeParseRequest` and `parseRecipeResponse` already existed;
      `engine/ai/recipe-rows.ts` turns a `ParsedRecipe` into the rows
      `planRecipeImport` has read since the sheet importer was written, so
      the column matching, the cost arithmetic, the duplicate-dish detection
      and the refusal to invent a product are all shared rather than written
      twice.

      That matters most for the refusal. A model will happily name an
      ingredient a kitchen has never bought, and a silently created product
      arrives with no price, costs the dish nothing, and makes the dish look
      cheap rather than look wrong. Going through the same planner means the
      unresolved line is dropped and reported, exactly as a CSV's would be.

      A line with no quantity is kept and reported rather than dropped —
      "a splash of vinegar" becomes a problem on screen, which is how
      somebody learns to check the original — and a quantity with no unit is
      never given one, because guessing grams is wrong by a thousand when it
      is wrong.

      The model's own admissions are shown apart from the importer's
      problems. A problem is a fact about the catalogue; a note is the model
      saying what it could not read, and a screen that stacked them together
      would invite somebody to trust both equally.
- [ ] **The assistant, WhatsApp and email have never made a real network
      call.** The guardrails are tested and the outbox drains correctly in dry
      run; what is unproved is the call itself, which needs keys and a Meta
      Business account that do not exist. *(Was listed three times across two
      sections. One item now.)*
- [x] ~~**The participant-can-read path on an HR case is untested.**~~
      `64_a_participant_can_read_their_case.sql`, and writing it found a
      hole. Covering the direction nobody had meant exercising the branch
      that matches a participant on their address rather than their account —
      the path somebody takes when they are named on a case before they have
      logged in. It read
      `lower(p.email) = lower(coalesce(auth.jwt() ->> 'email', ''))`, so a
      token with no email claim became the empty string and matched any
      participant row whose email was also empty: two parties equal because
      neither was anybody. A phone sign-up has no email claim, and `not null`
      on the column stops null while saying nothing about `''`. Fixed in 0124
      on both sides — `nullif` in the function so a blank matches nothing,
      and a check constraint so the blank row cannot be written. Each layer
      falsified on its own: dropping the constraint turns one check red,
      reverting the function turns the other.
- [x] ~~**Written-answer marking has schema and no screen.**~~ Built in
      0125 and `written-answer-marking.tsx`. The missing piece was not the
      screen: a marker genuinely cannot read `quiz_questions`, because
      `authenticated` holds no SELECT on it and should not — that is where
      the model answers live. So there was no way to hand a marker the
      answers without handing them to everybody, and the RPC that awards the
      marks had nothing to drive it. `written_answers_to_mark` is the
      marker's counterpart to the `my_exam_questions` view candidates
      already use: definer-rights on purpose, gated on People *write*, and
      excluding the reader's own paper — otherwise a manager reads the model
      answers to an exam they are about to sit, and whoever marks it
      afterwards is going through the motions. The first draft gated on
      `auth_can_write(org_id)`, copied from the RPC, which is an
      organisation-level question: a chef with no People access read the
      model answers until `23_exposure.sql` caught it.
- [x] ~~**The visual suite still does not run in CI.**~~ It does, and the
      baselines are bound to a container rather than to an operating system.

      The obvious fix — generate Linux baselines, run the suite on the
      runner — would not have held. Two Ubuntu machines do not render text
      identically either: font packages, fontconfig defaults and the Chromium
      build all move the glyphs, and this suite is tuned to catch 0,2% of the
      pixels changing. A baseline taken on one and checked on another is a
      coin toss, and a coin-toss check is the permanently-red job the old
      exclusion was avoiding.

      So both ends are pinned to `mcr.microsoft.com/playwright:v1.62.0-noble`,
      and `apps/web/scripts/visual-linux.sh` is the single command CI and a
      laptop both run — if they disagree, the disagreement is in the code or
      the database and not in how the suite was invoked. The script refuses to
      run if the installed Playwright has moved away from the pinned version,
      which is the way this would otherwise rot silently.

      **CI now builds the demo venue rather than just resetting.** The
      baselines are screenshots of what `seed_local_demo.sh` builds — the real
      catalogue, costed — and `db reset` alone gives a venue with an empty
      one. The accessibility suites gain from it too: a contrast check on an
      empty table proves nothing.

      Falsified rather than assumed. Adding one sidebar item — the sparse
      change the threshold was tuned for — moves 9.186 pixels, a ratio of
      0,01 against a limit of 0,002, and turns 16 of the 33 red. Changing a
      single nav *label* does not, which is the honest limit of a pixel
      budget and is why the a11y and screen-reader suites assert on text.
      Green twice in a row on both platforms, so it is not a flaky check
      traded for a missed one.
- [ ] Cascade `refPercent` from product yield onto recipe lines. **A decision,
      not a gap**, and it has been sitting in a list of gaps. Ref % is
      editable per line in the ingredient grid, so cascading it would discard
      a chef's intentional trim override. `cascade.ts:161` says so in the
      code. It stays undone on purpose.

### Was listed as a gap, and is not one any more

- [x] ~~An employee with no HR access cannot request their own leave.~~
      `leave_requests` now carries `leave_requests_own` and
      `leave_requests_own_insert` alongside the section policies, which is the
      `leave_attachments` owner shape the item asked for. The portal's
      `requestLeave` goes through it.
- [x] ~~The visual regression baselines are eight weeks stale.~~ Regenerated,
      and rebound to a database `supabase/seed_local_demo.sh` can rebuild —
      they used to be screenshots of a state nobody could reproduce. 32
      baselines, all passing. The date in the page header is masked, because
      a baseline carrying today's date can only ever match on the day it was
      taken. **CI still does not run them**, which is the half that survives
      above.
- [x] ~~`repository.ts` is 4,627 lines, 9% of the front end in one file.~~
      It is 31 lines — a re-export barrel over 23 modules split by area.
- [x] ~~Two organisation trees.~~ Unified onto `business_units`.
      `departments` is a view over it that returns `id AS cost_centre_id`, so
      the two trees are one tree seen twice. "What did the bar spend on
      staff" is answerable: `unit_labour_against_revenue`, and
      `unit_profit_daily` beside it.
- [x] ~~No pay rate and no unit revenue anywhere in the schema.~~ `pay_rates`
      (0064), `daily_takings` (0065), `labour_cost_daily`, `unit_profit_daily`,
      and payroll runs that export to a file (0114), scoped by department
      (0116).
- [x] ~~Never deployed, and `DEPLOY.md` is untested.~~ Vercel builds and
      deploys every pull request; the deployment check is green on #15. The
      failure mode the item named — a build succeeding without environment
      variables and serving the mock catalogue as real data — is still worth
      watching for and nothing asserts against it.
- [x] ~~The control suite covers five areas, not every control.~~ 58 files,
      1,307 checks, run on a schema rebuilt from empty on every push.
      Costing, allergens, traceability and the portal all have files now.
- [x] ~~The avatar is one tint rather than a colour per person.~~ Six
      `--avatar-tint-*` tokens in `index.css`, hashed from the whole name so
      colliding initials differ, measured 10,1:1 to 12,2:1 against their own
      initials in both themes.

### Not a gap, a correction to this document

- The **notifications** item said "nothing is sent anywhere" and that every
  case "needs a channel decision before it can be built". The machinery was
  built: `message_channels`, `message_channel_secrets`, `message_deliveries`
  with retry and backoff, an origin allow-list, `drain_outbox()`,
  `notification_preferences` (0105) and a WhatsApp adapter. What is missing is
  narrower than the item claimed — a live channel and a real network call,
  which is the item above.

### Reporting

- [x] **A reports section** surfacing the figures that had nowhere to be read.
      This application had eighty-three views and almost no reporting
      screens: profit by unit, labour against revenue, what the venue owes
      and how late, the pour cost of every bottle, and which hygiene
      breaches told nobody were all computed, tested, and reachable only
      from a psql prompt. A scan for views with no consumer in `apps/web/src`
      found twenty-eight; six of them were reports rather than internal
      plumbing, and those six are the page.

      It adds no arithmetic. Every figure is a column of a view, and the
      caveat columns are shown beside the numbers rather than filtered out
      to tidy a table — `unattributed_goods_cost`, `movements_with_no_cost`,
      `stuck`, `breaches_nobody_was_told_about`. The three that mean a total
      is less certain than it looks are summarised above the tables before
      anybody reaches one.

      Each report exports to CSV with its caveat columns included: the
      spreadsheet is where these get argued about, and a caveat that does
      not survive the export was never really attached.

      Three of the six have no demo data — cost of goods needs stock
      movements carrying a business unit, payables need supplier invoices,
      pour cost needs a measure configured — so they show the empty state,
      which says it cannot tell "nothing recorded" from "no access".

- [x] ~~**Trends over time.**~~ Built in 0120. `profit_trend(from, to,
      grain, unit)` returns, per period, the figures *and* whether they can
      be trusted: `is_open`, `days_in_period` against `days_with_data`, and
      the previous period's figures so the comparison is made in the
      database rather than guessed in the browser. A period with no revenue
      has no margin rather than a margin of nought. Grain is whitelisted to
      day/week/month/quarter/year and each length mapped explicitly —
      `('1 ' || grain)::interval` is a syntax error for 'quarter', which
      test 61 caught. No charting dependency was added: `trend-chart.tsx`
      is hand-rolled SVG, hatching incomplete periods rather than drawing
      them paler, because a paler bar reads as a smaller value. Proved by
      13 checks in `supabase/tests/61_trends.sql`.

- [x] ~~**Export beyond CSV.**~~ PDF, through the browser's own print
      dialog — the path the labels and collection packs already use. Every
      report carries "Print or save as PDF" beside "Download CSV".

      No dependency and no server. A generated PDF would have meant a second
      renderer to keep in step with the screen, and the first thing to fall
      out of step would have been the caveats: the blurb above each table is
      where the report says what it excludes ("stock with no unit on it is
      excluded rather than spread"), and a PDF of the figures without it is a
      number with no provenance. Printing the page keeps them together by
      construction rather than by remembering.

      What the sheet gains over the screen, because a document leaves the
      room: the venue's name, the period and the date it was printed, all
      three in ISO form. The first version used `toLocaleDateString` for the
      printed date and produced "11/9/2026" beside a period written
      "2026-10-10 to 2026-11-09" — one sheet, two date formats, and the short
      one reads as 11 September to half the world.

      Excel beyond CSV still needs a dependency and is still not done.
      Scheduled delivery is still blocked on the notification channel.

- [x] **The trend chart drew black bars, and the hatching was invisible.**
      Found while checking what the printed report looked like, and it was
      never a print problem: `trend-chart.tsx` asked for `var(--primary)` and
      `var(--muted)`, and Tailwind 4 publishes the theme as `--color-primary`
      and `--color-muted`. An undefined custom property makes `fill` fall back
      to its initial value, which is black.

      So every bar was black — including the hatched one. The hatch pattern
      fills itself with `--muted` and strokes with `--muted-foreground`, both
      undefined, so the tile was solid black on a black bar. The period that
      has not finished was pixel-identical to the ones that had, on the chart
      whose header says that distinction is "the whole reason the component
      exists rather than a `<Bar>` from a library". 0120 shipped it that way
      and five weeks of looking at it did not catch it.

      `--secondary` and `--foreground` in the button's hover mix, `--popover`,
      `--popover-foreground` and `--border` in the toast, and two sidebar
      tokens in the rail's shadow were wrong the same way. The sidebar's own
      widths were not: a component may define a token inline and read it back,
      and that one does.

      Guarded by `src/lib/css-tokens.test.ts`, which collects what the
      stylesheet defines and what the components ask for and compares them.
      Nothing else can: the compiler cannot see inside a string, eslint has no
      opinion about CSS, and the visual baselines do not cover the reports
      page. Writing it found that vitest stubs CSS imports to an empty string
      by extension — `index.css?raw` came back empty and the first version of
      the check passed while comparing nothing against nothing.

- [x] **A report for a section that had no data at all** (0130). The second
      phase of the reports work, and the first of six sections where the
      report and the demo data had to be built together. `production_report`
      puts the prep sheet and the completion record side by side — they have
      both been stored since 0060 and nothing had ever compared them.

      One row per planned service rather than per batch, because that is the
      grain a kitchen works in and it fits across a table at a Monday
      meeting. Three concerns come out of it: a service planned and never
      cooked for, preparation made with no sheet behind it, and a batch
      corrected after the fact.

      Two things it deliberately does not do. It does not subtract
      preparations made from dishes planned — a plan line is a recipe and a
      number of covers, a completion record is a preparation and a number of
      batches, and the only thing joining them is the cook's own plan
      reference. And it does not drop production that answered to no plan,
      which would make the report agree with the plan by construction.

      Two defects were found in it before it was committed, both in the
      version written a fortnight earlier. It called `venue_date()`, a
      function that does not exist and never has — the comment beside it
      claimed it was "the same function the rota and the takings use", which
      was invention. And it summed corrected batches twice: 0060 keeps both
      the superseded record and the correction, by design, so a report that
      sums the table reads high and reads entirely plausible. Test 69 asserts
      the arithmetic in full (2 + 0.5, not 2 + 1 + 0.5) rather than comparing
      the figure to itself; removing the exclusion makes it fail at 3.5.

      A third was found in the *test*. The check that a batch worked the
      night before still answers its service passed against a deliberately
      broken function, because the window was wide enough to contain both
      days — `_harness.sql`'s first false-pass mode in a different coat. The
      check now opens the period on the service, with the batch outside it.

      Proved by 19 checks in `supabase/tests/69_*.sql`.

- [x] **The Production section had no demo data, so nobody had seen any of
      it work.** `seed_production.sql`: four weeks of services, 36 plans, 135
      plan lines and 133 completion records, every choice a modulus of the
      day index rather than `random()` — the visual baselines are screenshots
      of this database and a seed that built a different kitchen each run
      would turn them red for nothing.

      It seeds the exceptions on purpose: three services nobody cooked for,
      two sheets with no dishes on them, ten batches with no plan behind
      them, six corrections, and four plans prepped the night before. A demo
      where every line is a problem teaches the reader to ignore the column,
      so they are a minority of the rows.

      No stock movements. A completion record does not post consumption —
      0060 derives theoretical usage as a view — and inventing `USAGE` rows
      would make stock on hand disagree with the opening balances in a way no
      screen explains.

- [x] **The report returned every venue the reader belonged to.** Found by
      reading 0129 again rather than by a failing test, which is the
      uncomfortable part. Row-level security answers "may I see this", not
      "is this mine": somebody who belongs to two venues may read both, so
      without an explicit scope the report returned two Dinner rows on the
      same date, no column saying which kitchen, and totals that were the sum
      of two. Every one of those rows was permitted, so nothing in the suite
      objected.

      `traceability_report` had scoped to `auth_default_org_id()` since 0129
      and this did not. Now it does, and test 69 proves it with a second
      venue the reader also belongs to: four rows with the scope, five
      without. The paired assertion matters as much — the reader *can* read
      the other venue's plan directly, so the count is four because of the
      scope and not because the row was invisible.

- [x] **`seed_local_demo.sh` could not finish on a machine where the stack
      had moved.** It hard-coded the API port, so when something else held
      54321 and the CLI published the gateway on 54329, it rebuilt the entire
      database and failed on the last step with "fetch failed" — leaving 115
      recipes costing nothing, which reads as a data problem rather than a
      port.

      The obvious fix was wrong. Reading the URL from `supabase status`, the
      way the script already reads the anon key, returns **the configured
      port and not the published one**: the CLI reports 54321 from
      `config.toml` while Kong is on 54329, so the status is no more accurate
      than the constant it replaced. That was only found by running the
      rebuild again and watching it fail in the same place.

      So the URL is now tested rather than trusted — probed against
      `/auth/v1/health`, corrected from `docker port` when it does not
      answer, and refused outright with the reason if neither works.

- [x] **The maintenance record had never been read by anything** (0131).
      0055 built a small CMMS — assets, work orders, an event log and planned
      maintenance on an interval — and gave it two views, `maintenance_due`
      and `asset_health`. Neither is a period report and neither is reachable
      from a screen. `maintenance_report` is one row per asset with work or a
      problem, statutory breaches first.

      It mixes two kinds of number in one row on purpose. `raised` and
      `completed` are of the period; `still_open`, `overdue` and the plan
      columns are as of today. Picking one would have been wrong both ways: a
      period-only report closes the month with eleven overdue statutory
      checks invisible, and a state-only one cannot be compared to last
      month. The column names carry the distinction and the caveats say it
      again in words, on screen and in all four exported formats.

      A work order counts if it was **raised or finished** in the period. A
      job opened in March and closed in November is November's work, and a
      report that counted only what was raised would show a quiet month after
      every busy one. Downtime is summed on completion alone: an open job's
      downtime is still accruing and is not a figure yet.

      The due date is `last_completed_on + interval_days`, with "never done"
      meaning "due today" rather than overdue — 0055's own formula, repeated
      rather than improved. Two derivations of when a statutory check falls
      due is how a venue ends up with a screen and a report disagreeing about
      whether it is in breach.

      It scopes to `auth_default_org_id()`, the venue the reader has
      switched to, like 0129 and 0130. Without it a reader who belongs to two
      venues gets two plant registers merged into one agenda with their
      downtime added together — and every row would be permitted, so no
      access test would object.

      Proved by 23 checks in `supabase/tests/70_*.sql`, three of them
      verified by breaking the function first: filtering on `raised_at` alone
      drops the completed count from 3 to 2, summing downtime over open jobs
      takes 135 minutes to 1134, and dropping the venue scope puts another
      venue's plant on the agenda.

- [x] **A test that passed against a deliberately broken function, twice in
      one day.** Worth recording because the shape repeats. The production
      report's "a batch worked the night before still answers its service"
      check passed against a function that filtered by date, because the
      window contained both days. The maintenance report's "downtime is
      counted on completion" check passed against a function that counted
      every job, because the open job in the fixture had no downtime
      recorded.

      Neither was a bad assertion. Both were assertions whose fixture could
      not distinguish the two behaviours — `_harness.sql`'s first false-pass
      mode arriving through the data rather than through the SQL. The habit
      that caught both is cheap: break the function on purpose and watch the
      test go red before believing it.

- [x] **The Maintenance section had no demo data either.**
      `seed_maintenance.sql`: fourteen assets, ten planned-maintenance
      schedules and seventy-three work orders over ninety days, with the
      findings seeded on purpose — two statutory checks past their date, one
      planned check, an asset out of service and one degraded, work orders
      open past their due date, jobs completed and never verified,
      emergencies, a job open seventy-four days, and work raised against no
      asset at all.

      Nothing is assigned to anybody. 0055 refuses an assignment to someone
      whose certifications do not cover the asset, who is on leave, or who
      has left; a seed that tripped it would fail halfway and leave the
      database half-built. That rule belongs in the control suite, which has
      it.

      The first version used a stride of 7 against 14 assets, and `7i mod 14`
      takes only two values — so twelve of the fourteen never saw a job and
      the report showed a venue with two machines. A modulus is only a spread
      if it shares no factor with the range.

- [x] **Housekeeping had five views and no rooms** (0132). 0056 built the
      module in September with `housekeeping_board`, `housekeeping_workload`,
      `rooms_to_inspect`, `my_rooms` and `housekeeping_replenishment` over it.
      The venue had four room types and **zero rooms**, so not one of those
      five had ever rendered a row. `housekeeping_report` is one row per room
      worked, ordered by what failed inspection.

      Three things the first version of it got wrong, all found by looking at
      the output rather than by the function erroring.

      **A room out of service disappeared.** It has no tasks *because* it is
      out of service, so an inner join to the sheet dropped it — and dropped
      it silently, which is how a room stays off the market for five weeks
      with nobody raising it. The concern written for it was unreachable code.

      **Every room looked identical.** The seed's status modulus keyed off
      `length(room_number)`, which is 3 for all twenty-four of them, so each
      room took the same branch every day and the report showed two dozen
      identical lines. The same mistake as the maintenance stride from a
      different direction: a modulus only varies if the thing being divided
      does.

      **"Out of service 0 days."** `rooms.state_changed_at` is rewritten by
      trigger whenever an inspection lands, so ages set before the work was
      seeded were silently put back to today, and every "for n days" figure
      read nought. Both the seed and the test now write them last.

      And one the test found by disagreeing: minutes were summed over
      *finished* tasks, which dropped every **rejected** clean. A rejected
      clean did not finish, but somebody spent forty-five minutes on it and
      the room was cleaned twice — so excluding it flattered exactly the
      cases a supervisor is looking for. The filter is now `actual_minutes is
      not null`: did this task consume anybody's time. `finished` stays a
      count of DONE and INSPECTED, because a rejected clean is not finished
      work even though it was paid for.

      Proved by 21 checks in `supabase/tests/71_*.sql`, three verified by
      breaking the function first: an inner join loses the out-of-service
      room, filtering minutes on status takes 80 allowed and 100 taken down to
      50 and 55, and dropping the venue scope puts another venue's floors in
      the sheet.

- [x] **The housekeeping seed had to seed the rota, and that is the finding.**
      0056 refuses to assign housekeeping to anybody without a PUBLISHED
      shift that day, and `shifts` was empty too — so a seed that simply
      assigned work would have failed on its first row. `seed_housekeeping.sql`
      publishes the shifts the work actually needs: twenty-four rooms over
      three floors, fifty-six shifts, two hundred and fourteen tasks and a
      hundred and forty-five inspections, twenty-six of them failed.

      It is not a rota seed and does not pretend to be one. But it does mean
      `housekeeping_workload` and `my_rooms` have rows for the first time as
      well, which is three views brought to life rather than one.

      Also recorded here because it was not obvious: a guest room **is** a
      location in this schema — `rooms.location_id` is unique — so the seed
      creates one location per room. Maintenance and hygiene hang their own
      records off the same place, which is the reason for the rule: a work
      order raised "in 305" and a room called 305 have to be the same row or
      neither module can answer the other's question.

- [x] **A test that only passed because a section had no data.** Seeding
      housekeeping turned test 30 red: it counted every row in
      `rooms_to_inspect` and expected one, which held only while the demo
      database had no rooms in it. Giving the venue rooms — some of them
      legitimately awaiting inspection — made it two.

      Nothing was wrong behind it, but the assertion was wrong before the
      seed existed: a count of one would have been just as green if the
      task under test had vanished and somebody else's room had appeared.
      What the line means is that the room the attendant just finished is
      visible to a colleague, and it now says that instead.

      Worth watching for in the three sections still to be seeded. An
      absolute count over a shared view is a false pass waiting for data.

- [x] **HR cases: a report that has to say whose caseload it is** (0133).
      Fourth of the six, and the first with a different access shape.
      Production, Maintenance and Housekeeping are section-gated — hold the
      section, see everything in it. `hr_cases` is not in
      `section_read_rules` at all: its read rule is `can_see_case`, a
      participant by user id or by email, or the organisation's owner.

      So the report is **intrinsically partial**, and two readers holding
      identical sections correctly see different reports. A head of HR who is
      not a participant on a case cannot see it, and "3 open cases" shown to
      somebody who can see three of eleven would be read at a meeting as the
      venue's caseload, written into minutes, and acted on. Every row carries
      `reader_sees_all`, true only for an owner — the same shape as the
      traceability report's `reader_sees_movements`, for the same reason.

      **It deliberately carries no names, summaries, detail or outcome text.**
      Not because the reader may not see them — they may, or the case would
      not be in the result — but because this exports to CSV, Excel, Word and
      PDF, and those files leave the system. A list of disciplinary cases
      against named employees, mailed round a weekly management meeting, is a
      disclosure the database cannot take back. `has_outcome` says whether
      anything was written down, which is the finding; the words stay in the
      application. That is a judgement rather than a schema rule, so test 72
      pins it structurally: the day somebody adds `employee_name`, the suite
      goes red and they have to argue with the comment above it.

      Proved by 21 checks in `supabase/tests/72_*.sql`, two verified by
      breaking the function first: forcing `reader_sees_all` true makes a
      partial report claim to be whole, and dropping the venue scope puts
      another venue's caseload in the sheet — which, because the reader owns
      that other venue, would also have flipped `reader_sees_all` on.

- [x] **Two date bugs in the HR seed, both of which still looked like
      dates.** `seed_hr_cases.sql` set "when was this last touched" in a
      later UPDATE as `opened_on - current_date`, which is negative for a
      case opened in the past; Postgres keeps the sign through `%`, so
      subtracting it put `updated_at` three weeks into the **future** and the
      "nothing changed on it" concern could never fire on any row.

      Corrected, it then reported a case opened 34 days ago as "nothing
      changed for 37 days" — changed before it existed. The staleness now
      lives in the insert where it can be clamped to the case's own age.

      Recorded because neither looked wrong. A date in the future and a date
      before the record began both render as a date, and the only reason
      either was caught is that the concerns they drive were conspicuously
      absent from every row.

- [x] **`hr_cases` has no history at all.** Found while writing the report
      rather than looking for it. There is no case event table — `hr_cases`
      and `hr_case_participants` are the whole module — and `hr_cases` is not
      in `audited_tables` either, so the most sensitive records in the system
      are the only ones with no field-level history. "When was this last
      touched" can therefore only be answered by `updated_at`, which moves on
      any edit; the report's concern says "changed", not "worked on", because
      that is all it can honestly say. **Not closed here.**

- [x] **The front door, and how long it took anybody to answer it** (0134).
      Fifth of the six. 0066 gave the venue one front door and five request
      types have existed since it was created; not one request had ever been
      raised, so the Requests screen, the chaser in 0068 and this report were
      all looking at an empty table.

      **A row is a kind of request, not a department.** The department was the
      obvious choice and it is wrong: the promise lives on the *type*
      (`respond_within_hours`), so a department taking "Something is broken"
      within four hours and "We have run out" within twenty-four has no
      single figure for whether it answered in time. Aggregating would
      average two different promises into a number that means nothing. The
      receiving department rides along on the row instead.

      **Two kinds of lateness, kept apart.** `answered_late` is history — it
      was answered, after the promise had gone, and nobody can change that.
      `overdue_now` is a list of people still waiting, and the only figure on
      the page anybody can act on. Adding them produces something that is
      neither.

      **A type that promises nothing is not on time.** `respond_within_hours`
      is nullable, so `respond_by` can be null and `respond_by < now()` is
      false for it — correct arithmetic, wrong conclusion. Those are counted
      separately and the configuration gap is named.

      Unlike the four before it this report is the same for everybody:
      `requests_read` is `org_id in auth_org_ids()` with no section and no
      unit, which is what "one front door" means. Test 73 asserts that with a
      reader holding NONE on every section, so the day somebody adds a gate
      "for tidiness" the suite stops them.

      Proved by 18 checks in `supabase/tests/73_*.sql`.

- [x] **Average time to answer was measured from midnight.** The first
      version of 0134 averaged from `raised_on::timestamp` — the start of the
      day a request came in — rather than from `created_at`. Every afternoon
      request therefore carried eleven or twelve invented hours, and a
      two-hour promise showed a sixteen-hour average answer time while only
      two of thirteen were actually late.

      Caught because those two figures contradicted each other on the same
      row. Nothing else would have: sixteen hours is a plausible number and
      the column had no second opinion. The test now raises its fixtures at
      14:00 for the sole purpose of making the wrong answer (24.5) and the
      right one (10.5) impossible to confuse.

- [x] **A modulus correlated with the thing it was varying against, for the
      third time this session.** `seed_requests.sql` picked the kind of
      request with `1 + (i * 5) % 6` while the status cycled on `i % 12`.
      Twelve is a multiple of six, so the two were not independent and
      **every rejection in the whole seed** landed on one kind — seven of its
      thirteen requests rejected, and none anywhere else.

      After `length(room_number)` being 3 for every room and `7i mod 14`
      taking two values, the pattern is clear enough to write down: a modulus
      is only a spread if it shares no factor with its range *and* no factor
      with every other modulus derived from the same counter. All three now
      hash the index instead.

- [x] **The venue scope here is pinned only as a pair, which the test says.**
      0134 filters the venue twice — on `requests` in the CTE and on
      `request_types` in the final join — and either alone is sufficient,
      since a request can only point at a type in its own organisation.
      Removing one changes nothing and the check stays green; it goes red
      only when both are gone. Found by mutating them one at a time and
      watching nothing happen. Both are kept; the test records why a future
      reader deleting one as redundant will not be caught.

      Also noted, not changed: "Somewhere needs cleaning" routes to
      Administration rather than Housekeeping, and three of the five types
      route to Administration, which looks like a default rather than a
      decision.

- [x] **Seeding requests turned nine existing checks red, all correctly.**
      Three files: `15_requests.sql`, `16_escalation.sql`, `21_overview.sql`.
      Nothing was wrong behind any of them. Every one was an absolute count
      over a shared table or view that could only ever have been written
      while that table was empty.

      - *"five of them — the five shapes Part C named"* counted every request
        type in the venue. It forbade the venue ever configuring a sixth,
        which was never what the line meant. It now asserts the five named
        ones exist.
      - Two `request_load` counts expected one and nought and read 58 and 17.
        Neither number said anything about the two requests that test raises.
        They are now scoped to those requests, with a separate check that the
        load view is counting them — which is the part worth covering.
      - Four sweeps in `16_escalation.sql` counted everything
        `chase_unanswered_requests` touched, and two `told_email` reads came
        back null because somebody else's request sorted first. The sweep
        returns `request_id`, so they now say "it chased *this*".
      - Two overview tiles expected one and read 8 and 9. The claim there is
        that a three-day-old unanswered request is *still counted today* —
        a statement about a delta — so a baseline is taken first and the
        delta asserted.

      This is the second time a seed has done it: housekeeping did the same
      to `30_portal_frontline.sql`. The pattern is worth stating plainly. An
      absolute count over a shared table is a false pass waiting for data:
      it passes today because the table is empty, it would pass just as
      happily if the thing under test vanished and something else appeared,
      and it goes red the moment anybody adds realistic data. Three of the
      four kinds above could have been written correctly from the start at no
      extra cost.

- [x] **What the last shift left behind** (0135). The sixth and last. 0071
      built the shift handover and nothing had ever been in it, so the board
      had never shown a row and neither the writing nor the reading half had
      been looked at.

      One row per department, because the chain is per department: the
      Kitchen's Tuesday says nothing about whether the Bar wrote one. Three
      failures, deliberately counted apart because they are not
      interchangeable — **nothing written**, **written and never published**,
      and **published and never acknowledged**. Drafts come first: 0071 makes
      DRAFT mean nobody else can see it, so that department handed over
      nothing while believing it had.

      A fourth, counted separately again: a handover **published with no
      items and nothing in the summary**. It satisfies every check in the
      system and tells the next shift nothing, which is the shape every
      tick-box process eventually takes.

      Proved by 19 checks in `supabase/tests/74_*.sql`, four verified by
      breaking the function first: letting a draft count as covered, dropping
      the trailing edge from the gap calculation (8 days becomes 7), removing
      the section guard, and inner-joining to the handover table (the
      department that writes none disappears).

- [x] **The one report in the series that has to check access itself**, and
      the reason is the grain. Every other one lets row-level security
      decide: read the gated table as the caller and a reader without the
      section gets no rows because there are none to get.

      A row here is a *department*, and `business_units` is shared — "the
      venue's departments, named on every screen". So the row set survived
      RLS untouched and only the counts came from the gated tables. A reader
      with no Handover access was handed five departments with nought in
      every column: a report stating that **nobody in the venue had written a
      handover all month**, which is a different and much worse claim than
      "this is not yours to read".

      Found by the test asserting zero rows and getting four. 0135 now checks
      `can_read_section` explicitly, and both the function and the test say
      why it is an exception rather than a tidier way of doing the same
      thing.

      Worth generalising: a report whose grain comes from a shared table does
      not inherit the gate on its figures. Three of the six in this series
      take their grain from the gated table itself and are safe by
      construction; this one does not, and nothing but a test would have said
      so.

- [x] **The handover seed was not re-runnable, and only the second run said
      so.** It cleared `handover_items` before `handovers`. 0071 refuses to
      delete an item from a *published* handover — "the record is what
      somebody read" — so the first run worked against an empty table and
      every run after it failed.

      The guard allows the delete once the parent is gone, and `on delete
      cascade` removes the parent first, so deleting the handover takes its
      items with it. Reversed, and proved by running it twice and comparing
      the figures.

      Every seed in this series claims to be safe to run more than once. This
      is the first one where that claim was false, and it was false in a way
      no single run could reveal.

- [x] **The handover seed covered half the month the page opens on.** The
      Reports page defaults to last month; a twenty-eight-day seed ending
      today covers roughly half of it, so the Handover tab opened reporting
      twenty-six of thirty-one days missing for every department — an
      artefact of the seed's length, not of anything the demo venue did.
      Extended to sixty days, which covers any whole month the period picker
      offers. Housekeeping's deliberate quiet stretch was widened with it, or
      it would have shrunk to a rounding error in the longer window.

      Worth checking in the other five: production and housekeeping are
      twenty-eight days, maintenance ninety, HR cases a hundred and eighty,
      requests sixty. The short ones are fine because their reports are read
      for the current period rather than against a month boundary, but it is
      the kind of thing that looks like a product defect to anybody opening
      the page cold.

- [x] ~~**The dashboard counts a draft as a handover.**~~ **Fixed in #30**
      (`290d258`, "The dashboard counted an unpublished draft as a
      handover"): the Bar tile now reads "handover written, not published",
      and the dashboard baselines retaken in #34 show it. Found while checking
      what the handover seed would do to the overview tiles, and **not fixed
      here** because it is a dashboard change with its own blast radius.

      `unit_overview.last_handover_status` and `last_handover_on` (0074) take
      the most recent handover for a department with no filter on status, and
      `overview-tiles.tsx` uses the status only to choose between "no handover
      written" and "last handover ⟨date⟩" — it never shows that the status is
      DRAFT.

      So the demo venue's Bar, which writes one every third day and publishes
      none of them, appears on the dashboard as a department handing over
      normally. 0071 is explicit that a draft is visible only to its author,
      so that tile is telling the reader the opposite of what happened.

      It is the precise failure `handover_report` was built to surface, and
      the tile is actively hiding it. A fix is probably one line in the
      component — "last handover 17 Nov (draft)" — plus a baseline
      regeneration.

- [x] ~~**The visual suite's dashboard does not show what the dashboard shows,
      and I cannot say why.**~~ **No longer reproduces (2026-12-02).** The
      baselines retaken in #34 inside the pinned container show "45 unread
      handovers" and dated last handovers on every tile, exactly as the
      running app does. The cause was never isolated; the seed order and the
      #30 handover fix both changed in between, so if it returns, start there. Open question, recorded rather than guessed at.

      After `seed_handover.sql`, the running application's dashboard shows
      "45 unread handovers" in the alert line and "last handover 2026-11-17"
      on all five department tiles. The container that renders the baselines
      shows neither: "Unread handovers 0" and "no handover written" on every
      tile. It does so **reproducibly** — `visual-linux.sh --update` rewrote
      nothing, and a following check run passed 33 of 33 — so it is not a
      race.

      What rules out the obvious answers:

      - Same user. `auth.setup.ts` signs in as `demo@culinarycore.local`,
        which is the account the browser check used.
      - Same database. The script reads the published Kong port from
        `docker port` and passes it in; the container's requests figures are
        the seeded ones.
      - Same row of the same view. The Administration tile in the baseline
        shows "2 requests past the promise" **and** "no handover written".
        `unit_overview` produces both columns in one row, so a reader that
        can see `requests_overdue` there should see `last_handover_status`
        too.
      - The data is visible to that user: querying `unit_overview` as the
        demo user returns PUBLISHED for four departments and DRAFT for the
        Bar.

      What this does and does not mean. The baselines are self-consistent
      with the harness, and CI runs the same harness the same way, so CI will
      be green — the suite is not broken in the sense of failing. But if the
      container is screenshotting a dashboard that differs from the one users
      see, the suite is guarding something other than the product, and that
      is worth more than the hour I had for it here.

      Next step for whoever picks it up: have the container dump
      `unit_overview` as it sees it, rather than inferring from pixels.

- [ ] **Custom report builder** (DOC1 RPT-FUNC-005). **Recommended against,
      and recorded here so the decision is visible rather than forgotten.**
      This system's discipline is that a figure carries its caveats —
      `never_counted`, `thin_evidence`, `sales_partly_unmapped`,
      `over_inclusive`. A builder that lets somebody pick columns and group
      them strips exactly that, and produces a number with no provenance,
      which is the thing `METRICS.md` exists to prevent.

## The first hosted run (0122, 0123)

Staging exists: `culinarycoreos-staging`, `ap-southeast-1`, all migrations
applied. Pointing the control suite at it for the first time — the step
`DEPLOY.md` §1 has described since before there was a hosted project to run it
against — turned **19 checks red that had never been red in CI**.

- [x] **A grant without a revoke means nothing on a hosted project.** 87 of
      121 migrations end with `grant select on x to authenticated` and no
      `revoke` first, because locally a new table starts with no privileges.
      A hosted project's `alter default privileges` grants all on every new
      table to `anon` and `authenticated`, so those grants added nothing to
      what was already there. 148 of 163 tables differed from local; `anon`
      had gained SELECT on 145, `authenticated` DELETE on 51, UPDATE on 25,
      INSERT on 14. Nothing had been lost anywhere. Fixed in 0122.
- [x] **The same thing one layer up, on functions.** PostgreSQL grants
      EXECUTE to PUBLIC by default. `drain_outbox` and `attempt_delivery`
      were callable by any signed-in user — the scheduler's job, out of the
      scheduler's hands. 35 functions, fixed in 0123.
- [x] **No data was exposed, and that was tested rather than assumed.**
      Row-level security is on for every table an authenticated user can
      write to, with no exceptions, and it held in every probe: an owner
      rewriting their own AI allowance changed 0 rows, the parameter audit
      trail refused outright, and a signed-out visitor reading employees,
      takings, suppliers and organisations got 0 rows from each. Three
      policies in the schema are reachable by `anon`, all three the allergen
      registry, which is public reference data by design. The loss was depth:
      the model wants a privilege *and* a policy to agree, and only the
      policy was arguing.
- [x] **The suite could not run against a hosted project at all.** Its
      fixtures read `where name = 'Demo Kitchen'`, which only `seed.sql`
      creates, and `db push` applies migrations and no seeds — while
      `DEPLOY.md` is explicit that `seed.sql` must never be loaded on a hosted
      project, since it carries a demo owner whose password is in this public
      repository. The fixtures create the venue themselves now. Two allergen
      checks had the same shape: one failed on an empty `products` table while
      the one above it passed vacuously over the same empty table.
- [x] **`63_the_privilege_boundary.sql`**, so the next occurrence is caught
      rather than reasoned about. It sweeps every table in the schema rather
      than a list. The hosted defaults belong to `supabase_admin` and no
      migration running as the project role can remove them, so the guarantee
      is "not unnoticed", not "not again".

> **A green CI run says nothing about a hosted project.** Three drafts of 0122
> were wrong before one was right — a blanket revoke reached views and
> exposed the scheduler's job list; a list derived from `has_table_privilege`
> stripped the 24 column-level grants `employees` depends on, because a table
> privilege being absent is exactly what a column-granted table looks like.
> Each was caught by the suite, and none would have been caught by reading
> the diff.

## Open questions for the user

Three of these block work that is otherwise ready to start. They are
questions rather than recommendations because guessing produces something
that has to be unbuilt, and unbuilding an integration is more expensive than
waiting for an answer.

### Blocking

- **Notification channel.** The outbox, retry, backoff, origin allow-list and
  per-person preferences are all built and tested; the WhatsApp adapter
  drains its queue correctly in dry run. Nothing has ever been sent, because
  sending needs a decision and then credentials: WhatsApp Business via Meta
  (an approved template and a business account), email via a transactional
  provider, or both. **Which, and whose account?** Until that is answered an
  invitation is not emailed, an approval request does not reach the approver,
  and a purchase order marked "ordered" transmits nothing to the supplier.
- **Deployment target.** Vercel builds and deploys every pull request, so the
  front end has a home. What has never been decided is where the *database*
  lives in production — a hosted Supabase project, self-hosted Postgres, or
  the existing project promoted. The failure mode to watch for either way is
  a build that succeeds without environment variables and serves the mock
  catalogue as though it were real data. ~~Nothing asserts against that
  yet.~~ CI now does: a production build with the variables stripped must
  fail, and must fail on the guard in `vite.config.ts` rather than by
  accident. Outside that one path — `pnpm dev`, a preview deploy — a banner
  states it on every screen instead.
- **POS and accounting.** Named here rather than guessed at. Earlier passes
  of this document carried recommendations — QuickBooks and Xero at launch,
  Zoho Books secondary, integrate payments through a POS rather than
  building them — and those are reasonable opening positions, but none of
  them is a decision and none should be built against until one is. **Which
  POS first?** is the question that actually gates work, because the sales
  import already exists and has no counterpart to import from.

- **Where the selling entity is incorporated, and whether it will sell
  outside Indonesia.** This decides the payment provider and nothing else
  blocks the billing integration. Stripe does open Indonesian accounts —
  settling IDR by virtual-account transfer — but an Indonesia-based Stripe
  account **cannot take cross-border transactions at all**, so it works until
  the first non-Indonesian customer, who then has no way to pay. If the
  invoicing company is Indonesian and the product is meant to sell abroad,
  that is a corporate-structure decision before it is a technical one. The
  database half of billing is built and needs no answer to this (0121); the
  webhook and checkout cannot start without one. See
  `docs/programme/DEPLOYMENT_AND_BILLING.md`.

### Not blocking, but worth answering before the pricing is printed

- **Target launch markets**, which set the tax, currency and compliance
  defaults — VAT against Indonesian PPN, UAE WPS payroll rules against the
  Indonesian equivalents. The schema is market-neutral today and the
  regulations it encodes are EU; a venue outside the EU inherits rules that
  may not be theirs.
- **The name**, **the pricing model**, and **bring-your-own-key against the
  platform key** — all three have written recommendations in
  `docs/commercial/`. The AI key question is built both ways and needs no
  further decision to ship; the other two are yours.

### Simphony-grade dashboard (from the R&A research in docs/research/)

- [x] **The dashboard leads with the money, over a period you choose** (0136).
      The research into Oracle MICROS Simphony found its dashboard leads with
      a single tile — net sales *today vs same-day-last-week vs
      same-day-last-year, with variance* — and that CCOS computed every part
      of this and showed none of it. `financial_summary(from, to)` sums the
      venue P&L (`unit_profit_daily`) over one range; the dashboard asks three
      times, for the chosen period, the one before it and the same period a
      year ago, and sets them side by side with the variance.

      The one subtle rule — what "the same period last year" means — stays in
      the period engine (`sameTimeLastYear`), not re-derived in SQL, the same
      discipline that keeps `venue_date` from existing twice. Both comparison
      columns are clipped to how far the current period has run: an eighteen-
      day month is compared against the first eighteen days of the month
      before, not a whole finished month, which would read as a collapse that
      is really just the calendar. That clipping took the demo's "vs previous"
      from a misleading −43% to a fair −13%.

      `financial_summary` is invoker-rights over a `security_invoker` view, so
      a reader with REVENUE but not PAY sees revenue and a blank labour line;
      money-readers only, scoped to the active venue. Proved by 10 checks in
      `supabase/tests/75_*.sql`, two verified by breaking the function —
      averaging the daily averages instead of weighting by covers (16,667 vs
      15,000), and dropping the venue scope (another venue's takings leak in).
      The range assembly and variance are 8 unit tests in
      `financial-compare.test.ts`.

- [ ] **The demo has revenue but no costs, so every financial report reads
      100% margin.** *Half done (2026-11-22):* `seed_financials.sql` posts pay
      rates and clock-ins, so labour, payroll, productivity and labour against
      revenue are real. **Cost of goods is still empty**, on purpose: valuing
      usage needs a per-stock-unit cost the demo has for 9 of 361 products.
      *Re-checked 2026-12-06:* the unit is not the obstacle — for 3,360 of
      3,402 theoretical-usage lines the usage unit is the unit
      `nett_price_per_unit` is quoted in. Three things are: the menu mix
      (Apr–Jun 2025) does not overlap the takings (Sep–Dec 2026); it is food
      only, so the bar would stay uncosted; and every USAGE movement draws
      stock down, so costing 70 days of usage against 80 receipts drives
      every product negative on the inventory and stocktake screens. Doing
      it properly means seeding matching purchases too, which moves the AP
      and supplier reports. Its own piece. Found building the above. 250 takings over 70 dates, but
      zero clock-ins (no labour cost) and zero usage movements (no cost of
      goods) — `labour_cost_daily` and `cost_of_goods_daily` are empty, so
      `unit_profit_daily` shows revenue, no cost, and gross profit equal to
      revenue. The reporting is correct; the demo does not exercise the cost
      side. **Next:** a `seed_financials` that posts pay rates, clock-ins
      against the shifts, and usage from `sales_usage_theoretical`, so cost of
      goods, labour-against-revenue, profit-by-outlet and the new comparison
      all show a real P&L.

## Simphony plan: four reports' worth of questions, and the dashboard's next step (#36)

- [x] **R1 Sales variance, R2 by weekday, R4 posting calendar** (0141, test 80,
      15 checks). A day against the same weekday 7 and 364 days before; seven
      weekday rows averaged over the days that traded; every date marked
      POSTED, PARTIAL, MISSING, FUTURE or NO_OUTLETS. Three Reports tabs.
- [x] **D2 Sales against the forecast** (0142, test 81, 9 checks,
      mutation-tested). Fifteen days of posted beside forecast on the
      dashboard, money-readers only. Days nobody posted are left out of the
      pace rather than counted as nothing; different outlet sets and thin
      forecasts say so. Browser-checked with live data.
- [x] **D4 Drill-through.** Every money-card line and the forecast card open
      the report that explains them over the same period
      (`/reports?tab&from&to`). Unknown tabs and bad dates fall back to the
      default. Two keyboard-suite tests, which CI runs.
- [x] Every report exports through the shared CSV / PDF / Word / Excel menu.
- [x] "last handover <date>" on the unit tiles is the seed's real today, so
      the visual suite now masks it like today's date. Before this, the
      dashboard baselines would fail on any day other than the one they were
      taken.
- [x] **D3 customisable dashboard and L1 report library**, built together on
      one table, `screen_layouts` (0143, test 82, 13 checks, mutation-tested):
      a role's default (written by whoever may write Admin) or a person's own;
      nobody reads another's; a layout never grants anything, since every tile
      and report keeps its own gate. Dashboard: Customise, Save for me, Use
      the default, Save as a role's default. Reports: find, browse by
      category, pin to My reports, arrange. Keyboard-suite tests for both.

## Programme P0: a safe first deployment

The working list is `docs/IMPLEMENTATION_CHECKLIST.md`. The detail is there.

- [x] DEPLOY.md is true again. It has a production order (§0) and an
      Operations section. A readiness sheet lists every setting and secret
      by name.
- [x] A crash shows a way out, not a blank page. Every crash passes through
      one scrubbed function, ready for an error-reporting provider.
- [x] The "sample data" banner is tested. A deployment is smoke-tested by
      script, and CI runs the same checks.
- [x] Backup and restore rehearsed: a dump of staging restored with every row
      count identical (`docs/RUNBOOK_BACKUPS.md`).
- [ ] Waiting on the owner: an error-reporting provider (P0.5), and the
      Vercel production variables (P0.8).

## Programme P1: accounting and accounts payable

- [x] Decided: CCOS exports to an accounting package and keeps no ledger
      (`docs/DECISIONS.md`).
- [x] AP ageing counts days by the venue's calendar (0144).
- [x] Every invoice line knows its account, or says which one it is missing.
      An approved invoice exports once, as a balanced journal; only a failed
      export is tried again (0145, Purchasing → Accounting).
- [ ] Waiting on the owner: Xero or QuickBooks, and a sandbox (P1.5).

## Programme P2: POS

- [x] A till's export file is imported from the Takings tab. Every row is
      checked first, and one bad row refuses the file with the reasons. The
      same file is never read twice, and a day typed by hand is never
      overwritten (0146, `docs/POS_IMPORT_CONTRACT.md`).
- [x] The dish sales import refuses the same file twice.
- [ ] Waiting on the owner: which POS, and API access for a live adapter
      (P2.5).

## Programme P3–P5 (first pass)

- [x] SevenRooms: its API is open only to approved partners, and nothing
      public says what may be read (`docs/SEVENROOMS.md`). No guest schema
      is guessed at.
- [x] A room is sellable only after a passing inspection. A direct update
      can no longer skip one (0147).
- [x] Rota:
      - availability is read in the venue's hours;
      - staff can take open shifts from the portal;
      - swaps tell a manager;
      - overtime against the contract is flagged (0148,
        `docs/WORKFORCE_GAPS.md`).

## Programme P5.2, P6, P7.1

- [x] Recruitment: a candidate moves from an approved request to employee
      only through decisions a person makes. Rejections carry a reason.
      Personal data is cleared on hire and erased after the retention period
      (0149).
- [x] Approval limits say they are placeholders until the venue sets them
      or confirms them (0150).
- [x] An order goes to the supplier only once it is approved, and the screen
      says what was actually sent (0151). This also fixes approvals made from
      the app, which had been refused for lack of a venue.
- [x] Failed messages are listed in Settings → Messaging with a Retry button
      (0152).
- [x] A demo venue says so on every screen. An owner removes the invented
      figures in one action that cannot reach real ones (0153).
- [x] Settings → Integrations shows every integration's state, last
      activity and errors, and never a key (0154).
- [x] Scheduled reports: profit and labour, daily, weekly or monthly, in the
      venue's hours. Each run renders as its author and is kept as a CSV,
      announced in the app. External delivery waits on channel keys (0155).


## HCOS

- 2026-12-07 Repository created; module specs and tickets imported (30 modules)
- 2026-12-07 PLT-001 Monorepo and CI: done
- 2026-12-07 PLT-010 SECURITY.md and dependency register: done
- 2026-12-07 CulinaryCoreOS eff248e ported in with fresh history
- 2026-12-07 PLT-003 Design tokens package: done (package and tests; the app switches to it in PLT-004)
- 2026-12-07 PLT-002 Tenancy base schema and RLS: done (met by the ported schema; evidence in the ticket)
- 2026-12-07 Ticket audit of the ported code (docs/modules/AUDIT.md): PUR-001, PUR-002, PUR-004, AUD-001, INS-002, INS-006, NOT-003, INT-004 met with evidence and ticked
- 2026-12-07 HAC-003 Readings and pass-fail: done (0156: breach decided in the database; suite 1,889 checks passing)
- 2026-12-07 SRF-002 Nesting and cycle guard: done; CST-003 Dependency graph and cycle detection: done (0157; suite 1,902 checks passing)
- 2026-12-07 IAM-010 Permission change audit: done (0158; suite 1,928 checks passing). IAM-006 partly: role change and removal through server functions
- 2026-12-07 IAM-006 Server-side membership flows: done (0158, 0159; suite 1,949 checks passing)
- 2026-12-07 RCP-004 Status workflow and approval: done (0160; the executive chef signs off, per the owner; suite 1,976 checks passing)
- 2026-12-07 NUT-001 Nutrition calculation engine: partly. Unit-aware, cascades through preparations (0161; suite 1,981 checks). Workbook comparison awaits example figures.
- 2026-12-07 PRD-002 Unit conversion engine: done (0162; suite 1,987 checks passing)
- 2026-12-07 IAM-005 Per-role database tests: done (tests/102; 0163 closes viewer-with-WRITE on Pay; suite 1,997 checks passing)
- 2026-12-07 CST-008 Unit conversion tests: done (fixture table g, kg, ml, l, ea, bunch, both directions; no table touched)
- 2026-12-07 PRD-003 Waste factor with history: done (0164: a Ref% change carries a reason to ref_percent_changes; over 50 warns on screen; suite 2,012 checks passing). Gap: a recipe line keeps its own Ref%, copied when the product is picked, and changing it inside a recipe needs no reason yet)
- 2026-12-07 CST-002 Core formulas with decimal.js: done (every SRS Appendix A example in engine/appendix-a.test.ts; A.1 product formulas moved into the engine and the product editor's float arithmetic onto them). The appendix's A.2 line example (62.50) charges the trim twice; the engine gives 50.00 on purpose and the test says why. A.3's 33.07 % depends on the price being rounded to 90.48 first; unrounded it is 33.08 %.
- 2026-12-07 RCP-003 Cost summary panel: done (engine/cost-summary.ts: the panel's arithmetic and the band rule, tested against Appendix A.3 and at every band edge). A dish with no menu price showed 0 % in the green band; it now reads No price. The dashboard, recipe list, collections and price impact still pass a 0 for an unpriced dish.
- 2026-12-07 IAM-008 VIEWER UI: done (tests/viewer.spec.ts signs in as the seeded viewer@culinarycore.local: no Save, create or delete on the catalogue lists and editors, and the database refuses the same viewer's update, insert and delete). Found: the recipe and preparation editors offered a viewer Add ingredient, Add step and the step controls; the ingredient table had a read-only mode nobody passed. The editors' other inputs stay typeable for a viewer, with nothing to save them.
- 2026-12-07 SRF-004 Where-used and impact: done (engine/where-used.ts: each parent marked direct or through which preparation, and given the editor's unsaved state, what saving it would do to each parent's cost, from the real cascade run on a copy; on the preparation and product editors).
- 2026-12-07 NUT-001: four reference dishes from yves as fixtures (engine/nutrition-reference-dishes.test.ts). Web figures, not the workbook; the owner no longer has the workbook, so NUT-001 is done on these. Three dishes' kcal are their 4-4-9 macro sum; the cod dish's 400 kcal is not (its macros make 467). The sirloin plate, built from the shipped composition table, lands within 3 % on energy and 31 % under on carbs.
- 2026-12-07 SRF-003 Batch scaling and prep sheet: done (engine/batch-scaling.ts: by multiplier or to a quantity in any unit the batch converts to; the prep sheet takes it from the address, ?x= or ?make=&unit=, and prints a banner naming the scale and the recipe's own batch).
- 2026-12-07 IAM-003 Cost and price isolation migrations: done (0165: a Costs section, granted only by the person's direct superior through employees.manager_id, or an owner; never by role, never to yourself, never more than you hold. 0166: every cost and price column of products, product_suppliers, recipes, sub_recipes and both line tables moved to *_costs tables readable with Costs; six views rebuilt over them; a save without Costs keeps the old figures and marks the dish needs_recost; the price's edit history reads with Costs too. Suite 2,051 checks passing from empty). Found: a cost-only cascade save skipped the version check once the costs stopped being columns, and then did not move the version on, so a second stale save was accepted; fixed in 0166 §10. Deleting a dish without Costs failed, because each cascaded line delete tried to mark the vanished dish stale; fixed. Removing a member left their member_access rows, so a re-invited cook came back holding the Costs or Pay a previous superior granted; 0165 §5 now deletes them. Admins can still demote or remove somebody holding Costs. The PRICE_MOVED notice no longer carries the prices. Cost tables are published to Realtime. Gaps: the screens still show 0 where a cook's costs are hidden instead of saying so, and needs_recost is shown nowhere; only owners hold Costs after this, and a superior who is not an administrator has no screen to grant it from; supplier pack prices stay with Suppliers, which every CHEF gets by role (IAM-002); purchasing, invoices, stock movement costs and reports are not under Costs.
- 2026-12-07 IAM-003 follow-up, costs on screen: a reader without Costs now sees a dash, titled "granted by the person you report to", wherever a cost, buying price, line cost or food-cost percentage was printed (lists, editors' cost panels, ingredient lines, where-used, dashboard, menu engineering, production, menus, command palette, printed and exported sheets), instead of the zero it arrives as. A dish or preparation marked needs_recost says so in its cost panel. Selling prices stay visible. Proved by `tests/costs-hidden.spec.ts` (viewer sees the notice and no figures; owner sees figures), watched failing with the hook forced open. Gaps: the Suppliers default for CHEF (IAM-002) and a grant screen for a superior who is not an administrator.
- 2026-12-07 IAM-003 follow-up, the grant screen: 0167 `costs_grants_i_decide()` lists the people whose Costs grant the caller may write (direct reports through `direct_superior_of`, or every non-owner member with a staff record for an owner) and what each holds; the Human Resources page shows them as a Costs card, offering no level above the caller's own. Before this a head chef who was not an administrator could write the grant and had no way to see anyone's. 105 (6 checks, one watched failing with the superior condition removed); `tests/costs-grant.spec.ts` grants the viewer reading and asks the database (watched failing with the write removed). seed.sql now links the viewer to a staff record.
- 2026-12-10 PLT-004 App shell: done. Layout B as yves picked it: an icon rail of the six groups (44 px targets) and a panel listing the current group's pages; collapsing leaves the rail. The rail item links to the group's first page rather than only swapping the panel, so the panel never describes a place you are not. Venue, search and theme stay in the header for now.
- 2026-12-10 PLT-005 Sign-in page: done. Option A as yves picked it: split screen, the product on a panel dark in both themes, the form following the theme. Adds "Email me a sign-in link" (never creates an account); "Forgot password?" sends the same link, because there is no screen yet to choose a new password. Forgot password sits under the field so Tab still goes Email, Password, Enter (keyboard.spec caught the first draft).
- 2026-12-10 IAM-002 Per-area permission seed: done. 0168 moves the role defaults out of seed_member_access's CASE into `role_section_defaults` rows (the function now reads the table, so a later default is an UPDATE), changes CHEF's Suppliers default from WRITE to READ, and makes supplier prices (current and history) readable only with Costs or with write on Suppliers. SRS 4.15 now carries the generated default matrix. 106 (9 checks) and 102's viewer row; watched red with the old price policy. The first draft of 106 passed against the old policy because the test venue had no price history row; it now inserts one. Existing members' grants are not changed. Gap: purchase orders and invoices still show unit prices to anyone with Purchasing.
- 2026-12-10 IAM-004 Payroll table isolation: done. 0169: pay rates and payroll lines are readable only inside a pay read (`hcos.pay_read`), which an API caller can open only through `read_pay_rates` / `read_payroll_lines`; each writes a `pay_reads` line per venue read (append-only, owners and administrators read it). Staff read their own rate, and their own line once the run is exported. Owner-only default was already true (Pay is never seeded by role). 0114's `for all` write policy on payroll_lines was a second read route and is split into insert/update/delete. The app reads through the two functions; setPayRate reads its row back through the door. 107 (13 checks), pay-read.spec.ts; watched red with the gate removed, the log emptied, and the app reading the table directly. Found: the first draft logged under the caller's default venue, which for a member of staff is their empty sign-up venue, so Pat reading their wage was recorded where Demo Kitchen's owner would never see it. Gap: labour-cost figures read rates through pay_rate_on (now a definer with the same section test) and those reads are not logged.
- 2026-12-10 IAM-001 Permission model audit: done. docs/modules/identity-rbac/AUDIT.md: roles, the SPEC permissions mapped to sections, policy coverage (187 tables, all RLS; 150 with read rules), eight findings (four fixed in PRs 29/30, three open, one by decision) and the UI gaps. Nothing applied.
- 2026-12-10 AUD-002 Entity version store: done. 0170 entity_versions: a full snapshot (header and lines) of a product, recipe, sub-recipe or menu per save, numbered from 1 per entity, immutable even to the table owner, kept after the entity is deleted. Taken by deferred constraint triggers so one save of header plus lines is one version; a save that changes only the lock counter or updated_at is none. Existing rows get version 1. Costs are not in snapshots (they are not on these rows, 0166). Also adds the missing product_supplier_costs read rule (IAM-001 finding 5). 108 (11 checks); watched red with the comparison removed and with the immutability trigger dropped. Compare/revert and a history screen are the next AUD tickets.
- 2026-12-10 RCP-001 Recipe schema and CRUD: done; SRF-001 Sub-recipe schema and editor: done. Checked with the other 15 'looked built' P0s in docs/modules/P0_VERIFICATION.md; the rest are partial, blocked on the workbook fixtures, or need a decision.
- 2026-12-10 CST-001 Extract cost-engine package: done. packages/cost-engine (@hcos/cost-engine 0.1.0): cost arithmetic and unit conversion moved out of apps/web/src/engine with their 66 tests; the app re-exports them so no import moved. README, examples/cost-a-dish.mjs, and scripts/clean-install.mjs, which packs the tarball, installs it into an empty folder with npm and runs the example there; CI runs both. Found: decimal.js's default import does not type-check under NodeNext, so the package uses the named export. Gap: the cascade graph still lives in the app (it walks app types); no licence chosen for publishing.
- 2026-12-10 ALG-001 Allergen model and declarations: done. 0171: products carry contains (allergens), may_contain and free_from; a code in both a present state and free from is refused, contains removes the same may-contain, and free from is refused while allergens need review. Recipes and sub-recipes inherit may-contain from their lines, worked out by deferred triggers at commit and never authored. custom_allergens lets a venue add its own (no shadowing a regulatory allergen, no delete). Product page has a per-allergen four-way control (not declared / contains / may contain / free from) and adding a venue allergen; the recipe allergen panel shows may-contain. 109 (17 checks), allergens.test.ts, allergen-states.spec.ts; watched red with the state and inheritance triggers dropped and with the app not saving may-contain. axe caught role=table without rows on the first draft. Gaps: labels and recipe sheet do not print may-contain; custom allergens show their code, not their name, outside the product page.
- 2026-12-11 RCP-002 Ingredient line grid: done (lines reorder by drag or by arrow buttons and renumber; a line can carry a group label, shown as a heading with a subtotal; 0173 refuses an untidy label and carries it through apply_cascade, which before this would have dropped it on the next cost update. Optional lines dropped by yves. Group headings are not yet on the printed card.)
- 2026-12-12 CST-004 Cascade propagation: done. Re-costing 1,000 dishes on screen takes under 0.1 s (engine/cascade.bench.test.ts, with a run-twice idempotency check). Saving them took 9.2 s against the 10 s bound; 0174 brings it to about 6.5-7.2 s (access check as plpgsql so its plan is kept, may-contain refreshed once per card per statement, a card's lines inserted in one statement). supabase/bench/cascade_1000_dishes.sql repeats the measurement. Also fixed test 99, which ordered two same-transaction events by where they landed on disk.
- 2026-12-12 ALG-002 Inheritance engine: in progress. Found two gaps by trying them: a product given peanuts by a plain UPDATE left every dish using it saying it had none, and UPDATE recipes SET allergens = '{}' on a dish with crustaceans in it committed. 0175 derives contains from the lines at commit (adding, never silently removing) and refuses taking off an inherited allergen, naming the ingredient. 113 covers it (two levels deep, from 5 g of a 10 kg batch); 109 adjusted, it had cleared an inherited allergen without complaint. The 1,000-dish save is 8.7 s with this, from 7.2 s. GAP: a supplement (an allergen a person adds beyond the ingredients) is dropped by the next re-cost from the screen, which sends only what the lines bring; there is no screen control to add one either. Keeping one needs the declared list stored apart from the derived one, which is a data-model decision. 113 asserts the gap as it is.
- 2026-12-12 ALG-003 Offline allergen cache: in progress. Found by trying it: with the database out of reach, a signed-in venue was shown the built-in demo dishes and their allergens as if they were its own, because the stores started on the demo catalogue and a failed load left it there. Stores now start empty when there is a database; a banner says the catalogue could not be loaded. Each load saves an allergen list on the device (names, contains, may contain, needs checking; no costs), keyed by venue and person, cleared at sign-out, shown on Allergens Offline with its time and "Not live". Proved in the browser for a connection lost after load and the database unreachable at start. Not proved: a cold start with the device offline (needs PLT-007's offline layer) or iOS (PLT-008).
- 2026-12-12 ALG-004 Allergen filter and badges: done. Recipes list has an "Avoid allergens" filter: it hides dishes that contain an avoided allergen, and by default those that may contain one too (a person can show those, marked), and says every time it is on that this is not a free-from claim. Station mode (header button, kept per device) writes every allergen out in full, large, bordered, no colour meaning, no "+N" overflow; axe's AAA contrast rule passes in light and dark. Falsified: filter removed, and station badges in amber on cream; both red.
- 2026-12-12 NUT-002 Panel display and RDA: in progress. The nutrition panel shows per 100 g and per portion side by side with the percentage of a reference intake: EU 1169/2011 Annex XIII (also the UK's) by default, salt as sodium x 2.5 with the regulation's own footnote; US Daily Values (21 CFR 101.9) built in, declaring sodium. Per 100 g of a dish is of its ingredients as weighed, before cooking loss, and is left blank with a reason when an ingredient is measured by volume or count. Choosing the reference per venue needs it stored, which is a data-model question, asked.
- 2026-12-12 RCP-008 Kitchen and manager PDFs: in progress. The recipe sheet prints a kitchen copy (the default: no cost column, no cost or price section) or a manager's copy with costs, which only someone who can see costs can choose; both carry a QR code to the recipe in the app (qrcode-generator, MIT). Branding waits on the branding decision. Found while testing: the e2e checks that sign in as a second user skip themselves unless VITE_SUPABASE_URL is in the shell, so a plain local run silently skipped 17 of them; they pass when it is set.
- 2026-12-12 AST-001 Audit existing asset features: done. docs/modules/asset-management/AUDIT.md. The register, plans, work orders, meters and health views from 0055 cover the spec's register and part of whole-life cost; tags, documents, calibration, parts, disposal and audits are missing. GAP: an asset's purchase cost is readable by anyone with Maintenance read, without Costs (114 asserts it as it is). GAP: an asset can be hard-deleted with no record and no approval; its work orders lose their asset and its maintenance plans are deleted with it.
- 2026-12-12 PRD-001 Product schema and CRUD: in progress. Found by trying it: as a venue owner, through row security, deleting a product with stock movements succeeded and the foreign keys cascaded its stock movements, lots, stocktake lines and contract prices away (a ledger is append-only by grant, and a cascade ignores grants); receipts, invoices and orders kept a null product. 0176 refuses deleting a product anything refers to and says to archive it (Discontinued); one nothing refers to can still be deleted. 115 covers it, including a wiring check that fails when a new table referring to products is not in the list. Still to do: the column check against the workbook's structure.
- 2026-12-12 PRD-001 (continued): the same defect on dishes. Deleting a sold dish, as a venue owner through row security, cascaded its sales lines, production plan lines and status history away. 0177 refuses deleting a dish that was sold, planned, named in an incident or moved off its first status; one with only its creation event can still go. 0176 and 0177 both stand aside when the whole organisation is deleted, and lock the row before looking. 116 covers it.
- 2026-12-12 ALG-002 Inheritance engine: done. 0178 adds declared_allergens to dishes and preparations; the screen's re-cost no longer drops a chef's own allergen (113's GAP check is now a pass asserting FISH is kept). The allergen panel has 'Add an allergen by hand', with ingredient allergens ticked and locked. Linux visual baselines for the lists were stale since ALG-004 moved the station-mode label to 2xl, and are retaken here.
- 2026-12-12 NUT-002 Panel display and RDA: done. 0179 adds organizations.nutrition_reference_code (EU_FIC default, US_FDA), changeable by owners and administrators only and recorded in the field audit; Settings, Venue has the choice and every nutrition panel reads it. 117 proves it, run under row security.
- 2026-12-12 WSP-008 Consent gate for people data: done. 0180 adds people_data_invite_authorisations (owner of this venue only, per kind of person, stamped by the database, withdrawn rather than edited or deleted) and require_people_data_in_invites(), the gate the invite feature (WSP-004) must call. Settings, Venue shows the standing sign-offs and their history; owners allow and withdraw there. 118 proves it under row security, including an administrator being refused and an owner elsewhere being refused.
- 2026-12-12 AST gaps 1 and 2 closed (0181): asset purchase cost moved to asset_costs behind Costs (asset_health blanks it for others; the repair-or-replace verdict says the cost needs cost access instead of 'not recorded'); an asset with a history is refused deletion and set to Disposed, with status, name and criticality field-audited. 114 proves both under row security.
- 2026-12-12 AI-001 Workbook import tool: done. Parsing and the preview were PRD-005; 0182 adds the rollback. Each import is remembered with the records it created; Products shows the last three imports, and Undo removes what nobody has changed since, newest first, and lists by name what it kept and why. 119 proves it under row security; the e2e imports the generic workbook and undoes it, leaving the demo database as it was.
- 2026-12-12 Fields shown: done. 0183 adds organizations.hidden_list_fields (owners and administrators, audited, a check naming every key the app knows). Settings, Venue: untick the optional columns of the products, preparations and dishes lists. Display only. Allergens can be hidden from the dishes list only, and come back while an allergen filter is on; the dish, its printouts and labels always show them. 120 proves the refusals; e2e route-intercepted.
- 2026-12-12 HAC-004 Corrective action verification: done. 0184: who recorded a HACCP check, and who countersigned it and when, are stamped by the database; nobody countersigns their own; a record is countersigned once and is then closed; what was read is never edited (corrective action may be added to until countersigned). Found by trying it as chef@: all seven of those went through before. 95 and 19 updated for the stronger rule. The hygiene records tab tells the recorder it needs someone else.
- 2026-12-12 HAC-005 Cooling log: done. 0185 adds cooling_status (next reading, when it is due, overdue, from the venue's limits) and makes finishing a batch with a missed stage, or before an in-limit final reading, a breach that needs a corrective action. Found by trying it: a batch seven hours in with no six-hour reading finished clean. Who started a batch and who read it are stamped. Hygiene, Cooling: start a batch, countdowns to each reading (overdue first, in red), record, finish.
- 2026-12-13 ALG-006 Change alerts: done. 0186-0187: when a dish's contains or may-contain set changes, the chefs get an ALLERGENS_CHANGED notice saying what moved (one per save, listing every dish it moved; discontinued dishes tell nobody). The matrix records each issue (who, when; appends only) and allergen_matrix_state lists dishes changed since; the matrix page says 'needs re-issuing' with the dishes, and 'Mark as issued'. recipes.allergens and may_contain join the field audit.
- 2026-12-13 HAC-006 Severity alerts: done. 0188-0189: breaches are graded from their sheet (CCP sheets start critical), the grade cannot be lowered, and each venue has a route per grade (critical/high to managers, medium to chefs, low on the record only; critical always tells somebody). HACCP_CRITICAL is always delivered through quiet hours. A cooling breach is critical, and a sweep every 5 minutes tells the managers about an open batch whose stage passed unread, once per stage. Notices about HACCP are filed under Hygiene. Gap: the duty manager is every ADMIN, not whoever is on the rota.
- 2026-12-13 HAC-001 Points and equipment: done. 0190: per-country limit templates (EU, GB, US; each names its instrument or guidance), the venue's monitoring points (limits in order, at least one limit, equipment from the maintenance register in the same venue, field-audited), and adopt_haccp_limit_template, which adds missing kinds and overwrites nothing. Hygiene → Points tab: adopt, edit limits inline, link equipment, and see where each limit came from or that it was changed.
- 2026-12-13 HAC-002 Task scheduler: done. 0191: venue shifts for checks (Morning/Evening by default, overnight allowed), a task ledger generated hourly for today and tomorrow (per shift, per day, per week/month/quarter/year; nothing for as-needed), completed by the record that covers it, with DONE/late/DUE/MISSED in haccp_task_status. Tasks cannot be updated or deleted. The Due tab shows today's checks and those missed in the last week; filling one in carries its day and shift.
- 2026-12-13 ALG-005 Menu matrix PDF: done except branding, which is on hold (venue name only). The matrix lists dishes on the menu (ACTUAL/UPDATE) by default, shows may-contain separately (it was missing entirely), offers a by-allergen layout, prints in landscape with a header (venue, date, scope, re-issue instruction), and 'Print and mark as issued' records the issue before the dialog opens. The PDF is the browser's save-as-PDF, as for every other document.
- 2026-12-13 AST-002 Unify HACCP equipment with assets: done by design. HAC-001 (0190) made monitoring points reference the maintenance asset register; no separate equipment record exists to migrate. The ticket's STOP for approval is covered by yves's instruction to proceed without approvals.
- 2026-12-13 AST-003 QR tags and labels: done. Each asset has a page (/maintenance/assets/:id) that leads with 'Report a fault' and its open jobs. /maintenance/assets/labels prints tags (code, name, location, QR to the page). Scanned signed out, the app shows sign-in at the same address and then the asset. No migration.
- 2026-12-13 AST-006 Warranty and contract alerts: done. 0192-0193: a daily chase tells the owner when an asset's warranty, a contract's end, or an auto-renewing contract's notice date is within 90, 30 or 7 days. Each threshold is told once per date (a changed date is told again); reaching a tighter threshold first sends only that one; disposed assets and past dates tell nobody. The asset page counts the warranty down.
- 2026-12-13 AST-005 Calibration schedule: done. 0194: calibration_plans (default the FSA Safer Food Better Business probe check: monthly, within 1 °C of iced or boiling water), calibrations ledger (pass is a generated column against the plan's tolerance, which the form cannot override), calibration_due (FAILED stays until a pass, then OVERDUE/NEVER/DUE_SOON/OK). A failure raises a SERIOUS incident even when the person recording it has no hygiene access. Calibration tab on Maintenance.
- 2026-12-13 AST-004 Asset documents: done. 0195-0196: private asset-documents bucket (read/write by maintenance access, paths <venue>/<asset>/<file>), asset_documents register (never deleted; only title, kind and expiry correctable; the row must point into the asset's own folder), daily chase at 90/30/7 days to the duty manager, quiet once a later document of the same kind outlasts it. Documents section on the asset page; links signed for 5 minutes. Note: the local stack runs no storage container, so the e2e answers the storage calls itself.
- 2026-12-13 CST-005 Margin hierarchy: done. packages/cost-engine resolveSecurityMargin(): recipe over category over organisation; a 0 is a decision, a blank falls through; outside 0-100 % is refused, not clamped. Returns the level it came from. No table touched: the app keeps only sub_recipes.security_margin_percent today, and storing category and organisation margins is a data-model change left for the ticket that wires it in.
- 2026-12-13 CST-006 Cascade preview report: done. The supplier price list import now shows, before anything is applied, the old and new cost of every preparation and dish the file reaches (dishes first, biggest rise first), names the dishes that cross the food cost line, and downloads the full list as CSV. It runs the real cascade on a copy, product by product in file order with the same product change the apply sends (priceChangeToProductChanges), and a unit test proves the result equals a full re-cost from the new prices. Hidden from people who cannot see costs. (Single-product preview already existed: PriceImpact and WhereUsed.)
- 2026-12-13 CST-007 Cost snapshots: done. 0197: one snapshot per venue-day (hourly job, once the venue's own day has begun; a costs editor may take today's early; a second call returns the first), copying every product's net price, preparation's batch cost and dish's cost of goods, menu price and food cost %, with names as they were. Immutable: select-only grants and a trigger that refuses updates from anyone. compare_cost_snapshots(a, b) returns both figures, the change, and whether the item existed on each day. Cost history card on the Food cost page shows only what moved, appeared or went, with CSV.
- 2026-12-13 AUD-003 Version compare view: done. Recipes and products show Compare versions: any two saved versions from entity_versions (0170), defaulting to the latest against the one before, with changed fields side by side and ingredient lines added, removed or changed (matched by line id, then by the ingredient they use, so a re-entered ingredient reads as changed). Bookkeeping fields and number formatting (0.10 vs 0.1) are not differences. No table touched.
- 2026-12-13 AUD-004 Revert as new version: done. On recipes and products, Compare versions offers "Bring back vN" when the later side is the latest version, so the comparison shown is exactly what it undoes. It fills the editor with vN's content (lines re-costed at today's prices; status, prices and the optimistic lock kept as they are now) and saves nothing; the ordinary Save then makes it the next version under every rule a hand edit meets. Test 131 proves the save is version N+1 that says what vN said, with earlier versions byte-for-byte unchanged.
- 2026-12-13 AUD-005 Audit search and export: done. Administration → Changes filters field_changes (0126) by record type, action, person (part of an email, or "no sign-in recorded") and dates, in the database rather than over the 200 rows on screen. The last day is inclusive. Dates the wrong way round are refused, not swapped. Download CSV pages through every match, up to 50,000, and says so if it stops. Withheld values and missing sign-ins are spelled out, and a value beginning = + - @ is prefixed with ' so a typed formula cannot run in Excel. No table touched; read under the existing policy.
- 2026-12-13 Gap: the other CSV exports (lib/csv.ts toCsv) do not neutralise formula-leading cells. The audit export does it in engine/audit-search.ts. Doing it in toCsv would turn negative numbers passed as strings into text, so it needs a pass over each export's callers rather than a one-line change.
- 2026-12-13 Gap (found by AUD-004's real-Save test): saving a recipe is three transactions: the header update, deleting the lines, and inserting them again (data/catalogue.ts updateRecipe → replaceRecipeLines). So one Save writes three versions, and the middle one shows the dish with no lines. If the insert is refused after the delete, the dish is left with no lines and the editor has already said "Recipe updated". Sub-recipes and products already save in one transaction through apply_cascade (0117). Recipes should too. Until then, a revert drops lines whose ingredient no longer exists, the one refusal it could otherwise trigger.
- 2026-12-13 Fixed the gap above (0198): a recipe now saves in one transaction through save_recipe(), so one Save writes one version and a refused line takes the whole save with it. Also widened recipe_costs.food_cost_percent and gross_profit_percent from numeric(6,3) to numeric(9,3). A dish costing more than 10× its price could not store its percentages, which the old save had been hiding behind a toast.
- 2026-12-13 LOG-001 Audit and reuse map: done. docs/modules/daily-logs/REUSE.md. A daily log is one per venue per day. Departments are its sections. It shows that day's handovers rather than retyping them, reads sales and covers from daily_takings, and uses the forecast's known_events as the spec's location_events (no second table). Permissions map onto the section grid: a new DAILY_LOG section, plus REVENUE READ on the sales rows in RLS. Weather is typed by hand until INT-008 settles a provider and its licence.
- 2026-12-13 LOG-002 Schema and RLS: done, data model awaiting sign-off. 0199 adds the DAILY_LOG section (role defaults ADMIN and CHEF write, VIEWER read, backfilled for existing members) and six tables: daily_logs (one per venue per day), periods with a person in charge, append-only data pulls, notes by department, follow-up links, and addenda. A submitted log and everything under it is locked, and corrections are addenda. A SALES pull needs REVENUE read as well, both to read and to write. A covers override needs a reason and keeps the pulled number. Stamps and authors come from the database. Test 133 (25 checks).
- 2026-12-13 LOG-003 Today's log screen: done. /daily-log (Operations → Daily log) has a day picker, header with status and who started or submitted it, the person in charge per service (from the staff list, or a typed name for agency cover), a summary that autosaves, notes by department, and the day's handovers shown read-only with whether each was acknowledged. Typing is kept on the device (engine/daily-log.ts) until the database has it and is restored on return, unless the server copy was saved later. The line under the box says "Saved" only once the database has confirmed it. Not yet: photos on notes (needs an attachment_parent value; a later ticket).
- 2026-12-13 LOG-004 Pull data: done. 0200 pull_daily_log_figures(log) takes covers (and sales, only for a caller with Revenue read) from daily_takings into daily_log_data_pulls, stamped daily_takings and the database's time. A day with no takings records covers as unknown, not zero. A covers correction is a new pull carrying the takings' payload plus the manager's figure and reason, and the log shows both numbers. Weather is typed in and stamped manual until INT-008 chooses a provider whose licence has been checked. Test 134 (9 checks).
- 2026-12-13 LOG-005 Events: done. The daily log shows events from its day through the week ahead and can add, edit and remove them. They are known_events (0107), the rows the sales forecast reads, so an event changed on the log changes the forecast. They belong to the venue, not to the log, so a submitted log doesn't lock them. Each event says what it does to the forecast (sets the covers, or adds to them). No table touched; written under known_events' existing rule.
- 2026-12-13 LOG-006 Submit and addenda: done. "Submit the log" asks first and says nothing can be changed afterwards. On submit, every input on the log goes read-only and an "Added after submitting" card takes addenda, each signed and timed by the database. The lock is 0199's trigger, so an edit from outside the screen is refused too (the e2e tries one). Submitted logs are kept for good, so the e2e takes a 1980s day no earlier run has used rather than trying to delete one.
- 2026-12-13 LOG-007 Share and PDF: done. share_daily_log(log, note) (0202) raises DAILY_LOG_SHARED through notify(). The app shows it to DAILY_LOG readers and the existing outbox emails it where an email channel is on. Its body is the digest: who was in charge, covers (both numbers if corrected), weather, summary, venue-wide notes. No sales and no single outlet's notes (DECISIONS). Only a submitted log can be shared. The print/PDF sheet at /daily-log/print uses the reader's own queries, so a reader without Revenue gets no sales on paper. Test 135 (9 checks). Email delivery itself still waits on a provider key (0070).
- 2026-12-13 VER-001 Rule-based checks library: done. engine/verifier.ts runs seven checks over saved HACCP readings, cooling curves and stock counts: impossible temperature, copied readings, completed before its day, completed late, cooling out of order, negative count, same shelf counted twice. No model, no connection, and no person named in any flag. Every check starts off. 8 unit tests; removing the shift match or the lower bound turns 2 red.
- 2026-12-13 VER-002 Flag queue and review UI, VER-003 Owner settings: done, data model awaiting yves's sign-off. 0203 adds a VERIFIER section, verifier_settings (seven checks, seeded off, owner only, field-audited), verifier_flags and verifier_flag_outcomes. Flags are append-only, one per finding: the database hashes the inputs and takes the venue from the record. Each flag gets one decision, a dismissal needs a reason, and nobody decides a flag on their own work. A check that's off can't raise a flag. /verifier runs the switched-on checks over the last week in the browser, shows the queue with no names or per-person counts, and holds the owner's settings. Test 136 (20 checks); breaking the own-work rule, the off rule or the settings trigger turns 3 red.
- 2026-12-13 IAM-007 Organisation switcher: done. The switcher (0118, VenuePicker) already changed venue in the database without signing out, and re-read the stores. A page's own state and the assistant's conversation stayed on screen under the new venue's name. Both now remount on a switch (keyed on the active venue in AppShell), and production's saved covers are kept per venue. The AI provider settings stay per device, since they are the person's, not the venue's.
- 2026-12-13 VER-001 correction: the count checks read stocktake_lines (counted_qty, expected_qty), not COUNT stock movements, which hold signed corrections. COUNT_IMPOSSIBLE (below zero) is replaced by COUNT_IMPLAUSIBLE (ten times off expected, either way), since the table already refuses a negative count. Gap: the pair checks (copied readings, counted twice) flag the later record, so only whoever did the later one is stopped from deciding it.
- 2026-12-13 VER-002 correction: the queue reads counts from stocktake_lines (0203 now names stocktake_lines as a flag's record, and blocks whoever counted the line from deciding its flag). Cooling readings are loaded in the order they were entered, stated explicitly. e2e runs the cooling and stocktake loaders against inserted rows. Gaps: a stocktake line inserted already counted gets no counted_at or counted_by_email (0091 stamps only on update), so the queue misses it and nobody is blocked from deciding its flag. Nothing but the screen's wording stops an owner switching a check on before VER-007's legal review is recorded.
- 2026-12-13 IAM-007, also checked: the allergen snapshot (keyed by venue and person), station mode (a device setting), the live catalogue channel (resubscribes on the venue id) and the switch itself (0118, test 59) needed no change.
- 2026-12-13 IAM-009 MFA and Apple sign-in: MFA done (0204, test 137, tests/two-step.spec.ts); Apple sign-in prepared behind VITE_AUTH_APPLE, waiting on Apple developer keys. Auth decisions await yves's sign-off (DECISIONS).
- 2026-12-13 Security: merge_products, claim_ai_call and record_ai_usage were security definer and never asked whether the caller belonged to the venue they named. Any account from another venue could merge and delete a venue's products, spend its AI allowance, or write charged usage onto its bill. Each is now a closed body wrapped in a function that checks (0205, test 138). drain_storage_deletions is no longer callable by signed-in users. The pattern to watch: a section guard defers non-members to row-level security, and a definer function has already stepped past it.
- 2026-12-14 INV-001 Stock movement ledger: done (0206, test 139). Gap: deleting a location, lot or business unit nulls that column on its movements rather than being refused.
- 2026-12-14 SUP-002 Supplier-product links and prices: done (the preferred-supplier rule is now tested in 36).
- 2026-12-14 CST-009 Docs and diagrams: done (Mermaid in packages/cost-engine/README.md, guarded by readme-diagram.test.ts).
- 2026-12-14 INS-001 Metrics layer and METRICS.md: done. METRICS.md now covers the eleven reports added in 0120–0142. Writing it found three places where a function's comment says something its SQL does not do; each is noted where it applies in METRICS.md. They are gaps, not yet fixed:
  - housekeeping_report counts minutes on rejected tasks;
  - maintenance_report's open counts span all time;
  - labour_productivity shows 0 hours, not null, to a reader without Pay access.
- 2026-12-14 MNU-004 Menu costing summary: done. Menu engineering shows food cost weighted by what was sold, beside the plain average, and says "not known" rather than 0 when nothing priced sold.
- 2026-12-14 NOT-006 Checklist versioning and runs: done. Runs already kept their questions (0102). A completed run is now scored from its own copy of the questions (0207, tests in 44).
  - Only items that can fail are scored (yes/no, number, temperature), each counting its weight, 1 by default. Text, photo and signature answers pass just by being given (0102), so counting them would flatter the score.
  - A run with nothing scorable gets no score rather than 0 or 100.
  - There is no screen for runs yet; that belongs with NOT-005's builder.
- 2026-12-14 INV-006 Theoretical vs actual: done. Each product on the food cost page opens onto the sales usage and count corrections behind its figures, with the balance after each (tests/food-cost-drill.spec.ts).
- 2026-12-14 SRF-006 Index and bulk status: done. The preparations list sorts by name, category, status and cost (costs compared as decimals; ties fall back to name, so the order is stable), and anyone who can edit can change the status of several at once. Each change goes through the detail page's own save path. Tests: engine/sub-recipe-index.test.ts and tests/sub-recipe-index.spec.ts.
- 2026-12-14 SUP-004 Price comparison view: done. The product's suppliers panel lists every supplier, ranked by unit price. Testing the ranking found a bug, fixed in 0208: a supplier that no longer supplies still ranked first on its old price, so the panel called the preferred supplier dearer than one nobody can order from. Inactive links are now unranked (test 36).
- 2026-12-14 PLT-009 Observability: in progress.
  - Done: every request from the app carries an x-correlation-id. PostgREST hands it to Postgres in request.headers. The AI proxy echoes it, puts it in its log lines, and passes it to its own database calls. A crash report names the id of the last request that failed (lib/correlation.ts and its test).
  - Waiting on yves: choosing an error-tracking provider. It would receive scrubbed crash reports, which makes it a data processor, so it is his call.
  - Not checked: the AI proxy change was not type-checked, because there is no Deno on this machine.
- 2026-12-14 PUR-005 Auto-reorder drafts: done. A shortfall to par is rounded up to whole packs and raised to the supplier's minimum order. Pack terms come from the supplier the buyer filtered by, else the preferred one, else the product's own supplier. A pack that cannot be converted to the line's unit is left alone and the line says so (engine/reorder.ts, 7 unit tests, tests/reorder-packs.spec.ts).
- 2026-12-14 PUR-007 Tax configuration: done.
  - Each order line gets its own VAT/PPN rate when the order is raised, starting at the venue's default rate.
  - A supplier's prices can be marked as including tax. The database stores what was typed and works out the net price and line total itself (0209, test 140; tests/order-tax.spec.ts).
  - Gap: purchase order lines seeded before 0209 have a line_total of 0. The trigger corrects any such row the next time it is written, which changes that order's total. That is a correction, not a regression. Seed data only.
- 2026-12-14 RCP-009 Search and filters: done. Dish search, category, status, allergen and a new food-cost ceiling all run through one pure function (engine/recipe-search.ts) over what the browser already holds, so it works offline. A unit test holds it under 200 ms over 5 000 dishes. A dish with no menu price is left out of a cost filter and counted on screen; it is not treated as 0 %. Only people who can see costs get the filter (tests/recipe-cost-filter.spec.ts).
- 2026-12-14 SRF-005 Shelf life and expiry alerts: done. Each preparation has its own shelf life in days; blank means the venue default. The label's use-by follows it. prep_shelf_life marks each batch USE_SOON from 75 % of the way to the end of its use-by day, and EXPIRED after that. The production page lists both, citing 1169/2011 Art 24 (0210, test 141, tests/shelf-alerts.spec.ts). Not proved end to end: a shelf life saved from the preparation screen. The mapper is unit-tested, and the save goes through the generic cascade writer (0117).
- 2026-12-14 RCP-005 Scaling and reverse scaling: done. The dish sheet scales by portions, by a budget, or backwards from a food cost target. A target gives two answers: a portion size that meets it at today's price, or the price that meets it at today's portion (engine/recipe-scaling.ts, 4 unit tests, tests/recipe-scaling.spec.ts). Preparations already scaled by yield (SRF-003). Budget and target are offered only to people who can see costs.
- 2026-12-14 RCP-006 Duplicate and compare: done. Duplicate makes a new NEW draft at version 1, named "(copy)", never reusing a name. /recipes/compare?a=&b= sets two dishes side by side per portion: ingredients matched by what they are, cost and food cost deltas (hidden from people without costs), and nutrition deltas (engine/recipe-compare.ts, 3 unit tests, tests/recipe-compare.spec.ts).
- 2026-12-14 NOT-001 notify() function: done.
  - notify_recipients() takes exactly one recipient: a user, a role, an employee, or the duty manager. It refuses none or two.
  - A message to one member is hidden from every other member, the owner included, and is not sent to the venue's shared channels.
  - The duty manager is whoever is on a published shift now in a job role marked as duty manager. With nobody on duty, every ADMIN is told.
  - Critical HACCP breaches now use this (0211, test 142, tests/duty-manager.spec.ts).
  - Gap noted, not fixed: a member who can read a section also sees that section's notifications addressed to employees (employee_id), as before 0211.
- 2026-12-14 MNU-002 Menu engineering matrix: done. Each quadrant is a toggle that narrows the dish table to its dishes, and each dish links to its recipe. Classes are not stored: they are worked out from the dishes as they stand, so a cost change moves a dish on the next read. A unit test moves a star to plowhorse by raising its cost (tests/menu-quadrants.spec.ts).
- 2026-12-14 PLT-009 Observability: done.
  - Error tracking stays in the venue's own system, by yves's choice, as the design. No outside service is used.
  - Crash reports are scrubbed in the browser and written to client_errors (0212).
  - The table is append-only and written only as yourself. Only administrators can read it (Administration > Crashes).
  - It accepts 30 reports per person per ten minutes and keeps them 30 days; a nightly sweep removes older ones.
  - Each report carries the id of the last failed request.
  - Tests: test 143, lib/error-sinks.test.ts and tests/crash-list.spec.ts.
- 2026-12-14 Gap (PLT-009): crashes from portal accounts (staff and supplier portals) are not recorded. They have a session but no venue membership, so the insert into client_errors is refused and the sink drops it quietly. Recording them needs a door keyed to auth_employee_id()/auth_supplier_id(); not done.
- 2026-12-14 INV-003 Waste logging: done.
  - 0213 refuses waste without a reason from waste_reasons: the spec's five plus the kitchen's own, nine in all, the same for every venue for now.
  - It values waste at the product's current price from product_costs, whatever the browser sent. With no price on file the cost is left blank.
  - The waste form takes a photograph, attached to the movement (kept 730 days by the existing retention row).
  - Proved by test 144 and tests/waste-photo.spec.ts.
  - Not built: waste trends, waste as a share of purchases, and waste alerts (spec AC3–AC5). The ticket's acceptance did not ask for them.
- 2026-12-14 INV-004 Par levels by place and weekday: done.
  - 0214 adds product_par_levels, which holds the exceptions to a product's own par. A rule can be for one place, one ISO weekday, or both.
  - The database keeps one rule per product, place and day, and refuses a rule that names neither a place nor a day.
  - par_for() picks the most specific rule, and engine/par-levels.ts mirrors it with the same cases.
  - The stock list and the "add what needs ordering" button use today's venue-wide par. Inventory has a new "Par levels" tab.
  - Proved by test 145, the par-levels unit tests and tests/par-by-day.spec.ts.
  - Gaps:
    - The per-place par is not shown on the "By place" tab yet. A place's own par only matters once stock is counted per place.
    - The purchasing wiring is covered by unit tests only.
- 2026-12-14 INS-003 Theoretical consumption posting: done. The data model is awaiting yves's sign-off.
  - 0215 adds sales_line_modifiers, which records how many times a menu-item modifier went with a sales line.
  - sales_usage_theoretical now includes the modifier rows, expanded through preparations the same way dishes are. post_sales_consumption picks them up unchanged.
  - Rules:
    - a modifier is refused on more dishes than were sold;
    - another venue's modifier is refused;
    - nothing can be added, changed or removed once the period is posted.
  - Proved by test 146.
  - Gap: nothing in the app records modifiers against sales yet. The CSV sales import has no modifier column. It arrives with a till adapter (INT-001) or a column in the import.
- 2026-12-14 SUP-003 Catalog import: done.
  - The supplier price list import now takes an Excel workbook (.xlsx) as well as CSV. The workbook's first sheet goes through the same planner, so matching by name, the line-numbered problems and the cascade preview are the same as for a CSV.
  - A workbook number such as 1.234 is kept as a decimal, not read as a thousand.
  - Proved by lib/xlsx-grid.test.ts and tests/price-import-excel.spec.ts.
  - Gap: matching is by product name only. Supplier item codes and aliases are not used.
- 2026-12-14 SUP-001 Supplier profiles: done.
  - Suppliers > Profiles lists the supplier records and can add a new one. Each opens /suppliers/:id with three cards:
    - status and terms;
    - contacts, with one primary;
    - documents, each showing Valid, Expires within 30 days, Expired or No expiry date recorded.
  - 0216 adds supplier_contacts:
    - a contact needs an email or a phone, and a supplier has at most one primary;
    - the primary contact is copied onto suppliers, which orders and the portal read;
    - a contact must belong to the venue's own supplier.
  - Certificate dates are checked: a document cannot expire before it was issued.
  - Proved by test 147, engine/supplier-documents.test.ts and tests/supplier-profile.spec.ts.
  - Gap: a document is a record, not an uploaded file. Attaching a scan needs a new attachment parent type.
- 2026-12-14 INT-002 Webhook emitter: done.
  - 0217 adds signed webhooks for three events: purchase_order.approved, goods_receipt.posted and stock.below_reorder.
    - The below-reorder event is sent once, when stock crosses the reorder point, not on every movement below it.
  - Each event writes one delivery per subscribed endpoint in the same transaction as the change.
  - The body is signed with the endpoint's own secret: X-HCOS-Signature: sha256=HMAC(timestamp.body).
  - The secret is never a selectable column; administrators read it through webhook_secret().
  - Sending goes through pg_net every minute. A 2xx is SENT; anything else is retried with backoff, then FAILED after five tries.
  - Administration > Webhooks adds endpoints, shows secrets and lists recent deliveries.
  - Proved by test 148 and tests/webhooks.spec.ts.
  - Gap: no real endpoint was called. The test settles pg_net's answers by hand.
- 2026-12-14 PUR-003 Receiving: done.
  - Receiving already recorded quantities, rejections with reasons, vehicle temperature and lots. It now also records a condition per line and photographs of the delivery.
  - Photographs are attached to the goods receipt (0218 adds the GOODS_RECEIPT attachment parent, guarded by PURCHASING) and kept 730 days by a registered seeder.
  - Variance is shown in two places:
    - each line says live how much is still owed or how much is over, counting accepted goods only;
    - the view purchase_order_line_receiving gives ordered, received, rejected, accepted, still owed and any different price per order line (0219).
  - Proved by test 149, engine/receiving.test.ts and tests/receiving-variance.spec.ts.
  - Gap: per-line product temperatures. Only the vehicle temperature is recorded, as before.
- 2026-12-14 PRO-001 Prep list generator: done.
  - Production > Expected covers can fill the plan from a day's forecast.
  - The forecast covers are split by the last eight weeks' menu mix, times dishes per guest. Dishes per guest are measured only on days with a recorded guest count; with none, one dish a guest is assumed and the screen says so.
  - Each dish is rounded up.
  - The prep and pull lists were already built from the plan, and the pull list already nets off stock on hand.
  - Proved by engine/menu-mix.test.ts and tests/prep-from-forecast.spec.ts.
  - Gap: prepared items already on the shelf (a sauce made yesterday) are not netted off the prep list. Prepared stock is not tracked as stock.
- 2026-12-14 PRD-006 Search and barcode lookup: done.
  - Product search tolerates typos. It runs over the products already loaded, so it works offline; five thousand products take well under 100 ms (unit test).
  - A full barcode, typed or scanned, finds exactly the product that carries it, or says no product does. It never finds a product one digit away.
  - Camera scanning uses the barcode-detector ponyfill (ZXing in WebAssembly), because Safari on iOS has no working BarcodeDetector. The WebAssembly is bundled and served from our own origin, never a CDN.
  - A handheld scanner works too: it types into the search box.
  - Proved by engine/product-search.test.ts and tests/product-search.spec.ts. The browser test films a hand-drawn EAN-13 through a fake camera and checks that no CDN is called.
  - Gap: not tried on a physical iPhone. Headless Chromium stands in for the camera.
- 2026-12-14 MNU-001 Menu builder: done. The data model is awaiting yves's sign-off.
  - Menus page > "Build the card" edits:
    - dates;
    - ordered sections, with each dish placed in one;
    - per-outlet changes: a different price, not sold there, or both.
  - 0220 adds menu_sections and menu_items.section_id.
    - A dish can only go in a section of its own menu.
  - 0220 adds menu_item_overrides, one per dish and outlet.
    - Each must change something.
    - The outlet must be the venue's own.
    - Org is taken from the dish.
  - The view menu_item_place_pricing gives the price and food cost at each outlet, and says whether the outlet or the menu set the price.
  - Proved by test 150, engine/menu-sections.test.ts and tests/menu-builder.spec.ts.
  - Gap: sales imports and theoretical usage still read the menu's own price, not an outlet's override.
- 2026-12-14 NOT-002 Inbox, push, email, digest: done for the inbox and quiet hours. No push and no digest.
  - The unread count now shows in the navigation, as a badge on Messages and a dot on the Today rail.
    - It refreshes on every page change and every minute.
    - It comes from my_unread_notifications() (0221): unread rows the person can see, less kinds they muted in the app.
    - Kinds the venue marks always_deliver count whatever the person chose.
  - Messages has "Mark all read".
  - Messages has a "What reaches me" tab: per-kind mutes, and the person's own quiet hours.
    - The quiet-hours table (0105) had no screen until now.
  - Venue quiet hours were already applied to the outbox (0070, test 17).
  - Proved by test 151 and tests/unread-and-mutes.spec.ts.
  - Gaps:
    - Push is not built. It needs VAPID keys and a sender.
    - No digest.
    - Personal quiet hours govern nothing external yet, because notifications addressed to one person are not sent to shared channels (0211).
    - read_at is per notification, not per person: one chef reading a kitchen notice reads it for every chef. This was existing behaviour.
- 2026-12-14 NOT-005 Checklist builder: done.
  - Operations > Checklists:
    - build a form with yes/no, temperature, number, text, choice, photograph and signature questions;
    - fill one in;
    - read past runs with their score.
  - A photograph or signature answer must now be an image attached to that run (0223). Before, typing anything passed.
    - A signature is drawn on screen and kept as a PNG attachment.
  - 0222 adds the CHECKLIST_RUN attachment parent: guarded by HYGIENE, kept 1825 days.
  - The database checks a form's items when it is saved: known types, unique keys, at least two options for a choice, and a range the right way round.
  - Proved by test 152, engine/checklist-items.test.ts and tests/checklist-builder.spec.ts.
  - Gap: the past-runs list does not yet open a run's answers and pictures.
- 2026-12-14 PLT-006 i18n layer: done, using the existing layer instead of react-i18next (DECISIONS).
  - The en and id catalogues already existed (lib/i18n), with per-language plurals and an English fallback.
  - New lint rule hcos/no-literal-ui-text (eslint-rules/). On the translated files it refuses:
    - JSX text with letters;
    - string literals written into a JSX child expression;
    - literals in placeholder, title, alt, aria-label and label.
  - The rule runs on the same file list as lib/i18n/coverage.test.ts: the staff portal.
  - On its first run it found 82 untranslated phrases on screens that were described as translated. The coverage test only checked keys that were used, not text that never became a key. All 82 are now in both dictionaries, plurals included.
  - Proved by the rule's own unit tests (7 refused, 7 allowed) and the existing coverage tests.
  - Gap: toast messages in the portal are English. They are strings passed to a function, which the rule does not see.
- 2026-12-15 INT-001 Adapter interface and run log: done (data model and permissions awaiting yves's sign-off).
  - 0224 adds integration_connections, integration_runs, integration_items and integration_dead_letters.
  - The rules live in the database functions. At most one run per connection at a time. Each idempotency key is applied once per connection. A run's outcome is worked out (FAILED, PARTIAL or SUCCEEDED), not chosen. A parked item stays OPEN until a person requeues it or dismisses it with a reason. A replay is a new run that names the run it retries.
  - The browser has no write grant on the logs.
  - The credential is a Vault secret, one per connection. An administrator can set it and see whether one is set. Only the service role can read it.
  - engine/integration-runner.ts is the runner every adapter goes through: retries with backoff for transient errors only, parking, replay of requeued letters, and duplicates within a pull. It has no imports, so it runs under Deno too.
  - engine/adapters/adapter-contract.ts is the contract every adapter must pass. The existing till file import is the first adapter (TILL_FILE). One item is one business day, keyed by its date and a fingerprint of its rows, so a corrected day goes through.
  - Admin, Connections tab: add a connection, run a till file, see freshness and recent runs, and try again or let go of parked items. A Simphony connection takes its settings and a password that is never shown.
  - Proved by test 153 (38 checks; five breaks each went red), 20 unit tests including the contract over two adapters, and tests/integrations.spec.ts.
  - Bugs found while building:
    - The first guard let any member start a run. It checked current_user, which inside a security definer function is the owner.
    - The run log said "0 already there" for a file sent twice, because the runner skipped duplicates before telling the log.
  - Gaps:
    - No scheduler runs a connection yet. The Simphony adapter (INT-003) will need an edge function and pg_cron.
    - A connection cannot be deleted from the screen, only switched off.
    - The till-file adapter goes through import_takings with source FILE, as a person's upload does.
- 2026-12-15 INT-003 Simphony adapter: done against a stand-in server. It has **not been run against a live Simphony.**
  - engine/adapters/simphony.ts:
    - Signs in to Oracle's Reporting and Analytics BI API with the documented OAuth flow: authorize, then sign-in, then token, with PKCE S256 and the session cookie.
    - Asks getMenuItemDailyTotals for each of the last 3 closed days, as Bearer id_token.
    - Sums each item across revenue centres, price levels and order types.
    - One item is one day. The key includes a fingerprint, so a day Oracle revises comes in again.
  - 0225 import_pos_item_sales writes the day as a one-day POS sales period.
    - Units are sales less returns.
    - Gross, discount and tax are kept as sent. net_sales stays empty until a live response shows how Oracle signs discounts.
    - An item with no matching dish lands with its code and goes on sales_codes_unmapped.
    - Two till items that are the same dish are refused for a person to sort out.
    - A corrected day replaces the earlier one, unless stock was already consumed against it.
  - supabase/functions/simphony-pull runs it: for an administrator ("Run now", as them) or for the scheduler (service role, every active Simphony connection). It runs a generated copy of the engine (scripts/sync-edge-engine.mjs), and a unit test fails if the copy drifts.
  - Proved:
    - test 154 (15 checks);
    - 18 unit tests against a strict stand-in for Oracle written from the 20.1 docs. Breaking the cookie, the PKCE verifier or the summing each turned tests red;
    - scripts/prove-simphony-pull.sh, which runs the real function under the local edge runtime against tests/fixtures/mock-simphony.mjs: two days in, then nothing twice;
    - a browser test of the screen.
  - Bug found: 0224 gave the service role no read on integration_connections, so the scheduled run could not see what to pull. The grant is in 0225.
  - Gaps:
    - **No schedule yet.** On the hosted project, a pg_cron job must POST to /functions/v1/simphony-pull with the service key once a day. That needs the hosted URL and key, which stay out of the repo.
    - Days are counted from today in UTC.
    - A sign-in failure before a run starts (no password, already running) is reported to the caller but writes no run.
    - Menu item names (getMenuItemDimensions) are not fetched, so the unmapped worklist shows numbers.
- 2026-12-15 INT-001/INT-003 review fixes (0226), each with a check in test 153 that goes red without it:
  - A run that died no longer locks its connection. The runner finishes its run whatever fails, and a RUNNING run older than 30 minutes is closed as abandoned when the next run starts.
  - Changing a connection's sign-in host, application host, organisation, username or client ID deletes its stored password. Before this, an administrator could have pointed the sign-in host at their own server and had "Run now" post the password there. simphony-pull also refuses a plain-http host, except the local test hosts.
  - Deleting a connection deletes its Vault secret.
  - A dismissed item is not pulled in again.
  - scripts/prove-simphony-pull.sh now proves:
    - a signed-out caller is refused;
    - "Run now" with the demo administrator's own token writes the sales through the MENU guard, recorded as theirs;
    - the scheduler then brings nothing in twice;
    - moving the host forgets the password.
  - The script needs `supabase functions serve` and is not in CI.
  - Gap: tests/integrations.spec.ts leaves its connections and a 2023 takings day in the local demo database.
- 2026-12-15 PLT-007 Offline sync, ADR and spike (docs/adr/0001-offline-sync.md). Stock count lines sync both ways.
  - Down: the count list and each count sheet are kept on the device and shown, said to be so, when the database cannot be reached.
  - Up: every count is kept on the device first, then sent through record_count (0227) with the version it was made against.
  - A count is dropped from the device only on the database's own answer. A clash with somebody else's count shows both figures and asks. Conflicts and refusals survive a reload. The queue is per venue and per person, and sign-out keeps unsent counts.
  - Proved:
    - test 155: 14 checks. Falsified by dropping the version trigger, by a record_count that overwrites, and by a trigger that allows a plain update.
    - offline-sync.test.ts: 11 tests. Falsified with snapshot-replace settle and drop-on-any-error.
    - tests/offline-count.spec.ts: 3 tests, using context.setOffline and a second client making the clashing count. Falsified by not persisting the queue, which turned 2 tests red.
  - Bugs found while building, all fixed:
    - flush would have dropped a count on an expired sign-in or a 5xx;
    - a figure typed while a send was in flight would have been lost;
    - the browser's online event arrived while the failing send was still in flight and was ignored. The queue now re-sends after that and retries every 20 s.
  - Tests 33 and 38 and verifier.spec now count through record_count, because a plain update by a signed-in person is refused.
  - Not covered: a cold start with no connection, because there is no service worker. The iOS shell (PLT-008) covers that.
- 2026-12-15 INV-002 Stock counts offline. A count is BLIND (the default) or GUIDED, which shows the expected figure while counting. The choice is made at creation and fixed once counting starts (0228, test 156: 6 checks, falsified). The screen states it. It is not presented as a security control, since a counter can read stock on hand elsewhere.
- 2026-12-15 PRO-002 Station tablet view: done.
  - Station (new, in Operations) shows today's prep list as Production sent it, deepest preparation first. It is filtered by station (the preparation's category), and each line is a large tick target. Production has a new "Send to stations" button.
  - A tick follows ADR 0001: kept on the tablet, sent with its version, and a tick that disagrees with another tablet's asks which is right.
  - The list is kept on the tablet for the day and shown, said to be so, when there is no connection.
  - 0229 adds prep_ticks, written only by record_prep_tick (no write grant). It checks PRODUCTION read and write explicitly, because it is a definer function.
  - A tick is "done", not a production record. Recording batches with what they used stays on Production.
  - Proved:
    - test 157: 9 checks. Falsified with an upsert that ignores the version, and with a direct write grant.
    - tests/station.spec.ts: offline tick, send on reconnect, a change of mind on the same tablet that is not a conflict, and another tablet's opposite tick that asks. Falsified by ignoring versions on the device.
  - The device queue is now one factory, used for counts and for ticks.
  - Gaps:
    - Production reuses an identical earlier sheet, so going back to an earlier set of covers leaves the station on the newer sheet until it is sent again.
    - A cook with read-only Production is refused by record_prep_tick, but that path has no check of its own.
- 2026-12-15 NUT-003 Label formats: done for the EU and the UAE.
  - Where: "Make a label" on a dish's nutrition panel.
  - Format: EU (1169/2011: Annex XV order, Art 32(5) footnote, %RI) or UAE (UAE.S GSO 2233:2019 NRVs, % DV, names in English and Arabic).
  - Rounding is engine/nutrition-label.ts, cited:
    - the EU rules are the Commission's December 2012 tolerances guidance;
    - the UAE rules are GSO 2233:2019's table, read from Dubai Municipality's calorie-declaration guide (Annex 2). Its steps are identical to the EU's.
    - 41 unit tests on each rule's edges. Falsified by rounding half-even, by printing "0 g" for small amounts, and by a ≥ 0.5 boundary.
  - Energy comes from Annex XIV factors (Art 31(1)), not the stored kcal. Fibre is not recorded, so its 8 kJ/g is missing.
  - Choices that keep a label from being confidently wrong:
    - a mandatory nutrient with no value is "not recorded", never 0;
    - a small calculated amount is "<0.5 g", not "0 g";
    - printing is refused while any ingredient lacks data, while saturates or sugars are missing, or while the portion has not been weighed as served. tests/nutrition-label.spec.ts goes red without that gate.
  - Gaps:
    - Ingredients do not record saturates or sugars, so they are typed per label from a specification. Recording them on products and cascading them is a data-model change for yves's sign-off.
    - The UAE mandatory list and order follow secondary sources, not the GSO 2233 text itself.
    - The Arabic names are generic translations, used as they are on yves's instruction (2026-12-16). A native speaker's review is still worth doing later; it no longer blocks printing.
    - Vitamins and minerals are not on either label.
- 2026-12-15 INV-007 Valuation report: done.
  - Inventory has a new Valuation tab: stock at the end of any day, in the venue's own time zone, valued at the weighted average cost of what had been received by then. It has a CSV export.
  - 0230: stock_valuation and stock_valuation_on read the append-only ledger, so a past date does not drift when somebody corrects something today.
  - What it will not fake:
    - stock with no costed receipt has no value, not 0;
    - negative stock is shown and not valued;
    - a product moved in two units is not added up across them;
    - the total says how many lines it leaves out.
  - Cost follows COSTS: a cook who reads stock sees quantities only.
  - Proved:
    - test 158: 9 checks, falsified without the COSTS check, valuing negative stock, ignoring the date, and using UTC days;
    - stock-valuation.spec checks the screen against the database.
- 2026-12-15 PRO-004 Yield variance: done.
  - Production > Made today now has a Yielded column. A batch is weighed once, after it has cooled, and its yield shows against batches × batch yield as a percentage: amber over 5 %, red over 10 %.
  - 0231 adds production_yields: insert-only, one per batch, in the batch's own unit, stamped with who weighed it. A zero yield (a burnt batch) is allowed. A wrong weighing is put right by correcting the batch.
  - production_yield_variance reads only effective batches.
  - Proved:
    - test 159: 9 checks, falsified by dropping the guard trigger and by granting update/delete;
    - batch-yield.spec: weighed on screen, and refused twice.
  - Gaps:
    - "weigh the correction, not the corrected batch" is enforced but has no check of its own;
    - the spec leaves one batch a run in the local demo database, because the ledger has no delete.
- 2026-12-15 PRD-007 Export: done.
  - Products has a new "Print / PDF" button beside "Export CSV". Both use the filtered list.
  - The printed list says what filter made it, including "archived products left out", and how many products are on it. It follows "Fields shown". An allergen list that still needs checking is marked; an empty one reads "None declared", never "allergen-free".
  - PDF comes from the browser's own print dialog ("Save as PDF"), so there is no new dependency. lib/print.ts is shared with the nutrition label.
  - Bug fixed: for somebody without Costs, the CSV exported every unit cost as 0, because that is how a hidden cost arrives. It is blank now, so the file cannot put a zero price back through the importer.
  - Proved:
    - product-report.test: 11 tests, falsified by printing costs to everyone, by dropping the archived note, and by not escaping;
    - product-export.spec: the printout and the CSV have the same row count as the screen. It goes red when the full list is printed.
- 2026-12-15 NUT-004 Claims validation: done.
  - The label dialog now lists 17 nutrition claims from Regulation 1924/2006, Annex. Each is "May claim", "May not claim" or "Cannot tell", with the figures and the limit.
  - It uses the label's own inputs, plus optional trans fat, fibre and a "this is a drink" switch.
  - "May claim" is given only on complete data and a weighed portion:
    - a minimum (incomplete ingredients) can disprove a "low" but never prove one;
    - a raw weight proves nothing per 100 g either way;
    - low saturated fat needs trans fat, because the limit is on both.
  - "No added sugars/salt", "reduced/light" and vitamin claims are named as not checked.
  - Proved:
    - nutrition-claims.test: 21 tests at the Annex edges, falsified by ≥ for >, and by ignoring incomplete data, an estimated weight, and trans fat;
    - nutrition-label.spec: checks the verdicts on a real dish.
  - Gaps:
    - the UAE is assumed to use the same conditions via Codex CAC/GL 23; that needs a check against the UAE list;
    - fibre and trans fat are typed in per dish; products do not record them.
- 2026-12-15 PRO-004 follow-up (yves): a weighed yield can now be changed, but only by the executive chef and with a reason. Every change is kept with the old figure, the new one, why, who and when, and the screen shows "changed once, last …".
  - 0233 adds kitchen_approver_ok, correct_batch_yield and production_yield_changes (read with Production, no write grant).
  - Proved:
    - test 160: 11 checks. Falsified by approving everyone, by dropping the history trigger, by granting update, and by kitchen_approver_ok returning null for a non-member;
    - batch-yield.spec: the owner is refused until they are made the kitchen's approver, and then the change is shown with its date.
- 2026-12-15 INV-005 Transfers: done.
  - Inventory has a new Transfers tab. A transfer is requested, approved by somebody else, sent, then received.
    - While it is on its way it is in neither place (stock_in_transit).
    - A short delivery needs a reason, and the difference is the loss.
    - Changing the amount sends it back for approval and is dated.
    - It can be cancelled or turned down only with a reason, and not once it has been sent.
  - The unit is the one the source place already holds the product in.
  - 0234 adds stock_transfers and stock_transfer_events (written by the database, read-only) and six functions; nobody can update the table directly.
  - Proved:
    - test 161: 23 checks, falsified by allowing self-approval, by dropping the event log, and by keeping approval after an amount change;
    - stock-transfers.spec: request on screen; the asker is not offered approval; the change is dated; cancel needs a reason.
  - Gap: approval by a second person, send and receive are proved in SQL only, because the demo has one login.
- 2026-12-15 PRO-003 Batch scheduling: done.
  - Production has a new "Week ahead" tab. It reads the plans saved for the next 7 days, and the covers on screen can be saved as a later day's plan. It schedules each preparation once for as many days as its use-by covers. The use-by is the label's: the preparation's shelf life, else PREP_USE_BY_DAYS, else 3.
  - It warns, and never moves anything itself:
    - a day over the kitchen's prep hours, naming what could be made earlier and how early;
    - batches with no prep time;
    - stock that will pass its use-by unused within the week;
    - preparations using the venue default shelf life.
  - No new table.
  - Proved:
    - batch-schedule.test: 9 tests, falsified by ignoring use-by, by float rounding, by flagging still-in-date stock as waste, and by an off-by-one in the earliest day;
    - week-ahead.spec: two days' plans, one batch on the first day. It went red with a zero default shelf life.
  - Assumption: a preparation's prep minutes are per batch.
- 2026-12-15 AUD-006 Change notifications: done.
  - The person who wrote a recipe gets a notice when somebody else changes its fields or its ingredients. The notice says who changed it and which fields, and Messages links it to the recipe.
  - The author is read from the field audit's INSERT row. Recipes with no known author tell nobody.
  - Not counted: your own edits, a status change alone, and changes made by other triggers (such as allergen roll-ups).
  - One unread notice per recipe at a time, so twenty fixes make one notice.
  - Only the author can read it, even when the reader is a chef with every section.
  - Proved:
    - test 162: 7 checks, falsified by removing the de-duplication, by counting status changes, and by telling the author about their own edit;
    - recipe-edited-notice.spec checks the Open link.
  - Gap: the depth rule (no notice for changes made by triggers) has no check of its own.
- 2026-12-15 PRO-005 KDS event interface: done, as a contract only. The ticket says there is no UI until a POS feed.
  - engine/kds-events.ts defines the order events a kitchen display runs on: ORDER_PLACED, ITEM_FIRED, ITEM_BUMPED, ITEM_RECALLED, ITEM_VOIDED and ORDER_SERVED.
  - A pure reducer applies them in sequence order, whatever order they arrive in, and a resent event changes nothing.
  - An illegal step is rejected with a reason and never guessed at.
  - Allergens travel as written names, and "not sent" is never shown as "none".
  - A void after firing is kept, because the dish may already be in the pan.
  - Proved: kds-events.test, 12 tests, falsified five ways (no de-duplication, no sorting, the void flag, an event applied before its order arrived, and the allergen wording).
- 2026-12-15 INS-005 Daily flash report: done.
  - It is a third scheduled report, "Morning flash", set to daily when it is chosen.
  - It gives yesterday's sales, covers, labour (with its share of sales) and waste, for the venue and for each outlet.
  - The figures are in the notice itself, because it is read on a phone, and the CSV holds the outlet rows.
  - It renders as the person who scheduled it, like the other reports (0155), so it shows only what they may see. It goes out by email once the email channel has its keys, and in the app until then.
- 2026-12-15 LOG-009 Flash report feed: done. Yesterday's daily log is in the flash, but only once it is submitted and only for a reader who may read the daily log. Otherwise it says the log was "not shown to you" or that "nobody submitted one".
  - Proved for both tickets:
    - test 163: 9 checks, falsified by sending a draft, by dropping the reader check, and by leaving the flash out of the runner;
    - morning-flash.spec.
  - Note: 0238 restates run_due_report_schedules from its live definition, changed in three marked places. Test 94 and test 163 both run it.
- 2026-12-15 AST-007 Whole-life cost view: done.
  - A Lifecycle tab under Maintenance shows each asset's:
    - purchase cost;
    - repair parts (the requisition lines of its work orders, with cancelled jobs left out);
    - metered energy (consumption × the meter's price);
    - labour hours;
    - total and book value today.
  - It gives a replace signal: past its useful life, or repairs in the last 12 months at half its cost new or more. It says "cannot judge" when there is no purchase cost.
  - Money is shown only with Costs, and repairs only with Costs and Purchasing. Hidden figures are blank, never 0.
- 2026-12-15 AST-008 Depreciation schedule export: done.
  - Straight line, and declining balance (default 2 / life) that switches to straight line when that charges more. Both end exactly on the residual value.
  - Years run from the commissioning date.
  - The CSV is for the accountant. Assets that cannot be scheduled are listed in it with the reason.
  - Data-model change awaiting yves's sign-off: four depreciation columns on asset_costs, behind Costs and field-audited.
  - Proved:
    - asset-lifecycle.test: 12 tests, falsified five ways;
    - test 164: 8 checks, falsified by showing hidden money as 0, counting cancelled jobs, dropping the residual check, and un-auditing the new columns;
    - asset-lifecycle.spec.
  - Not included: labour cost, since there is no hourly rate for maintenance labour yet. Hours are shown.
- 2026-12-15 AST-010 Disposal and write-off: done.
  - A disposal is requested on the asset page with a method and a reason.
  - Somebody else with Costs write approves it, stating what it fetched, or turns it down with a reason. Nobody approves their own. The requester can withdraw it before it is decided.
  - Disposed is no longer reachable by a plain update. A disposed asset cannot be reinstated, and an asset cannot be registered as already disposed.
  - The proceeds and the date go on asset_costs, behind Costs and the field audit.
  - Proved:
    - test 165: 17 checks, falsified by allowing self-approval, dropping the status guard, dropping the Costs gate and allowing reinstatement;
    - test 114 now asserts that a direct disposal is refused;
    - asset-disposal.spec.
  - Data-model change awaiting yves's sign-off.
- 2026-12-15 AST-011 Annual asset audit: done.
  - An Audit tab under Maintenance copies the register onto a sheet, one open audit per venue.
  - Each asset is marked found, found elsewhere (which must say where) or missing. Finds that are not on the register are recorded.
  - Closing moves what was found elsewhere on the register, through the field audit. It disposes of nothing; the report says to request disposal as lost.
  - "Not checked" stays not checked, and the found share is of what was checked.
  - There is a variance CSV, and a closed audit cannot change.
  - Proved:
    - test 166: 16 checks, falsified by leaving a closed audit editable, by closing that marks unchecked lines missing, by not applying moves, and by allowing "elsewhere" to be the same place;
    - asset-audit.test: 5 tests, falsified three ways;
    - asset-audit.spec.
  - Data-model change awaiting yves's sign-off.
- 2026-12-15 AST-009 Spare parts link: done.
  - The asset page lists the asset's spare parts, which are ordinary products, with a minimum to keep, the stock on hand and how many to order.
  - "Order N short parts" makes a draft requisition for exactly the shortfall, approved like any other spend.
  - Stock shows only with Inventory read. Without it nothing is called short, because product_stock reports hidden movements as 0.
  - Also fixed: createRequisition worked out line_total in floating point. It is now decimal.
  - Proved:
    - test 167: 6 checks, falsified by removing the Inventory gate (every part then reads as short), dropping the tenant check and opening the delete policy;
    - test 115's exemption list gains asset_spare_parts, which is configuration like par levels;
    - asset-spare-parts.spec.
  - Data-model change awaiting yves's sign-off.
- 2026-12-15 MNU-003 Pricing what-if: done.
  - Menu engineering has a "Price what-if" section. A change by percentage, by amount, or to a target food cost is applied to the whole menu or to one quadrant, on the selected period's sales.
  - It shows each dish's new price, its food cost before and after, and the change in contribution, with totals.
  - Prices round up to a step, so a small rise is not rounded away. A dish with no cost, or one a cut would make free, is left alone with the reason.
  - The volume assumption is always stated: unchanged by default, or an entered percentage on the changed dishes. Nothing is saved.
  - Proved: price-what-if.test, 11 tests, falsified four ways (round instead of round up, volume applied to every dish, no-cost and free dishes not refused); price-what-if.spec.
- 2026-12-15 HAC-008 Compliance report: done.
  - Hygiene has a Compliance tab, with haccp_compliance() in 0243 (security invoker).
  - It shows, by day, week or month and by business unit (the form's unit, or the whole venue):
    - checks due;
    - on time, late and missed;
    - breaches;
    - checks not yet due.
  - Compliance is on-time checks out of those that fell due. Late is done but not compliant.
  - A period where nothing had fallen due has no percentage, never 0 % or 100 %. A reader without Hygiene sees no rows, not 0 %. There is a CSV.
  - Proved:
    - test 168: 4 checks, falsified by counting late as compliant, counting not-yet-due checks, and running as definer (which shows the rows to somebody without Hygiene);
    - haccp-compliance.spec.
- 2026-12-15 INS-007 Metric alerts: done.
  - Reports has an Alerts dialog. A person who can read Pay sets thresholds on one of six figures for the venue or an outlet: net sales, covers, labour %, food cost %, waste or GP %.
  - An hourly check (0245) tests each enabled rule against yesterday in the venue's time zone, running as the rule's author under row security, the way scheduled reports are rendered. A crossing becomes a METRIC_ALERT notice to that author only, once per rule per day.
  - A day with no figure raises nothing. Rules belong to their author, and an author who has left has their rules switched off.
  - Proved:
    - test 169: 11 checks, falsified by dropping the de-duplication, treating no figure as 0, keeping a leaver's rules, dropping the role switch (an author without Revenue then saw the figures) and dropping the claims;
    - metric-alerts.spec.
  - Data-model change awaiting yves's sign-off.
- 2026-12-15 MNU-005 Menu versions and clone: done.
  - Menus show their version history, and an earlier version can be restored. Restoring puts back the dishes, prices, sections, name, note and dates, saved at once as a new version; the version it replaced stays in the history.
  - A dish that stayed on keeps its modifiers and outlet prices. A dish that comes back keeps its old id, but the snapshot never held its modifiers, so the result says how many came back without them.
  - Clone copies sections, dishes, modifiers and outlet prices into a new menu with its own name and dates.
  - restore_menu_version and clone_menu (0246) are security invoker, so the Menu write guard, tenant triggers and RLS decide.
  - Proved:
    - test 170: 11 checks, falsified by making them definer (another venue's menu then reached the guard instead of being invisible), wiping and reinserting dishes (modifiers lost), and dropping the modifier copy. Pointing clone dishes at the old sections is already refused by menu_builder_parents.
    - menu-versions.spec.
- 2026-12-15 LOG-008 History and compare: done.
  - The daily log has a History card, shown even on a day with no log:
    - a month calendar marking submitted, draft and missing days;
    - a search of summaries, notes and addenda;
    - the day's covers and net sales against the same weekday in the four weeks before.
  - Weeks with no figure are left out of the average and counted, never treated as 0. Money is decimal.
  - daily_log_history and daily_log_search (0247) are security invoker over the log's own policies, so net sales is hidden without Revenue. The search escapes % and _.
  - Proved:
    - test 171: 8 checks, falsified by making either function definer, taking the oldest pull, ignoring the covers correction and dropping the escape;
    - log-compare.test: 6 tests, falsified by reading blanks as 0, float averaging and a Sunday-first grid;
    - log-history.spec.
- 2026-12-15 NOT-004 My day screen: done.
  - /my-day (under Today) lists the signed-in person's day, late items first, each line linked to the screen where it is done:
    - their own open checklist items;
    - cleaning and repairs assigned to them;
    - the food safety checks due today for their outlet, if they can read Hygiene;
    - today's prep plans with how much is ticked, if they can read Production.
  - my_day() (0248) is security definer, because a cook's own checklist sits behind People. The door is keyed to auth_employee_id() in the organisation asked about, per AGENTS.md §7. HACCP and prep are gated by section.
  - Proved:
    - test 172: 4 checks, falsified by dropping the organisation filter, either section gate, the outlet filter, or the open-status filters;
    - my-day.test: 2 tests, falsified;
    - my-day.spec.
  - Gap: the prep line counts ticks done but not the plan's total, which the production page works out from the recipes.
- 2026-12-16 INC-003 Incident log: done.
  - /incidents (under Hygiene in the sidebar) is the first screen for the table 0104 built:
    - lists open incidents, or all of them, filtered by type;
    - reports one with type, severity, time, summary, detail, guest, staff involved, allergens (required for an allergen incident) and photographs;
    - each has a follow-up owner and what was done;
    - Close is refused, before the save, without both (the database already refuses it);
    - Withdraw asks for a reason.
  - Photographs on incidents (0249, 0250) are seen exactly as the incident is and kept six years.
  - Proved:
    - test 173: 7 checks, falsified;
    - incidents.test: 5 tests, falsified by dropping the allergen rule and by reopening a withdrawn incident;
    - incidents.spec: 2 tests.
  - Gap: the database does not yet require the withdrawal reason. The screen asks for it, and INC-004 enforces it.
- 2026-12-16 INC-004 Restricted visibility and close-out: done.
  - Visibility by type is 0104's policy: injury and illness are People-only, or visible to the person concerned. The close-out ledger and the photographs follow it.
  - Close-out now goes through approval (0251):
    - a person asks to close (owner and action required), which makes the incident Actioned;
    - somebody else approves or sends it back with a note. The approver may not be the person who asked or the owner;
    - the required role comes from approval_policies, document type INCIDENT, by severity: a chef for low or moderate, an administrator for serious or critical;
    - an edit straight to Closed is refused, a withdrawal needs a reason, and Closed or Withdrawn is final;
    - every step is kept in incident_close_decisions (append-only).
  - Proved:
    - test 174: 19 checks, falsified by making the edit guard definer (direct close allowed), dropping the asker check, the owner check and the severity lookup;
    - test 46 changed: a direct close is now refused, and 0104's action-and-owner rule is exercised as trusted code;
    - incidents.test: 7 tests;
    - incidents.spec: 3 tests.
  - Gap: the spec asks for audited reads of incidents. Reads are not logged yet.
  - Data-model change awaiting yves's sign-off.
- 2026-12-16 INC-001 Pre-shift briefings: done (0252).
  - A briefing is per outlet (or the whole venue), date and service, and holds specials, what is off, guests, events and notes.
  - It sits on the daily log, whether or not the log has been started, and leads My day.
  - People with Handover write can write one. Every member of the venue reads it, and so does staff signed in to the portal (through My day, for the venue and their own outlet).
  - Proved: test 175, 9 checks, falsified three ways (no venue gate on My day, no outlet filter, no tenant check on the outlet). Also my-day.test (3) and briefings.spec (1).
  - Data model awaiting yves's sign-off.
- 2026-12-16 INC-002 Comments and mentions: done (0253, 0254).
  - A comment thread sits on recipes, purchase orders (from the Comments row action) and incidents.
  - Anybody who can read the record reads the thread and can add to it: the record's own read policy decides, run as the caller.
  - Comments are append-only.
  - "@name" mentions a member by the part of their email before the @. A name that matches nobody is refused on screen, and the database refuses a non-member.
  - Each person mentioned gets a notice. The notice's kind carries the record's section (Recipes, Purchasing, Hygiene, or People for an injury or illness), so it cannot be read by somebody who cannot read the record.
  - Proved: test 176, 16 checks, falsified three ways (the visibility function as definer, no member check, a health mention filed under Hygiene). Also mentions.test (4) and comments.spec (1).
  - Recipes are read by every member (tenant_read), so their comments are too. That is the existing rule and is not changed here.
  - Data model awaiting yves's sign-off.
- 2026-12-16 SUP-005 Scorecard: done.
  - The 0110 scorecard already covered on time, rejection, price moves and invoices in argument. 0255 adds:
    - fill rate: of the lines on RECEIVED or CLOSED orders, how many came in full. It is counted by line, not quantity, and orders still being delivered are not scored;
    - price variance: lines booked in at a price other than the order's.
  - The fill threshold (SCORECARD_FILL_PERCENT, 95%) is seeded through the registry and flags short delivery as a concern.
  - Proved: test 177, 6 checks. Scoring open orders turned it red. Test 51 now expects six thresholds. Also scorecard.spec.
  - No new table.
- 2026-12-16 PUR-009 Spend analysis: done.
  - The Analytics tab already showed spend by supplier. It now also shows committed spend by category or by product, ex tax, from the order lines, in decimal.
  - It counts the same orders as the supplier view (past draft, not cancelled or rejected).
  - A line with no product is grouped by its description, under "Uncategorised", so the total still adds up.
  - Read through purchase_order_lines' own policy (Purchasing). No database change.
  - Proved: procurement-analytics.test, 3 new tests; removing the status filter turned 2 red. Also spend.spec.
- 2026-12-16 PUR-008 AP aging and payment proposal: done.
  - The aging buckets were already on the Analytics tab. This adds a weekly payment proposal:
    - invoices approved for payment that fall due by the Sunday after next, overdue ones included, grouped by supplier, in decimal;
    - an invoice with no due date counts as due now;
    - invoices in exception, dispute or still matching that fall in the same window are listed as held and never proposed.
  - It is a proposal only: it moves no money and changes no status. No database change.
  - Proved: procurement-analytics.test, 3 new tests; proposing everything unpaid turned 2 red. Also payment-proposal.spec.
- 2026-12-16 PUR-006 RFQ and comparison grid: done.
  - Requests, quotes, the comparison and awards were already there (0032). 0256 adds order_rfq_awards:
    - one draft order per awarded supplier, at the quoted prices, numbered by the database;
    - the tax rate is the one given, or the venue's default;
    - it is security invoker, so Purchasing write and every order trigger apply, and the order still goes through approval;
    - each award records its order. Once ordered, an award cannot be moved, changed or withdrawn.
  - The comparison dialog has a "Raise draft orders from awards" button.
  - Proved: test 178, 8 checks, falsified three ways (definer function, no guard trigger, no default rate). Also rfq-orders.spec.
  - No new table. rfq_awards gains a guard trigger.
- 2026-12-17 RCP-007 What-if scenarios: done.
  - A "What if" dialog on the recipe page lets someone try a new price per line, or another product in its place.
  - It shows each line's cost now and after, plus the cost of goods, food cost % and margin before and after.
  - Nothing is saved: the live recipe, its approval and its version are untouched.
  - A substitute is costed with its own trim at the same usable quantity. One measured in another unit is refused, not converted on a guess.
  - It uses the same cost-engine functions as the recipe card, so "now" always equals the card.
  - Proved: recipe-what-if.test, 6 tests; costing a substitute with the original line's trim turned it red. Also recipe-what-if.spec, which checks that no save request is made.
  - No database change.
- 2026-12-17 NUT-006 Analysis dashboard: done.
  - The recipe's nutrition panel now shows:
    - energy by ingredient, biggest share first, from the same per-line derivation as the totals. A line with no nutrition data, or no weight to read, is listed as such with no share;
    - energy from fat, carbohydrate and protein at 9, 4 and 4 kcal a gram (the 1169/2011 Annex XIV factors).
  - The macro bar now splits by energy, not by grams. By grams it drew a buttery sauce as mostly carbohydrate.
  - Proved: nutrition-breakdown.test, 4 tests; a wrong protein factor turned it red. Also nutrition-analysis.spec, and nutrition-label.spec still passes.
  - No database change.
- 2026-12-17 PPL-006 Timesheet approval: done (0257).
  - A week (Monday to Sunday, by the UTC date of the clock-in, as payroll reads it) is approved per person. The approval keeps the hours it approved.
  - Approving needs People write, and is refused:
    - for the person whose time it is;
    - while a punch in the week is open;
    - while a correction in the week waits for a decision.
  - Once approved, no punch can be added to or changed in that week, and no correction can be raised or decided against it.
  - No week is locked for good (yves's standing rule). Reopening needs the executive chef, or the head of the person's department where it has one (department_approvers, approver or deputy). It needs a reason, cannot be done by the person, and is stamped with who and when. The hours can then be corrected and the week approved again.
  - The Attendance tab has a Timesheets card showing rostered against worked hours with the difference, whatever blocks approval, "hours differ" when worked hours have moved since approval, and Approve week / Reopen.
  - Proved:
    - test 179: 21 checks, falsified four ways (no lock trigger, self-approval allowed, open punches allowed, reopening by anyone with People write);
    - timesheets.test: 4 tests, which went red when cancelled shifts were counted;
    - timesheets.spec.
  - Data model awaiting yves's sign-off.
- 2026-12-17 PPL-003 Roster rule checks: ticked. It had been built earlier and never ticked.
  - The rota tab already runs checkSchedule (engine/scheduling.ts, 24 tests) and shows these warnings, with the 2003/88/EC articles named:
    - overlapping shifts;
    - short daily rest (11 h);
    - no break past 6 h;
    - no 24 h weekly rest;
    - over 48 h a week;
    - over contracted hours.
  - Skills and certificates are refused in the database rather than warned about: a job role's required_certifications, and rostering somebody on leave (0026, proved in supabase/tests/05_people.sql).
  - Nothing was changed.
- 2026-12-17 Daily log moved to the editable-with-permission rule (0258), the first record type moved after batch yields.
  - A submitted log can be reopened with reopen_daily_log(log, reason). It needs:
    - Daily log write;
    - the executive chef or deputy (kitchen_approver_ok, ADMIN/OWNER where nobody is named);
    - a reason.
  - daily_log_reopenings keeps who, when, why and the version reopened. Nobody can write to it except through the function, and nobody can rewrite it.
  - The log goes back to DRAFT and is submitted again as before. A direct status change without a reopening on record is still refused.
  - Addenda stay. Data pulls stay append-only.
  - The log page has a Reopen button. The submit dialog no longer says "nothing can be changed, including by you".
  - Proved: test 180, 13 checks, falsified two ways (no ledger check in enforce_daily_log; no approver check). Tests 133–135 and 171 are unchanged and pass. daily-log.spec shows the refusal for a non-approver.
  - Data model awaiting yves's sign-off.
  - Next to move over: production batches, stock movements, HACCP records, counts.
- 2026-12-17 Food-safety (HACCP) records moved to the editable-with-permission rule (0259).
  - correct_haccp_record(record, values, corrective action, reason) needs:
    - Hygiene write;
    - the executive chef or deputy;
    - a reason.
  - haccp_record_changes keeps:
    - the old and new readings, and the old corrective action;
    - whether it was a breach, and who had verified it;
    - who changed it, when and why.
    Nobody can write it except through the function.
  - The record keeps what was checked, when and by whom. It loses its countersignature, and somebody other than the recorder must verify it again.
  - The breach is decided again from the corrected reading. Requests and notices already raised stay.
  - A plain edit is refused as before (0184), and recording a new check is still the first answer to a wrong check.
  - The Records table has a Correct button.
  - Proved: test 181, 14 checks, falsified two ways (ledger check bypassed; approver check removed). Tests 121 and 168 still pass. haccp-correct.spec checks that a number is sent as a number.
  - Data model awaiting yves's sign-off.
- 2026-12-17 NUT-005 USDA import: done (0260).
  - Products, "Nutrition from USDA" reads FoodData Central's JSON in the browser. That covers bulk SR Legacy, Foundation, Survey and Branded downloads, a single food's download, or a search result. Nothing is sent anywhere.
  - Nutrients are read by FDC nutrient number. Energy falls back from 208 to the Atwater figures, then to kJ / 4.184. Vitamin A RAE is converted from µg to mg.
  - Each product is matched by name and shown with what would change. A weak match, or one where a number in the name differs ("prep 002" against "prep 001"), is shown and left unticked. Any line can be pointed at another food.
  - Nutrients the food does not list are left as they are, never zeroed. Allergens are never touched.
  - Source flag: products.nutrition_source (MANUAL/USDA), with the FDC id, who and when. A trigger decides it whenever a figure changes, so typing a figure by hand turns USDA into MANUAL, and relabelling without changing a figure does nothing. The product's Nutrition tab says where its figures came from.
  - Proved:
    - test 182: 16 checks. Keeping a carried USDA flag turned two red.
    - usda-import.test: 6 tests. Writing missing nutrients as zero turned one red.
    - usda-import.spec checks that only the ticked match is written, and with exactly the figures the food had.
  - Data model (four product columns) awaiting yves's sign-off.
- 2026-12-17 DOC-001 Document storage and links, and DOC-002 Access control by entity: done (0261, 0262).
  - Documents (certificate, specification, contract, insurance, method, other) are filed on a supplier, a product or a recipe.
    - Files go in a private "documents" bucket, 25 MB, PDF, images, Word or text. Links are signed per request.
    - A row needs its file uploaded first, at <org>/<parent type>/<parent id>/.
    - Nothing is deleted; a renewal is filed beside the old one.
  - Visibility follows the parent:
    - the read policy is an EXISTS on the parent table run as the caller, so a document is seen by exactly whoever sees the record;
    - the file's storage policy asks whether the caller can see the documents row;
    - filing needs write on the parent's section (Suppliers, or Recipes for products and recipes) at the parent's venue.
  - Changing a filed document's title, kind or expiry needs the executive chef, per yves's standing rule, and is stamped with who and when.
  - Expiry alerts: chase_record_document_expiries() runs daily at 06:25. As for asset papers, a document is told at 90, 30 and 7 days unless a later one of the same kind on the same record outlasts it. The notice is filed under Suppliers or Recipes.
  - A "Filed documents" panel is on the supplier profile, the product's "Barcodes and documents" tab, and the recipe page.
  - Proved: test 183, 18 checks, falsified three ways (read policy open; storage read open; no approver check on changes). Also record-documents.spec, and supplier-profile.spec still passes.
  - Gaps:
    - No virus scan (see DECISIONS).
    - The supplier's older certificate register (supplier_certificates, no file) still sits beside the new panel. Linking the two is a follow-up.
  - Data model awaiting yves's sign-off.
- 2026-12-18 Stock movements moved to the editable-with-permission rule (0263).
  - correct_stock_movement(movement, quantity, unit cost, reason) needs:
    - Inventory write;
    - the executive chef or deputy;
    - a reason.
  - It keeps the movement's direction. Zero means it did not happen.
  - stock_movement_changes keeps the old and new quantity and cost, who, when and why.
  - The append-only trigger lets the update through only when that change is on record, and only quantity and cost move. There is still no update grant on stock_movements.
  - A new movement is still the ordinary correction, and how a count posts.
  - Inventory > History has a Correct action.
  - Proved: test 184, 14 checks, falsified two ways (trigger branch opened; approver check removed). Twelve existing stock tests still pass, and movement-correct.spec passes.
  - Data model awaiting yves's sign-off.
- 2026-12-18 Time punches: corrections follow the editable-with-permission rule (0264).
  - Deciding a time correction now needs the executive chef, or the head or deputy of the person's department (timesheet_reopen_ok, as for reopening a week). Before, anybody who could write at the venue could decide one.
  - Who asked and who decided are taken from the session, not from the row sent. Before, a decision could be filed under any name, the defect 0054 fixed elsewhere. The decision time is the database's.
  - A decision stays made. A further change is a new correction.
  - There had been no screen for corrections at all. The Attendance tab now has "Corrections to punches": pick a punch, ask for a corrected clock-in, clock-out or break with a reason, then Approve or Reject.
  - Proved:
    - test 185: 10 checks, falsified three ways (no approver check; trusting sent names; a decision changeable);
    - test 55 now asks and decides in two steps, as two people. Before, one insert claimed both names.
    - time-corrections.spec.
- 2026-12-18 Stock counts: an approved count is reopened by the executive chef, and a posted count is final (0265).
  - Defect found and fixed: the count's status trigger guarded the way into APPROVED and POSTED but not the way out. Anybody with Inventory write could set a POSTED count back to COUNTING, take it through again and post it a second time, writing every difference into stock twice. An APPROVED count could also be set back without a word.
  - Now POSTED and CANCELLED are final. A posted count's figures are corrected through its stock movements (0263).
  - APPROVED goes back to COUNTING only through reopen_stocktake. That needs the executive chef and a reason, and writes stocktake_reopenings (who, when, why, who had approved it). The sign-off is cleared, so the count is approved again by two people.
  - The count screen has Reopen beside Post to stock.
  - Proved: test 186, 13 checks, falsified two ways (exits unguarded; approver check removed). Tests 33, 34, 37, 38, 39, 104, 155 and 156 still pass, and count-reopen.spec passes.
  - stocktake_reopenings awaits yves's sign-off.
- PPL-007 Payroll export: done (2026-12-18, 0266).
  - Each payroll line now splits its hours into ordinary, overtime, holiday and night.
  - The rules are per venue (payroll_hour_rules): overtime past 8 h a day and night 22:00 to 06:00 by default, set by Pay write and stamped.
  - Holiday is every hour of a punch starting on a public holiday, in the venue's zone.
  - Ordinary + overtime + holiday = hours. Night overlaps the other kinds, with the break spread evenly over the punch.
  - These are hour counts only. Premiums are left to contracts and law. The CSV carries the four columns, and the run table shows the split.
  - Proved:
    - test 187, 13 checks;
    - falsified: ignoring holidays turned 2 checks red, not spreading the break 3;
    - removing the view's own Pay filter turned nothing red, because time_entries RLS already hides the punches, so that filter is a second wall without its own check;
    - 55 and 107 still pass;
    - payroll-split.spec and pay-read.spec pass.
  - Bug caught in the draft: `create or replace view` dropped security_invoker on payroll_export_lines, which let any member read every pay line. Test 107 went red, and the migration now restates the option.
  - Data model (payroll_hour_rules, 4 columns on payroll_lines) awaits yves's sign-off.
- PPL-005 Leave and holidays: done (2026-12-18).
  - Balances and approval (nobody approves their own) were already built.
  - The missing part was public holidays. The table had been there since 0053 with no screen, and nothing read it.
  - People > Leave now has a Public holidays card: add a day, mark it closed or trading, remove it, or import a CSV with a preview. Lines that will not import are reported by number and reason.
  - No calendar is built in. Days move with the moon and with the place, so the venue imports its authority's list.
  - A leave request no longer counts a day the venue is closed for a holiday. A trading holiday still counts, and the dialog says which is which.
  - The day count is still the requester's figure, checked by the approver. The database does not recompute it, because half days are a policy not yet set.
  - Proved:
    - test 188, 6 checks. Dropping the section guard turned 3 red. It pins a guard that had no check of its own.
    - public-holidays unit test, 6 tests;
    - public-holidays.spec.
  - Bug caught: a month of 13 made toISOString throw, and the whole import silently showed nothing. It is now reported against its line.
- PPL-002 Roster grid: done (2026-12-18, 0267/0268).
  - The rota has three new actions:
    - Copy to next week: copy_rota_week makes drafts at the same venue times, skips cancelled shifts and copies nothing twice.
    - Publish week: publish_rota_week runs each draft through the shift rules. A refused shift stays a draft and is reported with its reason, and the rest go out.
    - Drag and drop: a shift dragged to another day keeps its times.
  - The person on a shift is told when it is published, moved (SHIFT_PUBLISHED) or taken away (SHIFT_WITHDRAWN). These notices are addressed to the employee, and the staff portal home shows the week's rota changes.
  - Proved: test 189, 13 checks, falsified three ways:
    - no notice turned 2 red;
    - all-or-nothing publish turned 1 red;
    - copying keeps the old status turned 3 red.
  - Tests 43, 87, 175, 47, 74 and 05 still pass, and rota-week.spec passes.
  - Bug caught: copying as somebody without People write returned 0 rather than refusing, because RLS hid the source week. "0 copied" read as an empty week, so it now refuses in words.
- PPL-001 Staff records and documents: done (2026-12-18, 0269).
  - Restricted fields were already in place: employee_private, readable by the person and OWNER/ADMIN, covered by tests 23, 26 and 29.
  - Expiry alerts were missing. CERTIFICATE_EXPIRING had existed since 0027 and nothing sent it.
  - chase_certificate_expiries runs each morning at 06:30 on the 90/30/7 ledger and tells ADMINs and the person. Leavers and past dates are skipped.
  - The staff portal's notices card shows it as "Certificate to renew", in English and Indonesian.
  - Proved: test 190, 7 checks, falsified two ways (no ledger turned 2 red; chasing leavers 2). Tests 127 and 183 still pass.
- PPL-004 Clock-in kiosk and mobile: done (2026-12-18, 0270).
  - Geofenced mobile clocking was already built (0041). The kiosk is new: /kiosk, signed in by a manager with People write.
  - Staff punch with their employee number and PIN, and it toggles in or out. Each punch is recorded as KIOSK under the kiosk session.
  - PINs are stored only as bcrypt hashes, unreadable by anyone. Staff set their own in the portal, or a manager sets them.
  - Five wrong PINs lock that person for 15 minutes. A wrong number and a wrong PIN get the same answer.
  - Photos are optional and off by default. They go in their own bucket and table, are readable with People read, and are swept to storage_deletions after the keep period (default 30 days).
  - Proved:
    - test 191, 23 checks, falsified three ways (no lockout turned 2 red; no PIN check 2; no photo rule 2);
    - kiosk.spec.
  - Bug caught: in and out in one transaction used now() for both and broke time_entries_order. The kiosk now uses clock_timestamp().
  - kiosk_pins, kiosk_settings and kiosk_punch_photos await yves's sign-off.

- INS-004 Role dashboards: done (0271, test 192, role-dashboard.spec).
  - Two new dashboard tiles: Kitchen (overdue and open checks, breaches today, dishes awaiting sign-off, open incidents) and People (leave and time corrections to decide, certificates lapsing in 30 days, on shift now).
  - dashboard_counts is invoker, so RLS answers for the reader. A section they cannot read comes back null and the tile says "Not shared with you", not 0.
  - Role defaults seeded through the seeder registry, never overwriting a venue's own: owner (money first), GM/ADMIN (venue and people first), head chef (kitchen first). Viewer keeps the standard layout.
  - Test 82 now clears role defaults at the start, since it is about the layout mechanism.

- INT-008 Weather and events adapters: done (0272, test 193, weather and events-ics unit tests, weather-feed.spec).
  - Weather from MET Norway behind a WeatherProvider interface; another provider is another implementation. Calendar events from any public .ics feed into known_events.
  - weather_days keeps the newest forecast per feed per day (an older issue arriving late is kept out). Items are keyed on day plus issue time, so a newer forecast applies and a repeat does not.
  - Feed events never touch a hand-typed event. The feed owns a row's name and date; the covers adjustment and note are the person's. A cancellation deletes only an event nobody planned around, otherwise it is flagged.
  - Daily log: "Use the forecast" copies the day's forecast in, credited and marked a forecast, and is refused where somebody typed the weather.
  - Failure tolerant: a provider that is down fails the run with the reason and applies nothing; the log still takes typed weather; the connection shows as not worked recently.
  - feeds-pull edge function, mirroring simphony-pull. Needs WEATHER_USER_AGENT (a deployment's own name and contact) and a schedule every three hours at an odd minute once hosted. Type-checked with deno check in a container; never executed as a function, and never run against the live provider.
  - After a pull that read the calendar, reconcile_feed_events removes this feed's future events it no longer has (dropped, moved off a day, or grown from one day to several), flagging any somebody planned around. Past days are left.
  - Event keys move forward: SEQUENCE/LAST-MODIFIED where the feed has them, else the pull's day, so an event cancelled then reinstated comes back.
  - Bug found in review: pull_daily_log_weather joined integration_connections, which only Administration can read, so a duty manager would always have been told there was no feed. weather_days now carries venue_wide, and test 193 runs the pull as somebody with Daily log and no Administration.
  - Moving a feed's coordinates clears the forecasts it held.
  - weather_days and the two known_events columns await yves's sign-off.
  - Also in this batch: Linux and macOS visual baselines for the products list and recipe editor had been stale since batches 19-20 (USDA import button, recipe what-if, nutrition analysis) and were retaken.

## 2026-12-18 Asset depreciation defaults and disposal history (0273, gaps/batch-25)
- Life in months; per-category defaults with field audit; disposals frozen on approval and kept for audit; history with CSV.
- Test 194 (20 checks), falsified for: freeze removed, FK back to cascade, defaults missing (each turned its checks red).
- Bug found on the way: tests/asset-lifecycle.spec.ts pinned a commissioning date the seed derives from today, so it went red three days after it was written. Now matches any date.

## 2026-12-18 Critical-control alerts (0274/0275, gaps/batch-25)
- Venue rules on CCP breaches, missed critical checks and compliance; adjustable under Hygiene write; notices to Hygiene.
- Test 195 (14 checks), falsified: CCP filter removed, seeding removed, write gate opened (each red).
- Not yet run: the full suite and e2e after this commit, because the local database was emptied for yves's from-scratch sandbox. Run seed_local_demo.sh and run.sh once yves has finished testing.

## 2026-12-20 Sandbox fix list (gaps/batch-26)
- Number boxes hold what is typed (NumberInput, 29 boxes); group box no longer overlaps Nett Qty; Ref% shown as Trim %.
- Nutrition names the ingredients it could not count: no data entered, or measured without a weight (ml, each, portion).
- Recipe approval notices (0276/0277, test 196: 12 checks, three falsifications red); note on send and send-back; approver named on the status card; Waiting for approval strip on the recipe list.
- Versions button on a recipe; Duplicate offers Compare with both dishes filled in.
- /documents register; recipe page shows a documents card before first save.
- Set-up steps on the dashboard for owners and admins; Settings and Administration open a tab from ?tab=.
- Investigated, not changed: "House" (only "Back of house", a default location, and "Front of House", a default department, match in the sandbox); "cannot create a category" (recipe and product categories are fixed lists in code, 12 each, with no way to add one).
- Not run: the full database suite and seeded e2e, because the local database is yves's sandbox. Test 196 was run in a rolled-back transaction against it.

## 2026-12-20 Email confirmation, first-sign-in code, passkeys (0278, gaps/batch-27)
- config.toml: email confirmations on, site_url localhost:5173, passkeys on (rp_id localhost). The local stack was restarted with its data kept.
- 0278: auth_mfa_pending covers every member and accepts a vouched-for passkey (amr 'passkey'; Supabase issues aal1). New: trusted_passkeys, trust_passkey, auth_passkey_second_step. Test 197: 10 checks, three falsifications red. Test 137 updated: cooks and chefs are now asked.
- Gap found, not caused here: test 137 "nobody is granted access" fails with the pre-0278 functions too. The member_access policy refuses before the Administration check does, so the refusal reason differs. Left red for whoever reruns the suite.
- e2e two-step.spec: sign-up confirms through the mail viewer. A new test proves the whole path with a simulated fingerprint reader: confirm, code at first sign-in, add a passkey, then sign in with it straight to the dashboard. Forcing the app to ignore passkeys turns it red. 'Sign in' locators made exact in three specs, now that a second Sign in… button exists.
- Not run: the full DB suite and seeded e2e (yves's sandbox). The two-step spec ran against the sandbox and its test accounts were deleted afterwards.

## 2026-12-21 Procedures (DOC-003)
- DOC-003 SOP library: done
- 0279 adds the SOP_SUBMITTED and SOP_DECIDED notice kinds. 0280 adds sops, sop_versions and sop_acknowledgements, and the functions submit_sop_version, decide_sop_version and issue_sop_to_staff.
- A version is written as a draft, sent for approval, then approved or sent back with a reason. An approved version is never changed. The next approval supersedes it, and both stay readable.
- Approvers: the executive chef or deputy for kitchen sections, an admin for the rest. Never the writer. Critical procedures can be issued to staff through the existing staff documents flow, which records acknowledgements.
- Screen: Operations > Procedures (/procedures).
- Test 198: 22 checks. Three falsifications went red: dropping the approver check, letting the writer approve, and unfreezing approved versions.
- Checked in the browser with a throwaway owner, then deleted: drafted, sent, and the writer's own Approve was refused.
- Not run: the full DB suite and seeded e2e (yves's sandbox).
- DOC-003 is on gaps/batch-27 (PR 111). The follow-ups below are on gaps/batch-28.
- 0281, found reviewing 0280 before going on:
  - Segregation of duties had a hole. An executive chef could send a cook's draft back, rewrite it, send it and approve it, while the record still named the cook as the writer. Now nobody who wrote, last edited or sent a version can approve it, and the last editor and the sender are recorded.
  - Issuing to staff now also needs read on the procedure's own section.
  - The SOP notices mapped to Hygiene, so an author without Hygiene access never saw them. Notices addressed to a person are now readable by that person.
  - Test 198 now has 32 checks. Each of the three fixes was falsified and went red.

## 2026-12-21 Report charts (INS-008, partial)
- Every report has a Chart button. It offers four chart types (bars, stacked bars, line, pie) over the sheet the report already builds, so the report's access gate, cost isolation and caveats carry over. It does not query tables itself.
- PNG download. The picture carries the title, venue, period, the caveats, and how many blank rows were left out. A blank breaks a line and is not drawn as a zero. A pie refuses negatives and more than one figure, and stacked bars refuse negatives.
- The chart choice is remembered per report on that device.
- Hand-drawn SVG with an Okabe–Ito palette. No chart library and no new dependency.
- engine/report-chart.ts has 5 unit tests. Checked in the browser on a test sheet: the four types, the PNG download (opened and read) and the remembered choice.
- Left: scheduling any report. report_schedules allows only profit, labour and flash, and the other reports are built in the browser. Scheduling them needs each report rendered on the server.
- The app runs React 18.3, not 19 as AGENTS.md says. A `ref` passed as a prop to a function component is dropped, which is how the PNG button first did nothing.

## 2026-12-21 Outside links and who holds the keys
- yves asked for a place in Administration for the accounting and till links, the AI provider and the licence, filled in after launch and open only to an appointed administrator. He then asked for a local AI (Ollama) with an address such as http://localhost:11434.
- 0282:
  - connection_administrators. An owner appoints and removes. A removal is stamped on the row and never deleted. Appointees must be current members who have passed the second step.
  - Keyed providers are accounting (Xero, QuickBooks, Sage, other), till systems (Simphony, Lightspeed, Square, Toast, other), AI (Anthropic, OpenAI, Ollama, other) and the licence. Only an appointee reads or writes them or sets their credential.
  - The till file import, the test feed, weather and events stay with Administration writers.
  - An Ollama address is checked when entered (http or https, host and port), and a key is optional.
- Screen: Administration > Connections > "Outside links". It shows who holds the keys (owner appoints, with earlier appointments listed) and four groups. A credential is written and never shown back, only "Credential saved".
- Nothing uses these links yet. They are the place to enter them. Adapters (Xero, the AI import) come later.
- Test 199 has 20 checks. Falsified: the read policy without appointment, no write guard, removal ignored, anyone appointing, and the guard firing before the venue is filled in. Each went red. Test 153's refusal text was updated.
- Found in the browser, not by the first test: the guard trigger sorted before set_org_id, so an appointed administrator adding a link from the app (which sends no venue) was refused. The test had named the venue explicitly. The trigger was renamed to sort after set_org_id, and a test now inserts without a venue.
- Browser, with a throwaway owner (deleted after): appointed self, added a Xero link with a key (saved, never shown in the page) and an Ollama link at http://localhost:11434.

## 2026-12-21 The venue's own AI, with a fallback and an audit (AI-002, AI-007)
- AI-002 Provider abstraction: done
- AI-007 AI audit: done
- 0283 adds the VENUE key source. 0284 adds:
  - ai_routes(org): the venue's active AI links in the administrator's order (settings.priority, then oldest). No keys are returned. Only a local model's address is.
  - start_venue_ai_call / record_venue_ai_call: a claim row before the call and an outcome row after it, both in ai_usage with the person who asked, the link and the task. One outcome per claim, through the new outcome_of column. Unknown tokens stay unknown rather than becoming zero. Only chefs, admins and owners may ask.
- New function ai-venue makes one call through one link (Anthropic, OpenAI, OpenAI-compatible "other", or Ollama reached from the server). The key is read from the vault as the service role and never returned or logged. The provider's error text is not forwarded.
- engine/ai/venue.ts walks the links in order. Server links go through ai-venue. A local Ollama is called from the browser, because a cloud function cannot reach the venue's machine, and it still claims and records. It has 5 unit tests.
- Settings > Assistant has a third choice, "The venue's AI links". The assistant and recipe import both honour it.
- Outside links: the AI group now has Model, "Order to try" and, for Other, an API address.
- Two existing bugs fixed:
  - The key-source choice was never saved (persist() left it out), so "shared key" reset on reload.
  - The assistant ignored the key source entirely, so a venue on the shared key was told to add a key.
- Test 200: 17 checks. Falsified: a server link's address leaking from ai_routes, a viewer asking, someone else writing an outcome, and a turned-off link being used. Each went red.
- End to end against the local Ollama (qwen 4B) with a throwaway owner, deleted after. Links: a broken server link (order 1), Ollama via the server (order 2) and Ollama from the browser (order 3).
  - The broken link failed with NETWORK_ERROR and fell back to the second, which answered "ready".
  - With the server links off, the browser link answered.
  - The ledger showed a claim and an outcome row for each attempt, all naming the person.
- To make the new function load, the local stack was restarted (supabase stop/start). Its data was kept: one user and one venue.
- Noticed, not changed: a venue with any AI usage cannot be deleted, because ai_usage's append-only trigger blocks the cascade. That may be the intended retention. It needs a decision before venue deletion is offered.

## 2026-12-21 Recipe import from a web page (AI-004)
- AI-004 Text and URL import: done
- Recipe import, under "Paste a recipe", gains "Or a recipe page's web address". The page's own schema.org JSON-LD is read first, which is exact and needs no AI. Only a page without it goes to the AI, as text. The preview notes say which happened.
- engine/recipe-from-page.ts handles @graph, HowToSection, mixed fractions, ½, decimal commas and units. A line it cannot read keeps its text, with the quantity blank rather than zero. 5 tests.
- New function fetch-page fetches the page server-side, because the browser is blocked by CORS. Guards:
  - signed-in venue members only;
  - http and https only, on ports 80 and 443;
  - the host must not be, or resolve to, a private, loopback, link-local or carrier-grade NAT address, checked on every redirect hop;
  - 10 seconds, 2 MB, HTML only.
- engine/public-address.ts is copied to the function by sync-edge-engine. 18 tests.
- Checked live:
  - a BBC Good Food recipe: 6 lines, 4 with quantities, 5 steps, plain flour 100 g;
  - refused: localhost, 127.0.0.1:55321 (the API), 169.254.169.254 (cloud metadata), 10.0.0.1, host.docker.internal on 80 and 11434, [::1], file://, and port 8443.
- The local stack was restarted again to load the new function. Its data was kept.

## 2026-12-21 Recipe import from a photo or PDF (AI-003)
- AI-003 Photo and PDF import: done
- Recipe import has a new "Choose a photo or PDF" button.
  - A PDF with its own text layer is read as text, which is exact and cheap and works with any model.
  - Only a scan goes as page pictures, capped at 4 pages, and the preview says how many later pages were left out.
  - Photos are shrunk to 1600 px as JPEG in the browser before sending.
  - The text-or-pictures choice is in engine/recipe-source.ts (4 tests). pdf.js (pdfjs-dist, Apache-2.0) is loaded only when a PDF is chosen.
- Each line now carries a confidence (high, medium or low) from the model. The review lists "Not sure at all" lines, then "Fairly sure, check" lines, above the importer's own problems. An unknown label is dropped rather than guessed.
- The venue's server link now forwards photos (Anthropic and OpenAI-compatible formats), up to 4.
- Bug found: a local thinking model (qwen3.5 on Ollama) spent the whole token allowance thinking and returned an empty answer. Local Ollama calls now send reasoning_effort "none", from the browser and from the server. OpenAI rejects that value, so it is only sent to Ollama. An empty answer cut off by the limit now says so, instead of "empty answer".
- Checked against the local qwen3.5 4B:
  - a generated recipe PDF was read as text in 13 s;
  - a photo of the same card was read as a picture in 16 s;
  - both returned 6 lines with confidence labels.
- Found on the way: on the text path the small model invented units ("10 tbsp shallots") and still marked them "high". The confidence is the model's own claim, so the review copy says every line must still be checked against the original. Nothing is written until the cook applies the preview, and unknown ingredients are reported, never created.

## 2026-12-21 Substitutes with cost, energy and allergen impact (AI-006)
- AI-006 Substitution and cost suggestions: done
- A recipe's "What if" dialog (RCP-007) has "Suggest" on each product line. Candidates:
  - come only from the catalogue: active products in the same category, similar names first;
  - each shows the cost change for the line (decimal, only for the same unit, otherwise "not comparable"), the energy change (otherwise "unknown", never 0), and any allergen added or removed. An added allergen is shown in red.
- Picking one puts it into the what-if, so the cost of goods, food cost and margin update. A line under the totals gives the whole recipe's energy change and any allergen the swaps would add. Nothing is saved.
- "Ask the AI for ideas" sends the dish, the ingredient and the stocked names. The model returns names only. They are matched to the catalogue, and anything not stocked is listed as not costed. The figures are always the catalogue's, never the model's.
- engine/substitute-suggest.ts has 5 tests (decimal cost, unit refusal, unknown energy, added allergen, ranking, matching ideas).
- Checked in the browser on the sample catalogue: Beef Tenderloin offered Ground Beef (−Rp 140.481, +211 kcal) and Lamb Rack. Picking Ground Beef moved the cost of goods from Rp 199.101 to Rp 53.001 and the energy by +211 kcal. No page errors.
- The AI module's tickets are done except AI-005 (assistant core).

## 2026-12-21 The assistant answers within what this person may open (AI-005)
- AI-005 Assistant core: done
- engine/ai/assistant-scope.ts has 4 tests. It enforces three things on the app side, not by asking the model:
  - The model is told only the screens this person can read, from their section access. A cook without Administration is not offered it and is not told it exists.
  - A link in an answer is kept only if it points at one of those screens. Outside addresses and protocol-relative ones become plain text, because an answer that read a pasted email could otherwise carry a phishing link with the app's authority. A bare "/inventory" naming an allowed screen becomes a link to it.
  - The recipe or product on screen is summarised from what the app already loaded for this person under row-level security, with the venue's currency. Allergens are given by written name, and "none recorded" is said as that, not as "contains none".
- The prompt no longer names the product, since the name is not settled (BRD on hold). Bold (**x**) renders instead of printing asterisks.
- An own-key OpenAI-compatible link to a local Ollama (port 11434 or localhost) is also told not to think, the same fix as AI-003.
- Checked on the local qwen3.5 4B with the sample catalogue, on a recipe page. Asked for the allergens, food cost and where to check stock, it answered "Milk", "27.8 %" and a working Inventory link. Before the currency was added, it had invented "€".

## 2026-12-21 Training and certificates checked, and a pass that was refused (PPL-008)
- PPL-008 Training and certificates: done
- Most of this had been built under other tickets:
  - courses with training material (0034, the staff comms tab);
  - multiple-choice and written quizzes marked against the course's own pass mark (0034, 0035, 0083);
  - a certificate issued on completion with the course's expiry (0034), chased at 90, 30 and 7 days (0269);
  - exams sat in the staff portal.
- What was missing was a test of the issue itself. Test 201 is it, with 14 checks, and it found a defect on its first run:
  - A venue member who is also an employee without People edit access, such as a sous chef, passed their own exam and was refused: "you do not have edit access to People". The completion update hit the section guard, and the whole attempt rolled back. The screen reported an error, and the rota kept refusing someone who had passed.
  - Portal-only staff were unaffected, because the guard waves non-members through.
- 0285 fixes it narrowly:
  - mark_quiz_attempt sets the transaction-local hcos.own_exam_pass to the employee, only on their own verified pass, and clears it afterwards.
  - The People guard on training_assignments (UPDATE) and employee_certifications (INSERT) skips only rows for that employee while the setting is on.
  - The trigger names are unchanged.
- Falsified both ways: the guard without the exception turns 6 checks red; the exception for anyone turns "cannot write themselves a certificate" red.
- Tests 25, 66, 29, 190, 192 and 02 still pass.

## 2026-12-21 Housekeeping on the venue's day, rooms per attendant hour, board filters (HSK-005, HSK-002 part)
- HSK-005 Productivity KPI: done
- Defect fixed (0286): housekeeping_workload and unit_overview turned a shift's start into a UTC date, then compared it with current_date, which has been the venue's date since 0082. In Bali a 06:00 shift starts at 22:00 UTC the day before, so a morning attendant showed 0 minutes rostered, auto-assignment had nobody to give rooms to, and the overview's "shifts today" missed every shift before 08:00. Both views now read the shift's day in the venue's time zone.
- **Gap, partly fixed since (0287, below):** the same explicit `AT TIME ZONE 'UTC'` date cast is in about twenty more views and functions. Views: labour_cost_daily, payroll_hours_daily, cost_of_goods_daily, production_usage_actual and _theoretical, prep_label, prep_shelf_life. Functions: enforce_housekeeping_assignment, enforce_shift_rules, pour_variance, post_sales_consumption, the *_report functions, import_pos_item_sales, timesheet_week_approved, timesheet_approval_rules. Some compare instants, where UTC is harmless. Others put a night's labour or takings on the wrong day for a venue east of UTC. Pay is among them, so each needs its own look and its own test rather than a sweep.
- housekeeping_productivity(from, to): rooms finished per rostered hour, per attendant.
  - Hours are the published rota, less breaks, counted only on days the attendant had housekeeping work.
  - Rooms with nothing on the rota give no rate, not zero or infinity.
  - Invoker rights.
- Reports > Housekeeping shows it per attendant. The venue figure is total rooms over total hours, not an average of rates, which would weight a part-timer's single room like a full-timer's week (engine/housekeeping-productivity.ts, 3 tests).
- Test 202 has 5 checks. Putting back the UTC view turns "a 06:00 shift in Bali counts for today" red (0 instead of 480). Tests 03, 21 and 12 still pass.
- HSK-002, in part: the room board has filters by floor, state, occupancy, attendant and room number, each choice with its count, kept for the session (engine/room-board-filter.ts, 2 tests). Not seen in a browser: the sample mode has no rooms and the sandbox has none. Offline is still to do, so HSK-002 stays open.

## 2026-12-21 A night's labour, a day's overtime and its cost of goods fall on the venue's day (0287)
- labour_cost_daily, payroll_hours_daily and cost_of_goods_daily put each punch and stock movement on its UTC date. For a venue east of UTC, everything before midnight UTC (08:00 in Bali) landed on the day before:
  - **Pay:** a 06:00 to 12:00 and a 13:00 to 17:00 shift on one Bali day were split across two UTC dates and paid with no overtime instead of 2 hours. The holiday test in the same view already used the venue's day, so the two disagreed.
  - **Profit per day and the takings comparison** put the morning's labour and usage beside the wrong day's takings.
- All three now read the day in the organisation's own time zone, not the session's, because payroll is also built by the UTC scheduler. org_timezone(org) is definer rights, so an invoker view never gets a null day and drops a punch. For a UTC venue, including every fixture and the default, nothing changes.
- Test 203 has 5 checks. Putting the UTC views back turns three red (6+4 hours on two days, 0 overtime, the waste on the previous day). Tests 13, 14, 20, 55, 57, 76, 79 and 187 still pass.
- **Still open from the list above:** production_usage_actual and _theoretical, prep_label, prep_shelf_life, unit_overview's other columns, enforce_housekeeping_assignment, enforce_shift_rules, pour_variance, post_sales_consumption, the *_report functions, import_pos_item_sales. (The timesheet week was fixed in 0288, below.)
  - The rota rules (2003/88/EC rest periods) compare instants and are likely right as they are.
  - The timesheet week and the reports are next most likely to matter.

## 2026-12-21 A timesheet week is the venue's week (0288)
- timesheet_approval_rules and timesheet_week_approved (0257) dated punches in UTC. In Bali, Monday's 06:00 punch is Sunday 22:00 UTC, so:
  - it was approved in the week before, and the approved total disagreed with the timesheet on screen;
  - it was locked by the wrong week, so a correction was refused while its own week was still open;
  - an open Monday-morning punch did not stop its own week being approved.
- Both now use org_timezone (0287). They are the 0257 bodies with only that changed.
- Test 204 has 6 checks. The UTC bodies turn three red (8 hours in the wrong week, 8 instead of 16, a lock from the wrong week). Test 179 still passes (21).

## 2026-12-21 The rest of the days that were UTC's (0289)
- These turned an instant into a UTC date where the day means the venue's. East of UTC, anything before 00:00 UTC fell on the day before:
  - **prep_label / prep_shelf_life:** a prep made at 07:00 in Bali was labelled as made yesterday with its use-by a day early, and it expired at 08:00 local instead of midnight. A use-by is a legal statement (1169/2011), so it is wrong even when it errs safe.
  - **enforce_housekeeping_assignment:** refused rooms to an attendant whose shift starts before 08:00 local ("not rostered").
  - **enforce_shift_rules:** compared a shift's UTC day with approved leave. The 2003/88/EC rest checks compare instants and are unchanged.
  - **post_sales_consumption:** stamped the period's usage at 23:59:59 UTC on its last day, which is the next morning in Bali, so it went into the next period.
  - **production_usage_actual and _theoretical, pour_variance, and the requests, production, maintenance, housekeeping and HR-case reports:** the day each thing is counted under, and the period filter.
- import_pos_item_sales keeps its UTC check, since a day's tolerance already covers every venue's tomorrow.
- Test 205 has 3 checks; the UTC bodies turn all three red. The affected suites still pass: 08, 141, 146, 22, 23, 34, 43, 52, 54, 69 to 73, 03, 05, 12, 142, 172, 189, 30, 86, 87. Test 30 only errors in my single-transaction runner, which merges its two transactions; run.sh runs files whole.
- After 0286 to 0289, no view or function in public spells out `at time zone 'UTC'` to make a day, apart from import_pos_item_sales and the "produced at … UTC" stamp. That sweep only looked for the literal text, so 0290 (below) picks up what it missed.
- **Not proved by a watched-red test:** pour_variance, production_usage_*, post_sales_consumption's stamp, and the requests, production, maintenance and HR-case reports. They are the same one-line change as the proved ones, and their existing suites pass.
- The same mistake in the app: four screens took "today" from `toISOString()`, which is UTC. They now use venueToday(), the venue's date (lib/today.ts):
  - the till import's default business date, which before 08:00 in Bali defaulted to yesterday;
  - the sales forecast's today;
  - which public holidays count as past;
  - a new menu's active-from date.
  Date arithmetic on already-chosen dates (rota weeks, report ranges) was left alone.

## 2026-12-21 Today is the venue's today: date columns and the housekeeping report (0290)
- **housekeeping_report:** 0289 left it as `current_date - <venue's date>`, which mixes two clocks when the report is rendered by the scheduler (UTC). There, before 08:00 in Bali, a room changed that morning read -1 days. Inside an API request, 0082 already makes the two clocks agree. Both sides now use the venue's today. (Found on review of 0289.)
- **Fifteen date columns defaulted to current_date:** received_on on lots, receipts and invoices; opened_on; found_on; read_on; valid_from; and others.
  - **Correction (2026-12-22):** 0082 already puts every API request in the venue's time zone, so through the app these defaults were the venue's day. The wrong day came only from writes with no request: scheduler jobs, functions run by the system, and imports run as postgres. The original note here overstated it.
  - The trigger is still the right fix. It does not depend on the session, and a person at two venues gets each row's own venue's day.
  - The defaults are replaced by one trigger, fill_venue_day, named a0_ so it fires before the triggers that read the date. It fills a blank date with venue_today(org). A date that was given is kept.
- Test 206 has 6 checks:
  - leave on the venue's day (the enforce_shift_rules change in 0289, now proved);
  - a blank date is the venue's today, in whichever zone differs from UTC's date when the suite runs;
  - no column defaults to current_date.
  The 0289 rota body and the old default turn four checks red.
- **Still open (counted, not fixed):** about 27 functions and 25 views use `current_date` for "today". For a venue far from UTC that is the wrong day for part of each day, for example overdue badges and "due this week". Each needs its venue in scope, so they are left for a careful pass rather than a regex. Expression indexes were checked: none uses a time-zone expression.
- 38 suites on the fifteen tables pass. Six suites (102, 106, 148, 149, 62 and 30) fail in my single-transaction runner whether or not 0290 is applied. They depend on run.sh running each file on its own; CI runs them on an empty database.

## 2026-12-21 INS-009 BI API: done (0291)
- **What it is:** Power BI and Tableau read takings (SALES) and cost of goods (COST_OF_GOODS) through `GET /functions/v1/bi-feed/<sales|cost-of-goods>?from=&to=[&format=csv]` with `Authorization: Bearer <key>`.
  - Both tools send a Bearer header (checked 2026-12-21). Power BI needs a fixed base address with RelativePath for scheduled refresh, which this layout gives. Tableau's route is its REST API Connector, because WDC 3.0 is deprecated.
  - A key in the address is refused, not ignored.
- **Keys:** only the appointed connection administrator (0282) makes and revokes them, under Administration > Connections.
  - Only the SHA-256 is stored; the secret is shown once.
  - Each key is scoped to datasets and has an expiry. A revocation needs a reason and is stamped.
  - The hash column is not granted to anyone.
- **No pay-derived data, decided on yves's behalf:** labour cost and profit per unit read the PAY section, and 0169 makes every pay read traceable to a person. A key belongs to nobody, so the scope check refuses LABOUR.
- **bi_read** (definer, granted to service_role only; bi-feed calls it with the service key, since test 23 forbids anything callable before sign-in) filters by the key's own venue and never by a venue the caller names. A call with an unknown key is not logged.
  - It returns a refusal as a value, so the call ledger keeps refused calls.
  - Caps: 366 days and 50,000 rows per call, with a truncated flag (in a header for CSV).
- **bi_calls** is append-only but leaves with its venue. ai_usage blocks that cascade, the gap noted earlier; this ledger does not.
- **Proved:** test 207 has 17 checks. Removing the venue filter, the revoked check, the expiry check or the cascade exception each turns its check red. 7 unit tests cover request parsing, status codes and CSV.
  - CSV quoting stops a leading = + - @ from running as a formula; a negative number is left alone.
- **Live:** a key made on the screen by a throwaway appointed administrator read its venue's takings as CSV (200, row count in a header). A wrong key gave 401, an out-of-scope dataset 403, and a key in the address 400. The probe venue and user were deleted afterwards.
- `supabase/config.toml` sets `verify_jwt = false` for bi-feed only. The function has to be loaded with `supabase stop && supabase start`.

## 2026-12-21 HSK-004 Inspection checklists: done (0292)
- Versioned room inspection checklists (housekeeping_checklists). A change saves a new version and retires the old one, and nothing is edited or deleted. Every venue starts with an eight-item "Room inspection" list through organization_seeders. Its items and which of them are critical or maintenance were decided on yves's behalf.
- An inspection against a checklist:
  - answers every item and keeps a copy of the items;
  - cannot pass with a critical item failed;
  - takes its score from the answers;
  - writes its findings from the failed items.
- What fails becomes work, in the same transaction:
  - A failed room gets a new cleaning task for the venue's today. It goes back to the same attendant if they are rostered, otherwise it is unassigned.
  - Each failed maintenance item raises a work order (source INSPECTION) in the inspector's name, even if the inspector has no Maintenance access. Their claims are cleared for that one insert, as 0155 does.
- Test 208 has 15 checks. Dropping the follow-up trigger, the critical rule or the claims clearing each turns checks red. Suites 03, 86, 71, 02 and 202 still pass. There are 4 unit tests.
- Seen in a browser (2026-12-22), as a throwaway venue owner: the default 8-item list showed. With a critical and a maintenance item failed, Pass was disabled and the screen read "Score 75 … 1 maintenance job will be raised". Recording it gave a pending re-clean task and a work order in the inspector's name. The probe venue and user were deleted afterwards. The checklist editor itself was not exercised.
- 2026-12-22, from review of 0292:
  - A checklist meant for another room type is refused (test 208, 17 checks).
  - The re-clean task's fallback to unassigned now catches only the assignment refusals (plain raise_exception), not every error.
  - **Gap, named and not closed:** an inspection with no checklist is still accepted and can pass a room on a typed score. Requiring one needs the demo seed's 145 inspections and suites 03 and 86 rewritten first.
  - **Not tested:** the fallback to unassigned when the attendant is no longer rostered.
- INS-009 change after CI: unknown-key calls are no longer logged. No venue could see those rows and nobody could delete them (test 207, 19 checks).

## 2026-12-22 Today on the boards is the venue's today, for the scheduler too (0293)
- I had missed 0082: it sets each API request's session to the venue's time zone, so `current_date` in a view was already right for a single-venue user. It was wrong in two places:
  - in UTC scheduler runs. A scheduled report (0155) gets its period on the venue's calendar, and inside it only profit_trend's is_open flag reads the session's date, a one-day edge that is left as it is;
  - for a person at two venues, whose request takes one venue's zone.
- Ten views now name the row's own venue's day: housekeeping_board, my_rooms, rooms_to_inspect, housekeeping_workload, housekeeping_replenishment, calibration_due, maintenance_due, employee_task_board, unit_overview and venue_overview.
- The `starts_at::date` casts 0286 introduced, which relied on the session zone, now name the venue's zone.
- Test 209 runs in a UTC session, as the scheduler does, using a zone whose date differs from UTC's at that moment:
  - a task dated the venue's today is on the board, the inspection list and the workload;
  - a task due today reads 0 days;
  - the overview's date is the venue's today.
- With the 0082 hook the earlier 0287–0289 fixes stand: they replaced explicit `AT TIME ZONE 'UTC'`, which ignored the session. So does 0291/0292's use of venue_today.
- **Still on the session's date, and right for API calls through 0082:** the remaining roughly 40 current_date uses (chase_*, reference stems, supplier windows, reports). The chase_* functions run from the scheduler and need their "already chased" marks moved with them, so they are a separate change.

## 2026-12-22 An attendant is told which rooms are theirs (HSK-003, 0294/0295)
- HSK-003 Cleaning tasks: done.
- Rooms were already given out under the shared engine's rules: the rota decides who may take one, and My day lists them (NOT-004). What was missing was the notice every other assignment sends.
- Changes to housekeeping_tasks now send ROOMS_ASSIGNED and ROOMS_WITHDRAWN through notify_recipients. They go to the employee, so they reach the staff portal and not the managers' bell.
  - One notice per person, day and statement, so handing out a floor is one notice, not fourteen. These are statement triggers with transition tables.
  - A re-clean from an inspection is named as one.
  - A task dated before the venue's today tells nobody. A finished room that is cancelled is not "withdrawn".
- The portal's "Rota changes this week" card lists them (en and id).
- Test 210 has 15 checks, including a re-clean labelled as one and an unrostered re-clean sent to nobody. Falsified four ways, each red: no date filter, per-row notices, finished rooms counted as withdrawn, and the re-clean label not matched.
- Seen in a browser: a throwaway venue with an attendant (linked by work email) was given two rooms and then had one taken. The portal card showed both lines beside the shift notice. The probe was deleted.
- **Found, then fixed:** the staff portal showed every shift, clock-in and publish date in the browser's zone. A portal user is not a member, so the venue settings never loaded and fell back to the browser. They now load the zone through venue_timezone() (0082's definer function), and the portal's twelve time and date formats name it. Checked in a browser set to New York for a Bali venue: "Next shift Wed 07:00 AM", which matches the rota notice. A leave carry-over date (a calendar date, not an instant) is left as it was.

## 2026-12-22 HSK-001 Extract requirements: done (checked 2026-12-23)
- The housekeeping SPEC was reconstructed from migrations 0056 to 0295. I then checked it against Gap Brief Part 2 §1, §4.1–4.3 and §7.2, which is in `docs/programme/` (I had wrongly said it was outside the repo).
- Eight gaps are now tickets HSK-006 to HSK-013: a per-venue switch, out of order versus out of service, public-area frequencies, today's movements, room priority, suggested assignments, minibar/linen to stock, and lost-and-found proof.
- It records the database-enforced rules, the named checklist gap, and the hotel-timing decision (in DECISIONS).
- HSK-002 (offline) is the only open housekeeping ticket.

## 2026-12-22 CI on PR 113: what was red, and why
- **Profit by outlet was slow (0296).** unit_profit_daily computed "goods nobody gave an outlet" as a subquery that rescanned and re-checked every stock movement for each outlet and day. It now aggregates once and joins.
  - The output is identical: same 210 rows, same hash on a scratch copy of the demo venue.
  - The query time fell from 1.3 s to 0.55 s.
  - The keyboard suite's drill-through test had been finding the reports page still loading.
- **A token refresh reloaded the whole app.** Every auth event re-read memberships, the catalogue and the access grid, including the repeated SIGNED_IN supabase-js sends for the same person. Now only the session is replaced. The dashboard's set-up steps are keyed on ids, not objects.
  - Their member count asked for a column that does not exist, so the steps never showed. Fixed.
- **Tests 202 and 205 depended on the hour.** They went red between 16:00 and 24:00 UTC, when Bali's date is a day ahead. Both now use venue_today.
- **Visual baselines.** The editors were updated to features already on the stack, using CI's own renders. Of the seven images, three were opened and compared by eye. The other four were taken on the same reasoning, and the commit overstated that they had all been looked at.
- **Not covered by CI:** the auth change for owners who must use two-step sign-in. CI's demo venue defers that requirement. Reading the code shows that the two-step and passkey-enrolment screens reload the page after verifying (two-step.tsx), and a passkey sign-in starts with no session. Neither depends on the refresh event that is now skipped.
- A scratch database (`hcos_scratch`, beside the sandbox) was built from the migrations and the demo seeds to profile the reports. The sandbox itself was not touched. Stubs stood in for pg_cron and vault there.

## 2026-12-23 INT-009 MCP server: done
- **Database (0297).** Agent keys per person. An on/off switch per venue for the connection administrator. agent_identity() turns a key into the person's claims at aal1. An append-only call ledger, and proposals.
  - A statement trigger on all 270 tables refuses every write on the agent path.
  - Test 211 has 35 checks. Stock, takings and approval writes are each made first by the person (accepted), then by their agent (refused).
  - Watched red: with the guard dropped, those checks fail, and a new table without the guard fails the coverage check.
- **Endpoint (supabase/functions/mcp).** Dual-era MCP over HTTP, with 9 read tools and 2 propose tools. Each tool runs as the person in a transaction over SUPABASE_DB_URL (deno-postgres, MIT).
  - Tested end to end against a throwaway venue: both handshakes, the reads, a proposal, the header checks, and the 401, 403 and 405 refusals. The venue and its user were deleted afterwards, and the sandbox is still at 1 user, 1 venue.
- **Screens.** Administration > Connections has the switch, the live keys and every call. Settings > Assistant has my keys, how to connect, the proposals waiting for me, and what my agents did. Checked in the browser, including marking a proposal done.
- **Gaps.**
  - Not proved in CI: the endpoint itself. CI has no edge runtime step; the database rules it relies on are in test 211.
  - A proposal's "Record it in Stock" button opens the screen but does not pre-fill it.
  - There is no OAuth for clients that require it.
  - agent_guard_all() must be called by any migration that adds a table; test 211 goes red until it is.

## 2026-12-23 Housekeeping gaps from Gap Brief Part 2 (HSK-006 to HSK-013): done
- `HSK-006 Switch housekeeping off per venue: done`. 0298 adds venue_modules and an append-only event log. Only an owner can switch it, and must give a reason. While it is off, new cleaning tasks are refused. The sidebar and the command palette hide the section. Settings > Venue has the switch.
- `HSK-007 Out of order separate from out of service: done`. A room out of service says whether it is broken (out of order) or held back. The flag clears when the state changes.
- `HSK-009 Today's movements screen: done`. `HSK-010 Room priority on the board: done`. Today's flags (VIP, early arrival, late checkout) show on the board and sort it. The database records the day they were set, so yesterday's VIP does not show today. Movements are shown on the board as occupancy plus flags, not on a separate screen.
  - Bug fixed: the browser used to send the occupancy stamp. The database now stamps it, and ignores a back-dated one.
- `HSK-011 Suggested balanced assignments: done`. The balancing already existed: proposeSheets splits rooms by cleaning minutes per room type, within each person's rota. What was missing was the review. It now opens before publishing, the supervisor can move rooms, and nobody is told until they publish.
- `HSK-013 Lost and found: photo, disposal list, release proof: done` (0299, 0300).
  - Each item can be photographed. Lost property is now an attachment parent, and its photos are kept one year.
  - The hold period is a venue setting (default 90 days). lost_property_due lists what is past it.
  - A return needs an image attached to that item: a signature drawn on screen or a handover photo. When retention later removes that image, the return stays on record.
- `HSK-008 Public areas on a cleaning frequency: done` (0301).
  - Each public area can have a schedule: every N days, so many times that day. raise_public_area_tasks() makes the day's unassigned tasks. It is safe to run again, pg_cron runs it hourly, and it uses each venue's own date.
  - It skips venues with housekeeping off. Supervisors can also run it now.
- `HSK-012 Minibar, linen and amenities posted to stock: done` (0302).
  - room_consumption is append-only. A finished clean logs the room type's standard amenities. Attendants log minibar, linen and extra amenities from the board.
  - Inventory posts amenity and minibar lines as USAGE at the current price; linen is never posted. A mistake is a negative line that names the line it corrects.
  - Deleting a task, a room or the venue goes through. That was found by deleting a probe venue, which the first draft refused.
- **Proof.** Tests 212 (21 checks), 213 (13), 214 (12) and 215 (22). Each was watched red with its triggers dropped: 6, 4, 4 and 12 checks failed. Tests 03, 07, 09, 25 and 115 were updated for the new behaviour and registries.
  - The full local run has 17 failures, all in suites that need the CI demo seed (suppliers, recipes, the executive-chef approver). The sandbox has none of that.
  - 1290 unit tests pass. tsc is clean. Lint has 0 errors.
  - Checked in the browser with a throwaway venue: flags, logging minibar use and posting it, a lobby twice a day, the hold field, and switching housekeeping off (the section disappeared). The venue and its user were deleted afterwards.
- **Gaps.**
  - Attendants who use only the staff portal cannot log room use there yet; it is on the board.
  - ~~Nothing deletes expired attachments yet (0059).~~ Fixed the same day by 0303, below.
  - Whether housekeeping is priced separately is still yves's call.

## 2026-12-23 Media past its retention is removed (0303)
- 0059 gave every photograph and video a delete-after date, from its venue's retention table, and nothing ever acted on it. Photos of incidents, deliveries and guests' belongings were kept for ever, whatever the venue had set. GDPR Art 5(1)(e).
- sweep_expired_attachments() runs daily at 03:50 UTC. For each file past its date it:
  - queues the file for deletion from storage (the 0080 queue);
  - writes an append-only attachment_expiries line saying a file was there, whose it was and when it went;
  - removes the attachment row.

  The record the file was attached to stays.
- Test 216: 12 checks. With the sweep stubbed and the append-only trigger dropped, 6 went red.
- Gap: there is no legal hold. A file needed for a claim beyond its retention can only be kept by lengthening that kind's retention.

## 2026-12-23 Reports draw their tabs at once
- The keyboard test for the dashboard drill-through timed out twice in CI. The Reports page drew no tabs until all twenty report reads had returned. The tabs now draw straight away, and only their contents wait.

## 2026-12-23 The expiry chasers count from the venue's day (0304)
- The four expiry chasers run from pg_cron in UTC: certificates, asset documents, warranties and contracts, and record documents. They counted days from current_date. For a venue east of UTC, every notice came a day late until midnight UTC.
- They now count from venue_today(org), row by row. They were restated from the live definitions with only that change. Marks already sent are keyed on the expiry date and the threshold, so none move.
- Test 217 runs with the venue at UTC+14 and the session at UTC−12. With the old definition, the 7-day notice was a 30-day one (watched red).
- What remains of the "about 40 current_date uses": they run inside API requests, whose session 0082 sets to the venue's zone, so they are right there. None of the other scheduled jobs (alerts, HACCP tasks, cooling, requests, report schedules) reads current_date.

## 2026-12-23 Files held past their retention (0305); room use from the staff portal (0306)
- **Holds (0305).** Anyone with edit rights to a record's section can hold its photographs, with a reason. While the hold is open, the nightly sweep (0303) leaves those files alone. Only an owner releases a hold, with a reason. Holds are never edited or deleted.
  - Photo galleries have "Keep these photographs past their retention".
  - Settings > Venue lists the open holds.
  - Lost property rows now show their photos.
  - Test 218: 14 checks. With the guard dropped and 0303's sweep restored, 8 went red.
- **Room use from the portal (0306).** An attendant logs minibar, linen and amenities from their room card in the staff portal. It is allowed only for a room on their own sheet today, and only for the venue's housekeeping items: the consumables list, items already logged, or a minibar, amenity or linen category. Portal users still cannot read the catalogue. Inventory posts the lines as before.
  - Test 219: 11 checks. With the checks taken out of the function, 6 went red.
- **CI.** allergens-offline.spec.ts (ALG-003) is now in the accessibility and keyboard step. It had never been run by CI.

## 2026-12-23 More reports can be scheduled (0307, INS-008 done)
- Fifteen reports can be scheduled, up from three:
  - Pay: financial summary, labour productivity, payroll.
  - Revenue: sales by channel, sales by weekday.
  - Departments: maintenance, housekeeping, production, traceability, handover, HR cases, requests.
- One server renderer draws any of them. It calls the report's own function as the person who made the schedule and writes the function's declared columns, leaving out ids.
- A text cell starting =, +, @ or a tab gets a leading apostrophe, so a spreadsheet won't run it as a formula.
- A schedule needs read access to its report's section. Before this, Pay was required for every schedule.
- The reports find their venue from the maker's chosen venue. A transaction-local hcos.report_org now comes first, honoured only for a member, so a run reads the schedule's venue.
- INS-008 PROGRESS line: `INS-008 Report builder and exports: done`.
- Test 220: 11 checks. With the section check taken out of the policy and the formula guard removed, 2 went red. The id filter is doubled (by type and by name), so removing one leaves the check green.
- Test 163 changed: an unknown report key is now refused by the policy, before the constraint.
- Test 137 "nobody is granted access" fails locally. It fails with or without this change, so it is unrelated; CI has the demo seed.
