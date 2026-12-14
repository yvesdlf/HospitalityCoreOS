import { expect, test } from "@playwright/test";

// INV-003: waste is logged under a reason from the database's list, with a
// photograph attached to the movement. The writes are caught on their way out
// and answered, so nothing reaches the demo ledger (it cannot be undone).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("waste is recorded with a listed reason and a photograph of it", async ({ page }) => {
  const movementId = "0b0b0b0b-0000-4000-8000-000000000144";
  let movement: any = null;
  let uploaded = "";
  let attachment: any = null;
  await page.route(/\/rest\/v1\/stock_movements/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    movement = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: [{ id: movementId }] });
  });
  await page.route(/\/storage\/v1\/object\/media\//, async (route) => {
    uploaded = route.request().url();
    await route.fulfill({ status: 200, json: { Key: "media/x" } });
  });
  await page.route(/\/rest\/v1\/attachments/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    attachment = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      json: { ...attachment, id: "a1", org_id: "o", uploaded_at: "2026-12-14T00:00:00Z", uploaded_by: null, uploaded_by_email: null, delete_after: null },
    });
  });

  await page.goto("/inventory");
  const waste = page.getByRole("button", { name: /^Record waste for / }).first();
  await expect(waste).toBeVisible({ timeout: 15_000 });
  await waste.click();

  const reason = page.getByLabel("Reason");
  // "Quality issue" is only in the database's list, never in the page's own.
  await expect(reason.locator("option", { hasText: "Quality issue" })).toHaveCount(1);
  await reason.selectOption("Quality issue");
  await page.getByLabel("Quantity", { exact: false }).fill("2");
  await page.setInputFiles("#waste-media", { name: "binned.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("binned.png")).toBeVisible();
  await page.getByRole("button", { name: "Record waste", exact: true }).click();

  await expect.poll(() => attachment).not.toBeNull();
  const row = Array.isArray(movement) ? movement[0] : movement;
  expect(row.kind).toBe("WASTE");
  expect(row.reason).toBe("Quality issue");
  expect(row.quantity).toBe(-2);
  expect(uploaded).toContain(`/STOCK_MOVEMENT/${movementId}/`);
  expect(attachment.parent_type).toBe("STOCK_MOVEMENT");
  expect(attachment.parent_id).toBe(movementId);
});
