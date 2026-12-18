// DOC-001/002. A document is filed on a supplier: the file goes up first, then
// the row, and the list shows it with its expiry state. Both requests are
// caught so the demo data is untouched; who may see and file one is proved in
// test 183.
import { expect, test } from "@playwright/test";

test("a certificate is filed on a supplier, file first, and listed with its expiry", async ({ page }) => {
  const order: string[] = [];
  let row: Record<string, unknown> | null = null;
  await page.route(/\/storage\/v1\/object\/documents\//, async (route) => {
    order.push("file");
    await route.fulfill({ status: 200, json: { Key: "documents/x" } });
  });
  await page.route(/\/rest\/v1\/documents/, async (route) => {
    if (route.request().method() === "POST") {
      order.push("row");
      row = route.request().postDataJSON();
      return route.fulfill({ status: 201, body: "" });
    }
    return route.fulfill({ json: row ? [{ id: "d1", ...row, uploaded_by_email: "demo@x", uploaded_at: new Date().toISOString() }] : [] });
  });

  await page.goto("/suppliers");
  await page.getByRole("tab", { name: "Profiles" }).click();
  const first = page.getByTestId("supplier-record").first().getByRole("link");
  await expect(first).toBeVisible({ timeout: 15_000 });
  await first.click();
  const panel = page.getByTestId("record-documents");
  await expect(panel).toContainText("Nothing filed yet.");
  await panel.getByLabel("Document file").setInputFiles({ name: "brc.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  await panel.getByLabel("Document title").fill("BRC certificate");
  const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await panel.getByLabel("Document expires on").fill(soon);
  await panel.getByRole("button", { name: "File it" }).click();
  await expect(page.getByText("Document filed")).toBeVisible();
  expect(order).toEqual(["file", "row"]);
  expect(row).toMatchObject({ parent_type: "SUPPLIER", kind: "CERTIFICATE", title: "BRC certificate", file_name: "brc.pdf", expires_on: soon });
  await expect(panel.getByRole("listitem")).toContainText("Expires within 30 days");
});
