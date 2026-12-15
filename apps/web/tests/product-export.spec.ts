import { expect, test } from "@playwright/test";

// PRD-007. The printable list (saved as PDF from the print dialog) is the
// filtered list, says how it was filtered, and the CSV is the same rows.

test("the printed list is the filtered list, and says how it was filtered", async ({ page, context }) => {
  await page.goto("/products");
  await page.getByRole("combobox").first().waitFor();
  await page.getByPlaceholder(/Search/).first().fill("Dairy item 00");
  await expect(page.getByTestId("product-filters")).toContainText("Matching “Dairy item 00”");
  await expect(page.getByText(/^\d+ products?$/)).not.toHaveText(/^0 /);
  const count = Number((await page.getByText(/^\d+ products?$/).textContent())!.match(/\d+/)![0]);
  expect(count).toBeGreaterThan(0);

  // Stop the print dialog: it would block the test, and what it prints is
  // the document, which is what is checked here.
  await context.addInitScript(() => { window.print = () => undefined; });
  await page.evaluate(() => { window.print = () => undefined; });
  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("button", { name: "Print / PDF" }).click(),
  ]);
  await popup.waitForLoadState();
  await expect(popup.locator("[data-filters]")).toContainText("Filtered: Matching “Dairy item 00”; Archived products left out.");
  await expect(popup.locator("[data-filters]")).toContainText(`${count} product`);
  await expect(popup.locator("tbody tr")).toHaveCount(count);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  const csv = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString("utf8"));
  expect(csv.trim().split(/\r\n/).length - 1).toBe(count);
});
