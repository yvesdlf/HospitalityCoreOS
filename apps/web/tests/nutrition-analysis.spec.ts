// NUT-006. The nutrition panel splits energy by macro and by ingredient.
// The arithmetic is proved in nutrition-breakdown.test.
import { test, expect } from "@playwright/test";

test("the panel says where the energy comes from", async ({ page }) => {
  // Every product 10 g fat, 20 g carbs, 8 g protein per 100 g, as nutrition-label.spec.
  await page.route(/\/rest\/v1\/products\?/, async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    const patched = (Array.isArray(rows) ? rows : [rows]).map((r: Record<string, unknown>) => ({
      ...r, kcal: 200, fat_g: 10, carbs_g: 20, protein_g: 8, sodium_mg: 400,
      vit_a_mg: 0, vit_c_mg: 0, calcium_mg: 0, iron_mg: 0,
    }));
    await route.fulfill({ response, json: Array.isArray(rows) ? patched : patched[0] });
  });
  await page.goto("/recipes");
  await page.getByRole("cell", { name: "Desserts 02", exact: true }).click({ timeout: 15_000 });
  // 90 kcal from fat, 80 from carbohydrate, 32 from protein, of 202.
  await expect(page.getByTestId("energy-split")).toContainText("Energy from fat 45%, carbohydrate 40%, protein 16%");
  const by = page.getByTestId("nutrition-by-ingredient");
  await by.getByText("Energy by ingredient").click();
  await expect(by.getByRole("listitem").first()).toContainText("kcal ·");
});
