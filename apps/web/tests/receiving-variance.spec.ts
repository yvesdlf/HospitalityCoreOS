import { expect, test } from "@playwright/test";

// PUR-003: receiving shows what is still owed, records condition, and attaches
// a photograph to the receipt. Every write is caught on its way out and
// answered, so no stock moves and no reference is used up.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("a short delivery says what is owed, and its photograph goes on the receipt", async ({ page }) => {
  const receiptId = "0b0b0b0b-0000-4000-8000-000000000149";
  let lines: any = null;
  let attachment: any = null;
  let uploaded = "";
  await page.route(/\/rest\/v1\/rpc\/next_document_reference/, (r) => r.fulfill({ json: "GRN-KIT-T149" }));
  await page.route(/\/rest\/v1\/goods_receipts(\?|$)/, (r) => r.request().method() === "POST"
    ? r.fulfill({ status: 201, json: { id: receiptId, reference: "GRN-KIT-T149" } }) : r.continue());
  await page.route(/\/rest\/v1\/goods_receipt_lines/, (r) => {
    if (r.request().method() !== "POST") return r.continue();
    lines = r.request().postDataJSON();
    return r.fulfill({ status: 201, json: lines.map((l: any) => ({ line_number: l.line_number, unit_price: "1" })) });
  });
  await page.route(/\/rest\/v1\/stock_movements/, (r) => r.request().method() === "POST" ? r.fulfill({ status: 201, body: "" }) : r.continue());
  await page.route(/\/rest\/v1\/stock_lots/, (r) => r.request().method() === "POST" ? r.fulfill({ status: 201, json: { id: "l1" } }) : r.continue());
  await page.route(/\/storage\/v1\/object\/media\//, (r) => { uploaded = r.request().url(); return r.fulfill({ json: { Key: "k" } }); });
  await page.route(/\/rest\/v1\/attachments/, (r) => {
    if (r.request().method() !== "POST") return r.continue();
    attachment = r.request().postDataJSON();
    return r.fulfill({ status: 201, json: { ...attachment, id: "a1", org_id: "o", uploaded_at: "2026-12-14T00:00:00Z" } });
  });

  await page.goto("/purchasing");
  await page.getByRole("tab", { name: /Receiving/ }).click();
  const receive = page.getByRole("button", { name: "Receive" }).first();
  await expect(receive).toBeVisible({ timeout: 15_000 });
  await receive.click();

  const received = page.locator("#rc-0");
  const outstanding = Number(await received.inputValue());
  expect(outstanding).toBeGreaterThan(0);
  await received.fill(String(outstanding));
  await page.locator("#rj-0").fill("1");
  await expect(page.getByTestId("receiving-variance").first()).toContainText("1 ");
  await expect(page.getByTestId("receiving-variance").first()).toContainText("short: still owed by the supplier");
  await page.locator("#rr-0").fill("Crushed box");
  await page.locator("#cn-0").fill("Wet boxes");
  await page.setInputFiles("#grn-media", { name: "crushed.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Book in" }).click();

  await expect.poll(() => attachment).not.toBeNull();
  expect(lines[0]).toMatchObject({ quantity_rejected: 1, rejection_reason: "Crushed box", condition_note: "Wet boxes" });
  expect(uploaded).toContain(`/GOODS_RECEIPT/${receiptId}/`);
  expect(attachment).toMatchObject({ parent_type: "GOODS_RECEIPT", parent_id: receiptId });
});
