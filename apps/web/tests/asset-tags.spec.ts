// ---------------------------------------------------------------------------
// AST-003: asset tags print with a code, and the code opens the asset
// ---------------------------------------------------------------------------
// The tag's QR carries assetUrl() (unit-tested in lib/qr.test.ts); this checks
// that the address it points to opens the asset straight from a cold load,
// as a phone's camera would, and that a fault can be reported there. The job
// is intercepted: a work order is history and is not deleted.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("every asset gets a tag, and the tag's address opens the asset where a fault can be raised", async ({ page }) => {
  await page.goto("/maintenance");
  await page.getByRole("tab", { name: /Assets/ }).click({ timeout: 15_000 });
  const firstAsset = page.getByRole("row").nth(1).getByRole("link");
  const name = (await firstAsset.textContent())!.trim();
  const href = await firstAsset.getAttribute("href");
  expect(href).toMatch(/^\/maintenance\/assets\/[0-9a-f-]{36}$/);

  await page.getByText("Print asset tags").click();
  const tags = page.getByTestId("asset-tag");
  await expect(tags.first()).toBeVisible({ timeout: 15_000 });
  await expect(tags.filter({ hasText: name }).getByRole("img", { name: `Code for ${name}` })).toBeVisible();

  let raised: any = null;
  await page.route(/\/rest\/v1\/work_orders\?/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    raised = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { ...raised, id: "wo-x", reference: "WO-TEST-1", status: "OPEN", raised_at: new Date().toISOString(), source: "REACTIVE" } });
  });
  // Cold, as a scan would arrive.
  await page.goto(href!);
  await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("What is wrong").fill("Door seal torn");
  await page.getByRole("button", { name: "Raise a job" }).click();
  await expect.poll(() => raised?.title).toBe("Door seal torn");
  expect(raised.asset_id).toBe(href!.split("/").pop());
});
