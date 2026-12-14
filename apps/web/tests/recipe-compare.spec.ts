import { expect, test } from "@playwright/test";

// RCP-006: duplicate a dish, and compare two side by side.
const D02 = "d863abd3-42f6-5a96-9ffe-78ba2cc7a9de";

test("two dishes compare per portion, with cost and nutrition deltas", async ({ page }) => {
  await page.goto(`/recipes/compare?a=${D02}`);
  await page.getByLabel("Second dish").selectOption({ label: "Desserts 03" });
  await expect(page).toHaveURL(/b=/);
  const totals = page.getByRole("table", { name: "Totals per portion" });
  await expect(totals).toBeVisible();
  await expect(totals.getByRole("columnheader")).toHaveText(["", "Desserts 02", "Desserts 03", "Change"]);
  await expect(totals.getByRole("rowheader", { name: "Energy (kcal)" })).toBeVisible();
  await expect(page.getByTestId("cost-delta")).toHaveText(/^[+-]?\d/);
  // Comparing a dish with itself changes nothing.
  await page.getByLabel("Second dish").selectOption(D02);
  await expect(page.getByTestId("cost-delta")).toHaveText("0.00");
  await expect(page.getByRole("table", { name: "Ingredients per portion" }).locator("tr[data-in='a'], tr[data-in='b']"))
    .toHaveCount(0);
});

test("duplicating sends a new draft named as a copy, with the same lines", async ({ page }) => {
  // The insert is caught and refused, so the demo menu is not added to.
  let sent: any = null;
  await page.route(/\/rest\/v1\/recipes(\?|$)/, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 400, json: { message: "caught by the test" } });
  });
  await page.goto(`/recipes/${D02}`);
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByText("Could not duplicate the dish")).toBeVisible();
  expect(sent).toMatchObject({ name: "Desserts 02 (copy)", status: "NEW" });
  expect(sent).not.toHaveProperty("id");
});
