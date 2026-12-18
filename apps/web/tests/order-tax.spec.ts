import { expect, test } from "@playwright/test";

// PUR-007: each line is taxed at its own rate, and a supplier's prices can be
// marked as including tax. Served from fixtures; the save is caught on its way
// out, so nothing is written. The database's own arithmetic is proved in 140.
const SUPPLIER = "03d2d6d7-7ec7-4b66-ac0c-8bf0bf8ecf20"; // Supplier 01 in the demo

test("raising an order sends a rate per line and whether prices included tax", async ({ page }) => {
  await page.route(/\/rest\/v1\/requisitions\?select=/, async (route) => {
    let rows: any[] = [];
    try {
      rows = await (await route.fetch()).json();
    } catch {
      return;
    }
    const line = (n: number, description: string, quantity: number, price: number) => ({
      id: `00000000-0000-4000-8000-00000000a${n}00`, product_id: null, description, quantity, unit: "unit",
      estimated_unit_price: price, line_total: price * quantity, suggested_supplier_id: SUPPLIER, line_number: n,
    });
    await route.fulfill({
      json: [{
        id: "00000000-0000-4000-8000-00000000a000", reference: "T-REQ-TAX", business_unit_id: null,
        needed_by: null, justification: null, status: "APPROVED", total_amount: 1242,
        requested_by: null, requested_by_email: "someone@else.test", submitted_at: null,
        created_at: new Date().toISOString(),
        requisition_lines: [line(1, "T flour", 10, 100), line(2, "T degreaser", 2, 121)],
      }, ...rows],
    });
  });
  let lines: any[] | null = null;
  await page.route(/\/rest\/v1\/purchase_orders(\?|$)/, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status: 201, json: { id: "00000000-0000-4000-8000-00000000b000" } })
      : route.continue());
  await page.route(/\/rest\/v1\/purchase_order_lines/, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    lines = route.request().postDataJSON();
    return route.fulfill({ status: 201, body: "" });
  });
  await page.route(/\/rest\/v1\/requisitions\?id=eq\./, (route) =>
    route.request().method() === "PATCH" ? route.fulfill({ status: 204, body: "" }) : route.continue());

  await page.goto("/purchasing");
  await page.getByRole("button", { name: "Raise orders for T-REQ-TAX" }).click();
  const order = page.getByTestId("draft-order");
  await expect(order).toBeVisible();
  const before = await order.getByTestId("draft-totals").innerText();
  await order.getByLabel("Tax on T flour").selectOption("0");
  await order.getByLabel(/prices include tax/).check();
  await expect(order.getByTestId("draft-totals")).not.toHaveText(before);

  await page.getByRole("button", { name: /^Raise 1 order/ }).click();
  await expect.poll(() => lines).not.toBeNull();
  expect(lines!.map((l) => [l.description, l.entered_price, l.tax_percent, l.entered_incl_tax])).toEqual([
    ["T flour", "100", 0, true],
    ["T degreaser", "121", 21, true],
  ]);
  // The total is the database's to work out, not the browser's.
  expect(lines!.every((l) => !("line_total" in l))).toBe(true);
});
