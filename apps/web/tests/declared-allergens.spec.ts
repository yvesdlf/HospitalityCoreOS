// ---------------------------------------------------------------------------
// ALG-002: a chef adds an allergen the ingredients do not bring, and it stays
// (0178). The re-cost that used to drop it is proved in the database suite
// (113); this proves the screen stores it, shows it after a reload, and can
// take it off again.
// ---------------------------------------------------------------------------
import { test, expect, type Page } from "@playwright/test";

async function openDish(page: Page, name: string) {
  await page.goto("/recipes");
  await page.getByPlaceholder(/Search/).first().fill(name);
  await page.getByRole("cell", { name, exact: true }).click({ timeout: 15_000 });
  await expect(page.getByText("Add an allergen by hand")).toBeVisible({ timeout: 15_000 });
}

async function saveAndWait(page: Page) {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/recipes$/, { timeout: 15_000 });
}

test("a chef ticks fish on a dish, saves, and it is still there after a reload", async ({ page }) => {
  await openDish(page, "Desserts 06");
  await page.getByText("Add an allergen by hand").click();
  await page.getByRole("checkbox", { name: "Fish", exact: true }).check();
  await expect(page.getByTestId("declared-note")).toHaveText(/Added by the chef: Fish/);
  await saveAndWait(page);

  await page.reload();
  await openDish(page, "Desserts 06");
  await expect(page.getByTestId("declared-note")).toHaveText(/Added by the chef: Fish/);

  await page.getByText("Add an allergen by hand").click();
  await page.getByRole("checkbox", { name: "Fish", exact: true }).uncheck();
  await saveAndWait(page);
  await page.reload();
  await openDish(page, "Desserts 06");
  await expect(page.getByTestId("declared-note")).toHaveCount(0);
});
