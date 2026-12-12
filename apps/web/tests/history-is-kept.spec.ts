// ---------------------------------------------------------------------------
// A product or dish with a history is archived, not deleted (0176, 0177)
// ---------------------------------------------------------------------------
// "Dairy item 021" is in no recipe, so the screen's own where-used check
// offers to delete it, but the seed gives it stock movements. Before 0176
// the delete went through and took those movements with it.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("deleting a product with stock movements is refused, says to archive, and the product stays", async ({ page }) => {
  await page.goto("/products");
  await page.getByPlaceholder(/Search/).first().fill("Dairy item 021");
  await page.getByRole("cell", { name: "Dairy item 021", exact: true }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();

  await expect(page.getByText("Could not delete")).toBeVisible();
  await expect(page.getByText(/Archive it instead/)).toBeVisible();

  await page.goto("/products");
  await page.getByPlaceholder(/Search/).first().fill("Dairy item 021");
  await expect(page.getByRole("cell", { name: "Dairy item 021", exact: true })).toBeVisible({ timeout: 15_000 });
});

// "Mains 09" is on no menu, so the screen offers to delete it, but the seed
// has sold it. Before 0177 the delete went through and took its sales with it.
test("deleting a dish that was sold is refused, says to archive, and the dish stays", async ({ page }) => {
  await page.goto("/recipes");
  await page.getByPlaceholder(/Search/).first().fill("Mains 09");
  await page.getByRole("cell", { name: "Mains 09", exact: true }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete permanently" }).click();

  await expect(page.getByText("Could not delete")).toBeVisible();
  await expect(page.getByText(/Archive it instead/)).toBeVisible();

  await page.goto("/recipes");
  await page.getByPlaceholder(/Search/).first().fill("Mains 09");
  await expect(page.getByRole("cell", { name: "Mains 09", exact: true })).toBeVisible({ timeout: 15_000 });
});
