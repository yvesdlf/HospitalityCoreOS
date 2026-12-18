import { expect, test } from "@playwright/test";

// INS-007. An alert is set from Reports, paused and removed. Who may set
// one, and how a day is checked, is proved in test 169.

test("a metric alert is set, paused and removed", async ({ page }) => {
  await page.goto("/reports");
  await page.getByRole("button", { name: "Alerts" }).click();
  await page.getByLabel("When").selectOption("LABOUR_PERCENT");
  await page.getByLabel("Is", { exact: true }).selectOption("ABOVE");
  await page.getByLabel("Threshold").fill("31.5");
  await page.getByRole("button", { name: "Add alert" }).click();

  const rule = page.getByTestId("metric-alert").filter({ hasText: "Labour % of sales for the whole venue above 31.5" });
  await expect(rule).toContainText("not raised yet");
  await rule.getByRole("button", { name: "Pause" }).click();
  await expect(rule.getByRole("button", { name: "Resume" })).toBeVisible();
  await rule.getByRole("button", { name: "Remove alert" }).click();
  await expect(rule).toHaveCount(0);
});
