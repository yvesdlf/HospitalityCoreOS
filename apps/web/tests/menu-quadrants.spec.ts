import { expect, test } from "@playwright/test";

// MNU-002: a quadrant opens onto its dishes, and a dish opens onto its recipe.
// On the demo's own sales periods; nothing is written.
test("choosing a quadrant lists only its dishes, and again lists them all", async ({ page }) => {
  await page.goto("/menu-engineering");
  const rows = page.getByTestId("engineered-dish");
  await expect(rows.first()).toBeVisible({ timeout: 15_000 });
  const all = await rows.count();

  const quadrant = page.getByRole("button", { name: /^Show only the (stars|plowhorses|puzzles|dogs) \(([1-9]\d*)\)$/ }).first();
  const label = (await quadrant.getAttribute("aria-label"))!;
  const [, kind, n] = label.match(/the (\w+)s \((\d+)\)/)!;
  await quadrant.click();
  await expect(quadrant).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(Number(n));
  for (const text of await rows.locator("td:nth-child(2)").allInnerTexts()) {
    expect(text.toLowerCase()).toContain(kind);
  }

  await quadrant.click();
  await expect(rows).toHaveCount(all);

  await rows.first().getByRole("link").click();
  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
});
