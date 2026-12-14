// ---------------------------------------------------------------------------
// CST-006: a price list shows what it does to every dish before it is applied
// ---------------------------------------------------------------------------
// The figures are the engine's (engine/cascade-preview.test.ts proves they
// equal a full re-cost from the new prices). This checks the import shows
// them, names the dishes that cross the food cost line, and offers the whole
// list as a report, all with nothing applied.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("a price list's preview lists every dish it re-costs, before and after, with nothing applied", async ({ page }) => {
  await page.goto("/products");
  // The catalogue loads after the page: "0 products" is the page before it.
  await expect(page.getByText(/^[1-9]\d* products$/)).toBeVisible({ timeout: 15_000 });
  let wrote = false;
  // Two RPCs are reads sent as POST (PostgREST calls every function that way)
  // and fire whenever the session is checked; they write nothing.
  const reads = /\/rpc\/(auth_default_org_id|my_mfa_requirement)\b/;
  page.on("request", (r) => {
    if (r.method() !== "GET" && /\/rest\/v1\/(rpc\/|products|recipe)/.test(r.url()) && !reads.test(r.url())) wrote = true;
  });

  await page.setInputFiles('input[aria-label="Supplier price list (CSV or Excel)"]', {
    name: "supplier-list.csv", mimeType: "text/csv",
    // An ingredient two dishes use, at a price no dish survives.
    buffer: Buffer.from('"Name","Unit cost"\r\n"Meat item 056","99000000"'),
  });
  const preview = page.getByTestId("cascade-preview");
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(/\d+ dishes and \d+ preparations? re-cost/);
  await expect(preview).toContainText(/dish(es)? go(es)? over the .* food cost line/);
  const first = page.getByTestId("cascade-line").first();
  await expect(first).toContainText("→");

  const download = page.waitForEvent("download");
  await preview.getByRole("button", { name: "Download the full list" }).click();
  const file = await download;
  const csv = await (await file.createReadStream()).toArray().then((b) => Buffer.concat(b).toString("utf8"));
  expect(csv.split(/\r?\n/)[0]).toContain("Cost before");
  expect(csv.split(/\r?\n/).filter((l) => l.startsWith('"Dish"') || l.startsWith("Dish")).length).toBeGreaterThan(0);

  expect(wrote).toBe(false);
});
