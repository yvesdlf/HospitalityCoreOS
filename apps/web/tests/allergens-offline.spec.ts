// ---------------------------------------------------------------------------
// Allergens with no connection (ALG-003)
// ---------------------------------------------------------------------------
// Two ways the connection goes, both covered: it drops while the app is open,
// and the app is opened while the database cannot be reached. Not covered:
// a cold start with the device itself offline (the dev server serves the
// app, and a bundled app is PLT-008's), and iOS.
//
// The second test is the one that found the defect: before ALG-003 a failed
// load left the demo catalogue on screen under the venue's name, so the
// demo dishes' allergens read as the venue's own.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const SUPABASE = /:55321\//;

test("the connection drops after load, and the allergen list is still there, with its time", async ({ page, context }) => {
  await page.goto("/recipes");
  await expect(page.getByRole("cell", { name: "Desserts 03", exact: true })).toBeVisible({ timeout: 15_000 });

  await context.setOffline(true);
  await page.getByRole("link", { name: "Allergens Offline" }).click();

  await expect(page.getByTestId("snapshot-as-of")).toContainText("Not live");
  await expect(page.getByTestId("snapshot-as-of")).toContainText("just now");
  await page.getByLabel("Find a dish").fill("Desserts 03");
  const row = page.getByTestId("snapshot-dish").filter({ hasText: "Desserts 03" });
  await expect(row).toHaveCount(1);
  // Written out, never a code.
  await expect(row).toContainText(/Milk|Eggs|Cereals/);
  await expect(row).not.toContainText(/\bMLK\b|\bGLU\b/);
  await context.setOffline(false);
});

test("opened with the database out of reach: no demo dishes, a banner, and the saved list", async ({ page }) => {
  // Load once so this device has a list.
  await page.goto("/recipes");
  await expect(page.getByRole("cell", { name: "Desserts 03", exact: true })).toBeVisible({ timeout: 15_000 });

  await page.route(SUPABASE, (r) => r.abort());
  await page.reload();

  await expect(page.getByRole("alert").filter({ hasText: "The catalogue could not be loaded" })).toBeVisible({ timeout: 15_000 });
  // The demo catalogue's dishes, which used to appear here as the venue's own.
  await expect(page.getByText("Tenderloin Pepper")).toHaveCount(0);
  await expect(page.getByText("Grilled Salmon")).toHaveCount(0);

  await page.getByRole("link", { name: "see the list saved on this device" }).click();
  await expect(page.getByTestId("snapshot-as-of")).toContainText("Not live");
  await expect(page.getByTestId("snapshot-dish").filter({ hasText: "Desserts 03" })).toHaveCount(1);
});

test("a device that never loaded the catalogue says it has nothing, not that dishes are allergen-free", async ({ page }) => {
  await page.goto("/recipes");
  await page.evaluate(() => {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)!;
      if (k.startsWith("hcos.allergen-snapshot")) localStorage.removeItem(k);
    }
  });
  await page.route(SUPABASE, (r) => r.abort());
  await page.reload();
  await page.goto("/allergens/offline");
  await expect(page.getByText("This device has no allergen list saved")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("snapshot-dish")).toHaveCount(0);
});
