/**
 * Reconcile the cost engine against a costing workbook's own figures.
 *
 * This runs the SHIPPED engine — imported, not reimplemented — over the
 * dishes in a golden master and diffs the result against the workbook's
 * computed figures.
 *
 * The committed golden master is generic: invented products and prices in
 * the venue's layout (scripts/make-generic-cogs-workbook.ts). It used to be
 * extracted from the venue's real workbook, with its dishes and prices, in a
 * public repository. The check against the real workbook — the only one that
 * is not this code agreeing with itself — is now `pnpm --filter web
 * check-workbook <file>`, run where the file is, printing counts only. Point
 * COGS_JSON at a private extract to run this script on real data.
 *
 * Run: pnpm --filter web reconcile
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  calculateLineCost,
  calculateRecipeTotalCost,
  calculateTotalCog,
  calculateFoodCostPercent,
  toDecimal,
} from "@/engine/cost-engine";

/**
 * The golden master is committed, not read from a scratchpad.
 *
 * This previously pointed at a temp directory, which meant the reconciliation
 * silently became unreproducible the moment that directory was cleaned — and CI
 * could never run it at all.
 *
 * Resolved against the package root, not the module's own directory: esbuild
 * bundles this into node_modules/.cache/, so import.meta.dirname is not where
 * the source lives. npm scripts always run with cwd at the package root.
 */
const DATA = resolve(
  process.cwd(),
  process.env.COGS_JSON ?? "tests/fixtures/generic-cogs-golden.json",
);

interface Line {
  ingredient: string;
  qty: number | null;
  unit: string;
  costPerUnit: number | null;
  lineTotal: number | null;
}
interface Dish {
  name: string;
  section: string;
  menuPrice: number | null;
  statedCostPercent: number | null;
  statedIngredientCost: number | null;
  statedWasteAllowance: number | null;
  statedTotalCost: number | null;
  lines: Line[];
}

const data = JSON.parse(readFileSync(DATA, "utf8")) as {
  params: { wastePercent: number };
  dishes: Dish[];
};

/** Money agrees if it is within one rupiah — below that is display rounding. */
const MONEY_TOL = 1;
/** Percentages are compared in percentage points. */
const PCT_TOL = 0.05;

interface Finding {
  dish: string;
  field: string;
  mine: number;
  theirs: number;
  delta: number;
}

const findings: Finding[] = [];
const skipped: string[] = [];
let checkedDishes = 0;
let checkedLines = 0;
let lineMismatches = 0;

for (const dish of data.dishes) {
  const usable = dish.lines.filter(
    (l) => l.qty !== null && l.costPerUnit !== null,
  );
  if (usable.length === 0 || dish.statedIngredientCost === null) {
    skipped.push(dish.name);
    continue;
  }
  checkedDishes++;

  // --- line level -----------------------------------------------------------
  // The sheet applies no trim at line level: waste is the 4% taken on the dish
  // total. So refPercent is 0 and lineCost is simply qty * cost.
  const results = usable.map((l) => {
    const { lineCost } = calculateLineCost(l.qty!, 0, l.costPerUnit!);
    checkedLines++;
    if (
      l.lineTotal !== null &&
      lineCost.minus(l.lineTotal).abs().greaterThan(MONEY_TOL)
    ) {
      lineMismatches++;
      findings.push({
        dish: `${dish.name} / ${l.ingredient}`,
        field: "line total",
        mine: lineCost.toNumber(),
        theirs: l.lineTotal,
        delta: lineCost.minus(l.lineTotal).toNumber(),
      });
    }
    return { lineCost };
  });

  // --- ingredient cost ------------------------------------------------------
  const total = calculateRecipeTotalCost(results);
  if (total.minus(dish.statedIngredientCost).abs().greaterThan(MONEY_TOL)) {
    findings.push({
      dish: dish.name,
      field: "ingredient cost",
      mine: total.toNumber(),
      theirs: dish.statedIngredientCost,
      delta: total.minus(dish.statedIngredientCost).toNumber(),
    });
  }

  // --- cost including the 4% buffer ----------------------------------------
  const cog = calculateTotalCog(total, data.params.wastePercent, 0);
  if (
    dish.statedTotalCost !== null &&
    cog.minus(dish.statedTotalCost).abs().greaterThan(MONEY_TOL)
  ) {
    findings.push({
      dish: dish.name,
      field: "total cost incl. waste",
      mine: cog.toNumber(),
      theirs: dish.statedTotalCost,
      delta: cog.minus(dish.statedTotalCost).toNumber(),
    });
  }

  // --- food cost % ----------------------------------------------------------
  if (dish.menuPrice && dish.statedCostPercent !== null) {
    const pct = calculateFoodCostPercent(cog, dish.menuPrice);
    const theirs = toDecimal(dish.statedCostPercent).times(100); // stored 0-1
    if (pct.minus(theirs).abs().greaterThan(PCT_TOL)) {
      findings.push({
        dish: dish.name,
        field: "food cost %",
        mine: pct.toNumber(),
        theirs: theirs.toNumber(),
        delta: pct.minus(theirs).toNumber(),
      });
    }
  }
}

// ── Report ──────────────────────────────────────────────────────────────────

const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 2 });

console.log("cost engine vs. costing workbook\n");
console.log(`dishes reconciled     : ${checkedDishes}`);
console.log(`ingredient lines      : ${checkedLines}`);
console.log(`line mismatches       : ${lineMismatches}`);
console.log(`dishes skipped        : ${skipped.length}` +
  (skipped.length ? ` (no lines or no stated cost)` : ""));
console.log(`total divergences     : ${findings.length}\n`);

const byField = new Map<string, Finding[]>();
for (const f of findings) {
  if (!byField.has(f.field)) byField.set(f.field, []);
  byField.get(f.field)!.push(f);
}

if (findings.length === 0) {
  console.log("No divergences. The engine reproduces the workbook exactly.");
} else {
  for (const [field, list] of byField) {
    list.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    console.log(`── ${field} — ${list.length} divergence(s), worst first`);
    for (const f of list.slice(0, 8)) {
      console.log(
        `   ${f.dish.slice(0, 46).padEnd(46)} ` +
          `mine ${fmt(f.mine).padStart(12)}  theirs ${fmt(f.theirs).padStart(12)}` +
          `  Δ ${fmt(f.delta)}`,
      );
    }
    if (list.length > 8) console.log(`   … and ${list.length - 8} more`);
    console.log();
  }
}

if (skipped.length) {
  console.log(`skipped: ${skipped.slice(0, 6).join(", ")}` +
    (skipped.length > 6 ? ` … +${skipped.length - 6}` : ""));
}

/**
 * Dishes whose workbook figures are themselves wrong, so the engine correctly
 * disagrees with them. They are listed rather than tolerated silently, and
 * excluded from the pass/fail decision — otherwise the gate would be red
 * forever and everyone would learn to ignore it. The generic workbook carries
 * one on purpose: a line formula that multiplies another row's quantity, a
 * fault the real workbook has. A private extract names its own in
 * COGS_KNOWN_DEFECTS, comma-separated.
 */
const KNOWN_SOURCE_DEFECTS = new Set(
  (process.env.COGS_KNOWN_DEFECTS ?? "Generic Lemon Tart").split(",").map((s) => s.trim()),
);

const unexpected = findings.filter(
  (f) => !KNOWN_SOURCE_DEFECTS.has(f.dish.split(" / ")[0]),
);

console.log(
  `\nexpected divergences (source faults)     : ` +
    `${findings.length - unexpected.length}`,
);
console.log(`UNEXPECTED divergences              : ${unexpected.length}`);

if (unexpected.length > 0) {
  console.log("\nThese are engine or extraction defects, not source defects:");
  for (const f of unexpected) {
    console.log(`   ${f.dish} — ${f.field}: mine ${fmt(f.mine)} vs ${fmt(f.theirs)}`);
  }
}

process.exit(unexpected.length === 0 ? 0 : 1);
