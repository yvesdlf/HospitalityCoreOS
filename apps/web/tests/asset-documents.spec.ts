// ---------------------------------------------------------------------------
// AST-004: a certificate is uploaded to the asset and opens by a signed link
// ---------------------------------------------------------------------------
// The local stack runs no storage service, so the file upload and the
// signing call are answered here; the document row is written for real.
// Who may read and write the bucket, and the expiry chase, are proved in
// supabase/tests/129. A document is never deleted, so this leaves one row
// behind until the next reseed.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("a certificate uploaded to an asset is listed and opens by a short-lived signed link", async ({ page, context }) => {
  let storedAt = "";
  await context.route(/\/storage\/v1\/object\/asset-documents\//, async (route) => {
    storedAt = decodeURIComponent(new URL(route.request().url()).pathname.split("/object/asset-documents/")[1]);
    await route.fulfill({ json: { Key: `asset-documents/${storedAt}`, Id: "x" } });
  });
  let signedFor = { path: "", expiresIn: 0 };
  await context.route(/\/storage\/v1\/object\/sign\/asset-documents\//, async (route) => {
    if (route.request().method() === "POST") {
      signedFor = { path: decodeURIComponent(new URL(route.request().url()).pathname.split("/sign/asset-documents/")[1]),
                    expiresIn: route.request().postDataJSON().expiresIn };
      return route.fulfill({ json: { signedURL: `/object/sign/asset-documents/${signedFor.path}?token=t` } });
    }
    return route.fulfill({ contentType: "text/html", body: "<p>the document</p>" });
  });
  await page.goto("/maintenance");
  await page.getByRole("tab", { name: /Assets/ }).click({ timeout: 15_000 });
  await page.getByRole("row").nth(1).getByRole("link").click();
  await expect(page.getByTestId("asset-documents")).toBeVisible({ timeout: 15_000 });

  const title = `Gas safety certificate ${Date.now()}`;
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Expires (optional)").fill("2027-06-30");
  await page.getByLabel("File").setInputFiles({ name: "gas cert.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%test\n") });
  await page.getByRole("button", { name: "Upload" }).click();

  const row = page.getByTestId("asset-document").filter({ hasText: title });
  await expect(row).toContainText("expires 2027-06-30", { timeout: 15_000 });
  await expect(row).toContainText("gas cert.pdf");

  const popup = page.waitForEvent("popup");
  await row.getByRole("button", { name: title }).click();
  const opened = await popup;
  await opened.waitForURL(/token=/);
  expect(opened.url()).toMatch(/\/storage\/v1\/object\/sign\/asset-documents\/.+\?token=/);
  // Stored in the asset's own folder, under a safe name, and signed for five minutes.
  expect(storedAt).toMatch(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/\d+-gas-cert\.pdf$/);
  expect(signedFor).toEqual({ path: storedAt, expiresIn: 300 });
});
