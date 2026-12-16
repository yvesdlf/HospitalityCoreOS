// PUR-009. Spend is shown by category and by product from the order lines.
// The grouping and its decimal arithmetic are proved in procurement-analytics.test.
import { expect, test } from "@playwright/test";

test("spend can be read by category and by product", async ({ page }) => {
  await page.goto("/purchasing");
  await page.getByRole("tab", { name: "Analytics" }).click();
  const card = page.getByTestId("spend-breakdown");
  await expect(card.getByText("Spend by category, ex tax")).toBeVisible();
  await expect(card.getByTestId("spend-group").first()).toBeVisible();
  await card.getByRole("button", { name: "Product" }).click();
  await expect(card.getByText("Spend by product, ex tax")).toBeVisible();
  await expect(card.getByTestId("spend-group").first()).toContainText("%");
});
