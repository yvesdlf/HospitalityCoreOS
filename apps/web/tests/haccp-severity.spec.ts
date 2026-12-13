// ---------------------------------------------------------------------------
// HAC-006: a breach shows its grade, and the venue chooses who is told (0189)
// ---------------------------------------------------------------------------
// Route-intercepted: the demo database holds no HACCP records (one cannot be
// deleted once written), and a changed route would change every later run.
// The grading, the routing and the refusals are the database's, proved in
// 124; this checks the screen shows the grade and offers only what the
// database would accept.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

test("a breach carries its grade, and a critical one cannot be routed to nobody", async ({ page }) => {
  let patched: unknown = null;
  let route = { HIGH: "ADMIN" as string | null };
  await page.route(/\/rest\/v1\/haccp_alert_routes/, async (r) => {
    if (r.request().method() === "PATCH") {
      patched = r.request().postDataJSON();
      route = { HIGH: (patched as any).audience_role };
      return r.fulfill({ status: 200, json: [{ severity: "HIGH" }] });
    }
    await r.fulfill({ json: [
      { severity: "CRITICAL", audience_role: "ADMIN" }, { severity: "HIGH", audience_role: route.HIGH },
      { severity: "MEDIUM", audience_role: "CHEF" }, { severity: "LOW", audience_role: null },
    ] });
  });
  await page.route(/\/rest\/v1\/haccp_records\?/, async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, json: [{
      id: "r1", form_id: "f", covers_date: "2026-12-13", shift: null, location: null,
      breach: true, breach_detail: "T-walk-in read 9 °C", corrective_action: "T-stock moved",
      completed_by_email: "chef@culinarycore.local", verified_by_email: null, severity: "CRITICAL",
    }] });
  });

  await page.goto("/hygiene");
  await page.getByRole("tab", { name: /Records/ }).click({ timeout: 15_000 });
  await expect(page.getByRole("row").filter({ hasText: "T-walk-in" }).getByTestId("breach-severity")).toHaveText("Critical");

  await page.getByRole("tab", { name: /All forms/ }).click();
  const card = page.getByTestId("breach-alerts");
  await expect(card.locator("#route-CRITICAL option")).toHaveText(["Managers", "Chefs"]);
  await expect(card.locator("#route-LOW")).toHaveValue("");
  await card.locator("#route-HIGH").selectOption("CHEF");
  await expect.poll(() => patched).toEqual({ audience_role: "CHEF" });
  await expect(card.locator("#route-HIGH")).toHaveValue("CHEF");
  // Every sheet offers its grade; a CCP sheet starts critical.
  await expect(page.getByRole("combobox", { name: /Grade of a breach on Temperature Monitoring/ })).toHaveValue("CRITICAL");
});
