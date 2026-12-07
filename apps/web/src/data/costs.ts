// ---------------------------------------------------------------------------
// What things cost, kept apart from what they are (IAM-003, 0165/0166)
// ---------------------------------------------------------------------------
// The database moved every cost and price off the catalogue rows into tables
// that only somebody with the Costs section can read. The mappers still speak
// in one flat row per product or dish, so this module is the seam: it folds
// the embedded cost row back into the catalogue row on the way in, and peels
// the cost columns off on the way out.
//
// A reader without Costs gets the catalogue row and no cost row. The fold then
// leaves the cost columns undefined, the mappers read that as zero, and the
// screen is told separately — by the section grant — that the zero is not a
// figure. Writes go through `write_costs`, which drops figures from anybody
// who may not write them and marks the dish stale instead (0166 §6).
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

type CatalogueTable = "products" | "product_suppliers" | "recipes" | "sub_recipes";
type LineTable = "recipe_lines" | "sub_recipe_lines";

/** Which columns moved, by the table they moved from. Mirrors 0166 §2. */
export const COST_COLUMNS: Record<CatalogueTable | LineTable, readonly string[]> = {
  products: ["buying_price_per_pack", "buying_price_per_unit", "gross_price_per_unit", "nett_price_per_unit"],
  product_suppliers: ["pack_price", "price_per_unit", "price_updated_on"],
  recipes: [
    "total_cost", "total_cost_with_margin", "gross_contribution_margin", "food_cost_percent",
    "waste_amount", "inflation_amount", "total_cog", "gross_profit", "gross_profit_percent",
  ],
  sub_recipes: ["total_cost", "cost_per_unit"],
  recipe_lines: ["cost_per_unit", "line_cost"],
  sub_recipe_lines: ["cost_per_unit", "line_cost"],
};

/** The embedded resource name of each table's cost row. */
export const COST_EMBED: Record<CatalogueTable | LineTable, string> = {
  products: "product_costs",
  product_suppliers: "product_supplier_costs",
  recipes: "recipe_costs",
  sub_recipes: "sub_recipe_costs",
  recipe_lines: "recipe_line_costs",
  sub_recipe_lines: "sub_recipe_line_costs",
};

/**
 * Fold a one-to-one embedded cost row into its parent. PostgREST returns the
 * embed as an object, or null when there is none or RLS hid it; an array is
 * tolerated in case a relationship is ever read as one-to-many.
 */
export function foldCosts(row: any, table: CatalogueTable | LineTable): any {
  if (!row) return row;
  const embed = COST_EMBED[table];
  const raw = row[embed];
  const costs = Array.isArray(raw) ? raw[0] : raw;
  const { [embed]: _dropped, ...rest } = row;
  if (!costs) return rest;
  const out: any = { ...rest };
  for (const c of COST_COLUMNS[table]) {
    if (c in costs) out[c] = costs[c];
  }
  if ("needs_recost" in costs) out.needs_recost = costs.needs_recost;
  return out;
}

/** Split a mapped row into the catalogue part and the cost part. */
export function splitCosts(
  table: CatalogueTable | LineTable,
  row: Record<string, unknown>,
): { base: Record<string, unknown>; costs: Record<string, unknown> } {
  const base: Record<string, unknown> = {};
  const costs: Record<string, unknown> = {};
  const moved = new Set(COST_COLUMNS[table]);
  for (const [k, v] of Object.entries(row)) {
    if (moved.has(k)) costs[k] = v;
    else base[k] = v;
  }
  return { base, costs };
}

/**
 * Write the figures on one catalogue row. Returns whether they were written;
 * false means the caller may not write costs and the row is now marked stale.
 */
export async function writeCosts(
  table: CatalogueTable,
  id: string,
  costs: Record<string, unknown>,
): Promise<boolean> {
  if (Object.keys(costs).length === 0) return true;
  const { data, error } = await requireSupabase().rpc("write_costs", {
    p_table: table,
    p_id: id,
    p_row: costs,
  });
  if (error) fail("writeCosts", error);
  return data === true;
}

/** Replace the figures on a dish's or preparation's lines, as a set. */
export async function writeLineCosts(
  table: "recipes" | "sub_recipes",
  id: string,
  lines: { line_number: number; cost_per_unit: unknown; line_cost: unknown }[],
): Promise<boolean> {
  const { data, error } = await requireSupabase().rpc("write_line_costs", {
    p_table: table,
    p_id: id,
    p_lines: lines,
  });
  if (error) fail("writeLineCosts", error);
  return data === true;
}
