// ---------------------------------------------------------------------------
// NUT-002: per 100 g, per portion, and the reference intake
// ---------------------------------------------------------------------------
import { test, expect, type Page } from "@playwright/test";

/*
 * The demo seed carries no nutrition, so the products response is given
 * known figures on the way in: every product 200 kcal, 10 g fat, 20 g carbs,
 * 8 g protein and 400 mg sodium per 100 g. Nothing is written to the
 * database.
 */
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

test("a dish shows per 100 g and per portion, with % RI and the regulation's wording", async ({ page }) => {
  await withKnownNutrition(page);
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 03", exact: true }).click({ timeout: 15_000 });
  const table = page.getByTestId("nutrition-table");
  await expect(table).toBeVisible({ timeout: 15_000 });
  await expect(table.getByRole("columnheader")).toHaveText(["Nutrient", "Per 100 g", "Per portion", "% RI per portion"]);
  // Salt, not sodium: 1169/2011 declares salt.
  await expect(table.getByRole("rowheader", { name: "Salt" })).toBeVisible();
  await expect(table.getByRole("rowheader", { name: "Sodium" })).toHaveCount(0);
  await expect(page.getByText("Reference intake of an average adult (8 400 kJ/2 000 kcal)")).toBeVisible();

  // The figures agree with each other: energy per 100 g x portion weight / 100
  // is the per-portion energy, and % RI is that over 2 000.
  const energy = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Energy" }) });
  const cells = await energy.getByRole("cell").allInnerTexts();
  const num = (s: string) => Number(s.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
  const perPortion = num(cells[1]);
  const pct = num(cells[2]);
  expect(perPortion).toBeGreaterThan(0);
  expect(pct).toBe(Math.round((perPortion / 2000) * 100));
});

test("a preparation shows per 100 g, with % RI per 100 g", async ({ page }) => {
  await withKnownNutrition(page);
  await page.goto("/sub-recipes");
  // The second cell: the first is the select box for bulk changes (SRF-006).
  await page.getByRole("row").nth(1).getByRole("cell").nth(1).click({ timeout: 15_000 });
  const table = page.getByTestId("nutrition-table");
  await expect(table).toBeVisible({ timeout: 15_000 });
  await expect(table.getByRole("columnheader")).toHaveText(["Nutrient", "Per 100 g", "% RI per 100 g"]);
});

test("per 100 g of a dish weighed in kilograms is its ingredients' own figure", async ({ page }) => {
  // Desserts 02: one portion of 0.34 kg of ingredients, every one of which is
  // 200 kcal and 400 mg sodium per 100 g here. So 680 kcal a portion, 200 kcal
  // per 100 g, 34 % of 2 000, and salt 1 g per 100 g (400 mg x 2.5).
  await withKnownNutrition(page);
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 02", exact: true }).click({ timeout: 15_000 });
  const table = page.getByTestId("nutrition-table");
  await expect(table).toBeVisible({ timeout: 15_000 });
  const row = (name: string) =>
    table.getByRole("row").filter({ has: page.getByRole("rowheader", { name, exact: true }) }).getByRole("cell");
  await expect(row("Energy")).toHaveText(["200 kcal", "680 kcal", "34%"]);
  await expect(row("Salt")).toHaveText(["1,00 g", "3,40 g", "57%"]);
  await expect(page.getByText("(340 g a portion)")).toBeVisible();
});

test("a dish with an ingredient by count says why per 100 g is missing, rather than guessing", async ({ page }) => {
  await withKnownNutrition(page);
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 03", exact: true }).click({ timeout: 15_000 });
  const energy = page.getByTestId("nutrition-table").getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: "Energy" }) }).getByRole("cell");
  await expect(energy.first()).toHaveText("—");
  await expect(page.getByText("Per 100 g needs every ingredient's weight")).toBeVisible();
});

// NUT-002, per venue (0179). Neither test changes the shared database: the
// first answers the venue's settings read with the US set, the second stops
// the save at the network and reads what it would have written. 117 proves
// the database side (who may change it, and that only known sets are taken).
test("a venue on the US reference values reads sodium and % Daily Value", async ({ page }) => {
  await withKnownNutrition(page);
  await page.route(/\/rest\/v1\/organizations\?select=currency_code/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const patch = (r: Record<string, unknown>) => ({ ...r, nutrition_reference_code: "US_FDA" });
    await route.fulfill({ response, json: Array.isArray(body) ? body.map(patch) : patch(body) });
  });
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 02", exact: true }).click({ timeout: 15_000 });
  const table = page.getByTestId("nutrition-table");
  await expect(table).toBeVisible({ timeout: 15_000 });
  await expect(table.getByRole("rowheader", { name: "Sodium" })).toBeVisible();
  await expect(table.getByRole("rowheader", { name: "Salt" })).toHaveCount(0);
  await expect(page.getByText(/The % Daily Value tells you/)).toBeVisible();
});

test("an owner chooses the venue's reference values in Settings", async ({ page }) => {
  let sent: unknown = null;
  await page.route(/\/rest\/v1\/organizations\?id=eq\./, async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 200, json: [{ id: "x" }] });
  });
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Venue" }).click();
  const select = page.getByLabel("Reference values");
  await expect(select).toHaveValue("EU_FIC");
  await select.selectOption("US_FDA");
  await page.getByRole("button", { name: "Save reference values" }).click();
  await expect(page.getByText(/Nutrition now read against US Daily Values/)).toBeVisible();
  expect(sent).toEqual({ nutrition_reference_code: "US_FDA" });
});
