import { expect, test } from "@playwright/test";

// INV-006: a variance row opens onto the movements it was built from.
//
// Served from fixtures, not written to the demo venue: stock movements are a
// ledger (0206), so anything this test wrote could never be taken away, and
// every later run and visual baseline would carry it.
test("a variance figure opens onto the sales and counts behind it", async ({ page }) => {
  const product = "00000000-0000-4000-8000-00000000d001";
  await page.route(/\/rest\/v1\/food_cost_variance/, (route) => route.fulfill({
    json: [{
      product_id: product, product_name: "T-drill Butter", category: "Dairy",
      theoretical_used: 600, theoretical_value: 54000, count_adjustment: -150, counts_behind_it: 1,
      adjustment_value: -13500, last_counted_at: new Date().toISOString(),
      never_counted: false, sales_partly_unmapped: false,
    }],
  }));
  let asked = "";
  await page.route(/\/rest\/v1\/stock_ledger_running/, (route) => {
    asked = decodeURIComponent(route.request().url());
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    return route.fulfill({
      json: [
        { id: "m3", kind: "COUNT", quantity: -150, unit: "g", occurred_at: day(1), reason: null, balance_after: 1250, actor_email: "chef@demo.test" },
        { id: "m2", kind: "USAGE", quantity: -600, unit: "g", occurred_at: day(2), reason: "sales", balance_after: 1400, actor_email: null },
      ],
    });
  });

  await page.goto("/food-cost");
  const toggle = page.getByRole("button", { name: "T-drill Butter" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const evidence = page.getByRole("table", { name: "Movements behind this figure" });
  await expect(evidence.locator("tbody tr")).toHaveCount(2);
  await expect(evidence.locator("tbody tr").first()).toContainText("Count correction");
  await expect(evidence.locator("tbody tr").first()).toContainText("1250");
  await expect(evidence.locator("tbody tr").nth(1)).toContainText("Sold, by recipe");
  // The same two filters as the view, so the list cannot show a movement the
  // total did not count; a receipt is evidence for neither figure.
  expect(asked).toContain(`product_id=eq.${product}`);
  expect(asked).toContain("or=(and(kind.eq.USAGE,reason.eq.sales),kind.eq.COUNT)");
});
