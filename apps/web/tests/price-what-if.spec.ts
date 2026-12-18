import { expect, test } from "@playwright/test";

// MNU-003. On the demo's sample period, a percentage rise is tried on the
// whole menu: every dish gets a new price and the summary states its volume
// assumption. The sums are proved in price-what-if.test.

test("a price rise is tried on last period's sales, with its assumption stated", async ({ page }) => {
  await page.goto("/menu-engineering");
  const dishes = page.getByTestId("engineered-dish");
  await expect(dishes.first()).toBeVisible();
  const count = await dishes.count();

  await expect(page.getByRole("heading", { name: "Price what-if" })).toBeVisible();
  await page.getByLabel("Percent").fill("10");
  const summary = page.getByTestId("what-if-summary");
  await expect(summary).toContainText("Every dish is assumed to sell as many as it did.");
  await expect(summary).toContainText("(+");
  await expect(page.getByTestId("what-if-line")).toHaveCount(count);

  await page.getByLabel("Volume change % on changed dishes").fill("-15");
  await expect(summary).toContainText("assumed to sell 15 % fewer");
});
