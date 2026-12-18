// A stock movement typed wrong is corrected (0263). Movements are served from
// a fixture and the correction caught on its way out, so the demo ledger is
// untouched. Who may, and that the old figure is kept, are proved in test 184.
import { expect, test } from "@playwright/test";

test("a movement is corrected with a new figure and a reason", async ({ page }) => {
  await page.route(/\/rest\/v1\/stock_movements\?/, (route) => route.fulfill({ json: [{
    id: "m-1", product_id: "p-x", kind: "RECEIPT", quantity: 12, unit: "kg", unit_cost: "2.00",
    reason: "T-delivery", note: null, occurred_at: new Date().toISOString(), actor_email: "chef@x",
  }] }));
  let sent: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/rpc\/correct_stock_movement/, async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 204, body: "" });
  });
  const answers = ["1.2", "2.00", "Typed 12 for 1.2"];
  page.on("dialog", (d) => void d.accept(answers.shift()));
  await page.goto("/inventory");
  await page.getByRole("tab", { name: "History" }).click({ timeout: 15_000 });
  await page.getByRole("row").filter({ hasText: "T-delivery" }).getByRole("button", { name: "Correct" }).click();
  await expect(page.getByText("Movement corrected")).toBeVisible();
  expect(sent).toEqual({ p_movement: "m-1", p_quantity: 1.2, p_unit_cost: "2.00", p_reason: "Typed 12 for 1.2" });
});
