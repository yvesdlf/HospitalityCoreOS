// The saver's one job beyond calling create: every placeholder id in the plan
// is replaced by the id the database gave, before anything that refers to it
// is written. A line left pointing at "wbk:…" would save a dish whose
// ingredients point at nothing.
import { describe, expect, it, vi } from "vitest";

let n = 0;
const saved: { kind: string; body: any }[] = [];
vi.mock("./persistence", () => ({
  createProduct: vi.fn(async (body: any) => { saved.push({ kind: "product", body }); return { ...body, id: `p${++n}` }; }),
  createSubRecipe: vi.fn(async (body: any) => { saved.push({ kind: "sub", body }); return { ...body, id: `s${++n}` }; }),
  createRecipe: vi.fn(async (body: any) => { saved.push({ kind: "recipe", body }); return { ...body, id: `r${++n}` }; }),
}));

// Each record is remembered against the import as soon as it exists (0182),
// so undo can remove exactly what was made, including after a failure.
const remembered: string[] = [];
vi.mock("@/lib/supabase", () => ({ isSupabaseConfigured: true }));
vi.mock("@/data/imports", () => ({
  startImport: vi.fn(async () => "batch-1"),
  recordImported: vi.fn(async (_b: string, kind: string, id: string) => { remembered.push(`${kind}:${id}`); }),
}));

import { saveWorkbookWrites } from "./workbook-import";

const line = (productId: string | null, subRecipeId: string | null) => ({ productId, subRecipeId }) as any;

describe("saving a workbook import", () => {
  it("swaps every placeholder for the real id before it is referred to", async () => {
    const writes = {
      products: [{ id: "wbk:p:1", name: "Butter" }],
      subRecipes: [
        { id: "wbk:s:1", name: "Sauce", ingredientLines: [line("wbk:p:1", null)] },
        { id: "wbk:s:2", name: "Oil", ingredientLines: [line(null, "wbk:s:1"), line("existing", null)] },
      ],
      recipes: [{ id: "wbk:r:1", name: "Plate", ingredientLines: [line(null, "wbk:s:2"), line("wbk:p:1", null)] }],
      kept: [], disagreements: [],
    } as any;
    const progress: number[] = [];
    const r = await saveWorkbookWrites(writes, (d) => progress.push(d));

    expect(r).toEqual({ batchId: "batch-1", products: 1, subRecipes: 2, recipes: 1 });
    expect(remembered).toEqual(["PRODUCT:p1", "SUB_RECIPE:s2", "SUB_RECIPE:s3", "RECIPE:r4"]);
    expect(progress).toEqual([1, 2, 3, 4]);
    expect(JSON.stringify(saved)).not.toContain("wbk:");
    expect(saved[2].body.ingredientLines.map((l: any) => l.subRecipeId ?? l.productId)).toEqual(["s2", "existing"]);
    expect(saved[3].body.ingredientLines.map((l: any) => l.subRecipeId ?? l.productId)).toEqual(["s3", "p1"]);
  });
});
