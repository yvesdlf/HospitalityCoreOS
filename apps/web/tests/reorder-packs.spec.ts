import { expect, test } from "@playwright/test";

// PUR-005: a shortfall becomes an order in what the supplier sells.
//
// Seafood item 042 in the demo is short: 3.47 on hand against a par of 10.
// Its supplier terms are served from a fixture (2 kg packs, minimum 4), so
// nothing is written: the plain shortfall would be 6.53, whole packs make it
// 8, and the minimum of four packs is also 8.
const PRODUCT = "92bec33a-4fc5-5025-abc3-94fb59392e55";

test("adding what needs ordering rounds to whole packs and the supplier's minimum", async ({ page }) => {
  await page.route(/\/rest\/v1\/product_suppliers\?/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    let rows: any[] = [];
    try {
      rows = await (await route.fetch()).json();
    } catch {
      return;
    }
    await route.fulfill({
      json: [
        ...rows.filter((r) => r.product_id !== PRODUCT),
        {
          product_id: PRODUCT, supplier_id: "00000000-0000-4000-8000-0000000005f1", is_preferred: true,
          pack_qty: 2, pack_unit: "kg", minimum_order_qty: 4,
        },
      ],
    });
  });

  // The shortfall is par minus what is on hand, so wait for the stock levels:
  // before they arrive everything with a par reads as out.
  const levels = page.waitForResponse(/\/rest\/v1\/product_stock/);
  await page.goto("/purchasing");
  await levels;
  await page.getByRole("button", { name: "New requisition" }).click();
  await page.getByRole("button", { name: /that need ordering/ }).click();

  const selects = page.getByRole("combobox", { name: /Ingredient on line/ });
  await expect(selects.first()).toBeVisible();
  const n = await selects.count();
  let line = -1;
  for (let i = 0; i < n; i++) {
    if ((await selects.nth(i).inputValue()) === PRODUCT) line = i + 1;
  }
  expect(line).toBeGreaterThan(0);
  await expect(page.getByLabel(`Quantity on line ${line}`, { exact: true })).toHaveValue("8");
  await expect(page.getByTestId("line-note").filter({ hasText: `Line ${line}:` }))
    .toContainText("whole packs of 2 kg");
});
