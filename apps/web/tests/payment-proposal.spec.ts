// PUR-008. The Analytics tab proposes this week's payments and lists what
// is held. Which invoices are proposed is proved in procurement-analytics.test.
import { expect, test } from "@playwright/test";

test("the payment proposal is shown, and says it pays nothing", async ({ page }) => {
  await page.goto("/purchasing");
  await page.getByRole("tab", { name: "Analytics" }).click();
  const card = page.getByTestId("payment-proposal");
  await expect(card.getByText(/This week's payment proposal, to /)).toBeVisible();
  await expect(card.getByText("A proposal only: nothing here pays an invoice or marks one paid.")).toBeVisible();
});
