import { expect, test } from "@playwright/test";

// INV-004: today's par comes from the most specific rule. The rules are served
// from a fixture: one per weekday, venue-wide, on a stock-tracked product, so
// whichever day it is in the venue's time zone, a rule names it. The stock
// list must use it, and the tab must list them.
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

test("a par for today's weekday replaces the product's own on the stock list", async ({ page }) => {
  // A stock-tracked demo product, par 10 (see reorder-packs.spec.ts).
  const product = { id: "92bec33a-4fc5-5025-abc3-94fb59392e55", name: "Seafood item 042" };

  await page.route(/\/rest\/v1\/product_par_levels/, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          json: DAYS.map((_, i) => ({
            id: `r${i}`, product_id: product.id, location_id: null, weekday: i + 1, par_level: 987654, reorder_point: 1,
          })),
        })
      : route.continue());
  await page.goto("/inventory");

  await page.getByLabel("Search stock").fill(product.name);
  const row = page.locator("table tbody tr", { hasText: product.name }).first();
  await expect(row).toContainText(/987[.,\s]?654/, { timeout: 15_000 });

  await page.getByRole("tab", { name: "Par by place and day" }).click();
  const rule = page.getByTestId("par-rule");
  await expect(rule).toHaveCount(7);
  await expect(rule.first()).toContainText(product.name);
  await expect(rule.first()).toContainText("Monday");
  await expect(rule.first()).toContainText("Every place");
});
