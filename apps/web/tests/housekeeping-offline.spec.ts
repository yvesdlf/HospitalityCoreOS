// ---------------------------------------------------------------------------
// The room board with no connection (HSK-002)
// ---------------------------------------------------------------------------
// The connection drops while the board is open, and the board is opened
// while the database cannot be reached. The board last read today is shown,
// says how old it is, and cannot be changed. Not covered here: a device
// that is offline from a cold start (PLT-007), and iOS (PLT-008).
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const SUPABASE = /:55321\//;

test("the connection drops after load, and the board is still there, saying how old it is", async ({ page, context }) => {
  await page.goto("/housekeeping");
  await expect(page.getByRole("cell", { name: /^103\b/ }).first()).toBeVisible({ timeout: 15_000 });

  // Unreachable, then the browser's "back online": the page reads again,
  // the read fails, and it falls back to what it saved.
  await page.route(SUPABASE, (r) => r.abort());
  await context.setOffline(true);
  await context.setOffline(false);

  await expect(page.getByRole("status").filter({ hasText: "No connection. This is the board as it was read" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("cell", { name: /^103\b/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Build today's sheets" })).toBeDisabled();
});

test("opened with the database out of reach: the board saved today, not an empty one", async ({ page }) => {
  await page.goto("/housekeeping");
  await expect(page.getByRole("cell", { name: /^103\b/ }).first()).toBeVisible({ timeout: 15_000 });

  await page.route(SUPABASE, (r) => r.abort());
  await page.reload();

  await expect(page.getByRole("status").filter({ hasText: "No connection. This is the board as it was read" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("cell", { name: /^103\b/ }).first()).toBeVisible();
});
