// ---------------------------------------------------------------------------
// NUT-003: a nutrition label in the EU or UAE format
// ---------------------------------------------------------------------------
import { test, expect, type Page } from "@playwright/test";

// As nutrition-panel.spec: known figures on the way in, nothing written.
// Every product 10 g fat, 20 g carbs, 8 g protein, 400 mg sodium per 100 g.
async function withKnownNutrition(page: Page) {
  await page.route(/\/rest\/v1\/products\?/, async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    const patched = (Array.isArray(rows) ? rows : [rows]).map((r: Record<string, unknown>) => ({
      ...r, kcal: 200, fat_g: 10, carbs_g: 20, protein_g: 8, sodium_mg: 400,
      vit_a_mg: 0, vit_c_mg: 0, calcium_mg: 0, iron_mg: 0,
    }));
    await route.fulfill({ response, json: Array.isArray(rows) ? patched : patched[0] });
  });
}

test("a label is rounded by the format's rules, and is not printed while anything required is missing", async ({ page }) => {
  await withKnownNutrition(page);
  await page.goto("/recipes");
  // Desserts 02: one portion of 340 g of ingredients, so 34 g fat, 68 g
  // carbohydrate, 27.2 g protein and 3.4 g salt a portion.
  await page.getByRole("cell", { name: "Desserts 02", exact: true }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Make a label" }).click();
  const label = page.getByTestId("nutrition-label");
  const notReady = page.getByTestId("label-not-ready");

  // Nothing yet: not weighed as served, saturates and sugars not recorded.
  await expect(notReady).toContainText("saturates and sugars are not recorded");
  await expect(notReady).toContainText("not been weighed as served");
  await expect(label.getByRole("row", { name: /of which saturates/ })).toContainText("not recorded");
  await expect(page.getByRole("button", { name: "Print label" })).toHaveCount(0);

  // Cooked, a portion weighs 300 g.
  await page.getByLabel("A portion as served, in grams").fill("300");
  await page.getByLabel(/Saturates per portion/).fill("12");
  await page.getByLabel(/Sugars per portion/).fill("0.9");
  await expect(notReady).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Print label" })).toBeVisible();

  const row = (name: RegExp) => label.getByRole("row").filter({ has: page.getByRole("rowheader", { name }) });
  // Annex XIV: 34·37 + 68·17 + 27.2·17 = 2,876.4 kJ; 34·9 + 68·4 + 27.2·4 = 686.8 kcal; per 100 g ÷ 3.
  await expect(row(/^Energy/)).toContainText("959 kJ / 229 kcal");
  await expect(row(/^Energy/)).toContainText("2876 kJ / 687 kcal");
  await expect(row(/^Fat/)).toContainText("11 g");             // 11.33: ≥ 10, whole grams
  await expect(row(/^Protein/)).toContainText("9.1 g");        // 9.07: < 10, to 0.1
  await expect(row(/^Salt/)).toContainText("1.1 g");           // 1.13: ≥ 1, to 0.1
  // 0.3 g per 100 g is ≤ 0.5, so "<0.5 g" (a calculation detects nothing);
  // the portion's 0.9 g is > 0.5 and keeps its decimal.
  await expect(row(/of which sugars/)).toContainText("<0.5 g");
  await expect(row(/of which sugars/)).toContainText("0.9 g");
  await expect(page.getByText("*Reference intake of an average adult (8 400 kJ/2 000 kcal)")).toBeVisible();

  // NUT-004, from the same figures per 100 g as served: fat 11.3 g is over
  // 3 g; sugars 0.3 g is under 0.5 g; protein is 27.2 × 4 of 686.8 kcal, 15.8 %:
  // a source (12 %) and not high (20 %). Saturates are 4 g per 100 g, over
  // the 1.5 g limit on their own, so trans fat is not needed to say no; with
  // no fibre recorded, fibre claims cannot be decided.
  const claims = page.getByTestId("nutrition-claims");
  await claims.locator("summary").click();
  const claim = (key: string) => claims.locator(`[data-claim="${key}"]`);
  await expect(claim("LOW_FAT")).toContainText("May not claim");
  await expect(claim("SUGARS_FREE")).toContainText("May claim");
  await expect(claim("SOURCE_OF_PROTEIN")).toContainText("May claim");
  await expect(claim("HIGH_PROTEIN")).toContainText("May not claim");
  await expect(claim("HIGH_PROTEIN")).toContainText("15.8 %");
  await expect(claim("LOW_SATURATED_FAT")).toContainText("May not claim");
  await expect(claim("LOW_SATURATED_FAT")).toContainText("4 g saturates per 100 g alone");
  await expect(claim("HIGH_FIBRE")).toContainText("Cannot tell");

  // The UAE format: names in Arabic too, % DV.
  await page.getByLabel("Format").selectOption("UAE_GSO_2233");
  await expect(label).toContainText("الحقائق التغذوية");
  await expect(row(/^Fat/)).toContainText("الدهون");
  await expect(label.getByRole("columnheader", { name: "% DV*" })).toBeVisible();
});
