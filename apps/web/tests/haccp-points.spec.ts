// ---------------------------------------------------------------------------
// HAC-001: a venue adopts its country's limits and then edits them (0190)
// ---------------------------------------------------------------------------
// Route-intercepted for the points themselves, so a run leaves the demo
// venue as it found it; the templates are read from the real database. The
// adoption, the refusals and the audit are proved in 125.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("adopting shows the country's limits with their source, and an edited limit says it was changed", async ({ page }) => {
  let adoptedWith: unknown = null;
  let patched: unknown = null;
  let points: any[] = [];
  await page.route(/\/rest\/v1\/rpc\/adopt_haccp_limit_template/, async (r) => {
    adoptedWith = r.request().postDataJSON();
    points = [
      { id: "p1", name: "Chiller", kind: "CHILLER", min_c: null, max_c: 8, asset_id: null, template_country: "GB", active: true },
      { id: "p2", name: "Hot holding", kind: "HOT_HOLDING", min_c: 63, max_c: null, asset_id: null, template_country: "GB", active: true },
    ];
    await r.fulfill({ json: 2 });
  });
  await page.route(/\/rest\/v1\/haccp_points/, async (r) => {
    if (r.request().method() === "PATCH") {
      patched = r.request().postDataJSON();
      points = points.map((p) => (p.id === "p1" ? { ...p, ...(patched as object) } : p));
      return r.fulfill({ status: 200, json: [{ id: "p1" }] });
    }
    await r.fulfill({ json: points });
  });

  await page.goto("/hygiene");
  await page.getByRole("tab", { name: "Points" }).click({ timeout: 15_000 });
  const tab = page.getByTestId("haccp-points");
  await expect(tab.getByText("No monitoring points yet.")).toBeVisible();

  await tab.getByLabel("Country").selectOption("GB");
  await expect(tab.getByTestId("template-preview")).toContainText("SI 2013/2996 Sch 4: legal limit 8 °C");
  await tab.getByRole("button", { name: "Adopt starter points" }).click();
  await expect.poll(() => adoptedWith).toMatchObject({ p_country: "GB" });

  const chiller = page.getByRole("row").filter({ has: page.getByLabel("Name of Chiller") });
  await expect(chiller.getByTestId("limit-source")).toContainText("GB: SI 2013/2996");
  const highest = chiller.getByLabel("Highest limit of Chiller");
  await highest.fill("5");
  await highest.blur();
  await expect.poll(() => patched).toEqual({ max_c: 5 });
  await expect(chiller.getByTestId("limit-source")).toContainText("Changed from the GB template (at or below 8 °C)");
});
