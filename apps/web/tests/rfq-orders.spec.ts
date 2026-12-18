// PUR-006. Once a quote is awarded, the comparison offers to raise draft
// orders from the awards. What the orders hold, and that it happens once,
// are proved in test 178; this checks the screen calls it and says so.
import { expect, test } from "@playwright/test";

test("awarded quotes can be raised as draft orders from the comparison", async ({ page }) => {
  await page.route(/\/rest\/v1\/rfqs\?/, (route) => route.fulfill({ json: [
    { id: "r1", reference: "RFQ-E2E", title: "E2E Christmas week", status: "SENT", needed_by: null, closes_at: null, notes: null },
  ] }));
  await page.route(/\/rest\/v1\/rfq_comparison/, (route) => route.fulfill({ json: [
    { rfq_line_id: "l1", line_number: 1, description: "Turbot", quantity: 12, unit: "kg", quote_id: "q1",
      supplier_id: "s1", supplier_name: "Fish-Co", unit_price: 38.5, line_total: 462, lead_time_days: 2, is_late: false, awarded: true },
  ] }));
  let called = false;
  await page.route(/\/rest\/v1\/rpc\/order_rfq_awards/, (route) => { called = true; return route.fulfill({ json: ["po1"] }); });

  await page.goto("/purchasing");
  await page.getByRole("tab", { name: /Sourcing/ }).click();
  await page.getByRole("button", { name: "Compare" }).first().click();
  await page.getByRole("button", { name: "Raise draft orders from awards" }).click();
  await expect(page.getByText("1 draft order raised")).toBeVisible();
  expect(called).toBe(true);
});
