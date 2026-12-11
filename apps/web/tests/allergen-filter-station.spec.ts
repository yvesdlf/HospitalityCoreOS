// ---------------------------------------------------------------------------
// ALG-004: avoid filter and station mode
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("avoiding milk leaves no dish that declares milk, and says it is not a free-from claim", async ({ page }) => {
  await page.goto("/recipes");
  await expect(page.getByRole("cell", { name: "Desserts 03", exact: true })).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Avoid allergens" }).click();
  await page.getByRole("checkbox", { name: "Milk" }).check();
  await page.keyboard.press("Escape");

  await expect(page.getByTestId("avoid-note")).toContainText("do not declare Milk");
  await expect(page.getByTestId("avoid-note")).toContainText("not a free-from claim");
  const lists = page.locator("tbody [role=list][aria-label^='Allergens:']");
  const labels = await lists.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
  expect(labels.length).toBeGreaterThan(0);
  for (const l of labels) expect(l).not.toMatch(/\bMilk\b/);
  // Desserts 03 has milk in it and is gone.
  await expect(page.getByRole("cell", { name: "Desserts 03", exact: true })).toHaveCount(0);
});

test("station mode writes allergens out in full, large and high-contrast, and stays on for the device", async ({ page }) => {
  await page.goto("/recipes");
  await expect(page.getByRole("cell", { name: "Desserts 03", exact: true })).toBeVisible({ timeout: 15_000 });

  const toggle = page.getByRole("button", { name: "Station mode" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  const row = page.getByRole("row").filter({ has: page.getByRole("cell", { name: "Desserts 03", exact: true }) });
  await expect(row.locator("[data-station=true]")).toContainText("Milk");
  // No three-letter code anywhere in the allergen cell.
  await expect(row.locator("[data-station=true]")).not.toContainText(/\b(MLK|GLU|EGG|PNT)\b/);

  // AAA contrast (7:1), which the normal amber badges are not asked to meet.
  const results = await new AxeBuilder({ page })
    .include("[data-station=true]")
    .withRules(["color-contrast-enhanced"])
    .analyze();
  expect(results.violations).toEqual([]);

  // And in the dark theme, which a station by a hot pass is often left on.
  await page.evaluate(() => localStorage.setItem("ccos-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/, { timeout: 15_000 });
  await expect(row.locator("[data-station=true]")).toContainText("Milk", { timeout: 15_000 });
  const dark = await new AxeBuilder({ page })
    .include("[data-station=true]")
    .withRules(["color-contrast-enhanced"])
    .analyze();
  expect(dark.violations).toEqual([]);

  await page.reload();
  await expect(page.getByRole("button", { name: "Station mode" })).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
});
