import { expect, test } from "@playwright/test";

// HAC-008. The Compliance tab reads the report for the chosen period and
// grain. The counting is proved in test 168; here the screen is fed a known
// answer and must show "no percentage" as a dash, not 0 %.

test("HACCP compliance is shown by period and place", async ({ page }) => {
  let asked: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/rpc\/haccp_compliance/, (route) => {
    asked = JSON.parse(route.request().postData() ?? "{}");
    return route.fulfill({ json: [
      { period_start: "2026-12-07", business_unit_id: null, place: "Whole venue", due: 4, on_time: 2, late: 1, missed: 1, not_yet: 0, breaches: 1, compliance_percent: 50.0 },
      { period_start: "2026-12-14", business_unit_id: null, place: "Whole venue", due: 0, on_time: 0, late: 0, missed: 0, not_yet: 3, breaches: 0, compliance_percent: null },
    ] });
  });
  await page.goto("/hygiene");
  await page.getByRole("tab", { name: "Compliance" }).click();
  const rows = page.getByTestId("compliance-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("50 %");
  await expect(rows.nth(0)).toContainText("2 of 4");
  await expect(rows.nth(1)).toContainText("—");
  await expect(rows.nth(1)).not.toContainText("0 %");
  await page.getByLabel("By").selectOption("MONTH");
  await expect.poll(() => asked?.p_grain).toBe("MONTH");
});
