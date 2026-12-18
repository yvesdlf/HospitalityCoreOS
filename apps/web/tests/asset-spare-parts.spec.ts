import { expect, test } from "@playwright/test";

// AST-009. A part is linked to an asset with a minimum, its stock shows, and
// ordering the shortfall makes a draft requisition for exactly that. The
// requisition writes are intercepted so the demo's purchasing is untouched;
// the gates on stock are proved in test 167.

test("a short spare part is ordered as a draft requisition", async ({ page }) => {
  let lines: any[] | null = null;
  await page.route(/\/rest\/v1\/rpc\/next_reference_stem/, (r) => r.fulfill({ json: "MNT-261215-901" }));
  await page.route(/\/rest\/v1\/requisitions(\?|$)/, (r) => {
    if (r.request().method() === "POST") return r.fulfill({ status: 201, json: { id: "req-1" } });
    return r.fulfill({ json: { id: "req-1", reference: "REQ-MNT-261215-901", status: "DRAFT", requisition_lines: [] } });
  });
  await page.route(/\/rest\/v1\/requisition_lines/, (r) => {
    lines = JSON.parse(r.request().postData() ?? "[]");
    return r.fulfill({ status: 201, body: "" });
  });

  await page.goto("/maintenance");
  await page.getByRole("tab", { name: /^Assets/ }).click();
  await page.getByRole("link", { name: "Walk-in chiller", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Spare parts" })).toBeVisible();

  await page.getByLabel("Part", { exact: true }).selectOption({ label: "Bought-in prep 001" });
  await page.getByLabel("Keep on the shelf").fill("12");
  await page.getByRole("button", { name: "Link part" }).click();
  const row = page.locator('li[data-part="Bought-in prep 001"]');
  await expect(row).toContainText("on hand, keep 12");
  await expect(row).toContainText(/order \d/);
  const toOrder = Number((await row.textContent())!.match(/order ([\d.]+)/)![1]);

  await page.getByRole("button", { name: "Order 1 short part" }).click();
  await expect(page.getByText("Draft REQ-MNT-261215-901 created")).toBeVisible();
  expect(lines).toHaveLength(1);
  expect(Number(lines![0].quantity)).toBe(toOrder);

  // Leave the demo as it was.
  await row.getByRole("button", { name: "Unlink Bought-in prep 001" }).click();
  await expect(row).toHaveCount(0);
});
