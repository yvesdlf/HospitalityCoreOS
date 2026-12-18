// ---------------------------------------------------------------------------
// "Fields shown" (0183): a venue hides optional list columns, display only
// ---------------------------------------------------------------------------
// Route-intercepted, so nothing is written to the shared demo database: the
// venue's setting is patched into the read, and the save is caught on its
// way out. The database's own refusals are proved in 120.
// ---------------------------------------------------------------------------
import { test, expect, type Page } from "@playwright/test";

async function venueHides(page: Page, hidden: string[]) {
  await page.route(/\/rest\/v1\/organizations\?select=currency_code/, async (route) => {
    // A navigation can abandon this request while it is in flight, which
    // disposes the response under us. That request no longer matters; the
    // next page's read comes through here again.
    try {
      const response = await route.fetch();
      const body = await response.json();
      const patch = (r: Record<string, unknown>) => ({ ...r, hidden_list_fields: hidden });
      await route.fulfill({ response, json: Array.isArray(body) ? body.map(patch) : patch(body) });
    } catch {
      /* abandoned by a navigation */
    }
  });
}

test("hidden columns leave the dishes list, and allergens stay on the dish", async ({ page }) => {
  await venueHides(page, ["dishes.category", "dishes.allergens", "dishes.portions"]);
  await page.goto("/recipes");
  const headers = page.getByRole("columnheader");
  await expect(headers.first()).toBeVisible({ timeout: 15_000 });
  await expect(headers).toHaveText(["Name", "Status", "Selling Price", "Food Cost %", "Ingredients"]);
  await expect(page.getByLabel("Filter by category")).toHaveCount(0);

  // Display only: the dish itself still states its allergens (1169/2011).
  await page.getByRole("cell", { name: "Desserts 03", exact: true }).click();
  await expect(page.getByText("Add an allergen by hand")).toBeVisible({ timeout: 15_000 });
});

test("products and preparations lists drop the columns a venue hides", async ({ page }) => {
  await venueHides(page, ["products.supplier", "products.yield", "preparations.batch_yield"]);
  await page.goto("/products");
  await expect(page.getByRole("columnheader").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("columnheader")).toHaveText(["Name", "Category", "Pack", "Unit Cost", "Status"]);
  await page.goto("/sub-recipes");
  await expect(page.getByRole("columnheader").first()).toBeVisible({ timeout: 15_000 });
  // The first column is the select-for-bulk-change box (SRF-006), which has no text.
  await expect(page.getByRole("columnheader")).toHaveText(["", "Name", "Category", "Status", "Total Cost", "Cost/Unit"]);
});

test("an owner unticks a column in Settings and the venue's list is saved", async ({ page }) => {
  let sent: unknown = null;
  await page.route(/\/rest\/v1\/organizations\?id=eq\./, async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 200, json: [{ id: "x" }] });
  });
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Venue" }).click();
  const card = page.getByTestId("fields-shown");
  await card.getByRole("group", { name: "Dishes list" }).getByLabel(/Portions/).uncheck();
  await card.getByRole("button", { name: "Save fields shown" }).click();
  await expect(page.getByText("Lists updated")).toBeVisible();
  expect(sent).toEqual({ hidden_list_fields: ["dishes.portions"] });
});
