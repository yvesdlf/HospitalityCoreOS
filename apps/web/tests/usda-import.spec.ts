// NUT-005. Nutrition from a USDA FoodData Central file: read, matched,
// ticked, written with the FDC id. The write is intercepted so the demo
// catalogue is left as it was. That the flag cannot drift from the figures
// is proved in test 182, and the matching in usda-import.test.
import { expect, test } from "@playwright/test";

const fdc = JSON.stringify({ SRLegacyFoods: [{
  fdcId: 424242, description: "Bought-in prep 001",
  foodNutrients: [{ nutrient: { number: "208" }, amount: 250 }, { nutrient: { number: "204" }, amount: 12.5 }],
}] });

test("a USDA file is matched to products, and only the ticked match is written, flagged with its FDC id", async ({ page }) => {
  const patches: { url: string; body: Record<string, unknown> }[] = [];
  await page.route(/\/rest\/v1\/products\?/, async (route) => {
    if (route.request().method() === "PATCH") {
      patches.push({ url: route.request().url(), body: route.request().postDataJSON() });
      const id = new URL(route.request().url()).searchParams.get("id")!.replace("eq.", "");
      return route.fulfill({ status: 200, json: [{ id }] });
    }
    return route.continue();
  });
  await page.goto("/products");
  await page.getByLabel("USDA FoodData Central file").setInputFiles({ name: "fdc.json", mimeType: "application/json", buffer: Buffer.from(fdc) });
  const line = page.getByTestId("usda-line").filter({ hasText: "Bought-in prep 001" }).first();
  await expect(line).toContainText("kcal 0 → 250");
  await expect(line.getByRole("checkbox")).toBeChecked();
  // Its neighbours share two words but not the number: shown, not ticked.
  await expect(page.getByTestId("usda-line").filter({ hasText: "Bought-in prep 002" }).getByRole("checkbox")).not.toBeChecked();
  await page.getByRole("button", { name: "Take nutrition for 1 product" }).click();
  await expect(page.getByText("Nutrition taken from USDA for 1 product")).toBeVisible();
  expect(patches).toHaveLength(1);
  expect(patches[0].body).toEqual({ nutrition_source: "USDA", nutrition_source_ref: "424242", kcal: 250, fat_g: 12.5 });
});
