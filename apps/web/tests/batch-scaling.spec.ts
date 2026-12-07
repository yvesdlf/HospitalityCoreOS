// ---------------------------------------------------------------------------
// SRF-003: a prep sheet scaled by a multiplier or to a quantity, kept in the
// address so the scaled sheet is the one that prints
// ---------------------------------------------------------------------------

import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";
const configured = Boolean(URL && ANON);

test.describe("batch scaling", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test("scales the sheet by a multiplier and to a quantity, and refuses what it cannot", async ({ page }) => {
    const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
    expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
    const { data } = await db.from("sub_recipes").select("id, name, batch_yield_qty, batch_yield_unit")
      .gt("batch_yield_qty", 0).order("name").limit(1);
    const prep = data![0];

    await page.goto(`/sub-recipes/${prep.id}/print`);
    await expect(page.getByRole("heading", { name: prep.name })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/^Scaled ×/)).toHaveCount(0);

    await page.getByLabel("Times the recipe").fill("2");
    await expect(page).toHaveURL(/[?&]x=2\b/);
    await expect(page.getByText(/^Scaled ×2 from the recipe's/)).toBeVisible();

    // Twice the batch, asked for as a quantity in the batch's own unit.
    await page.goto(`/sub-recipes/${prep.id}/print?make=${prep.batch_yield_qty * 3}&unit=${prep.batch_yield_unit}`);
    await expect(page.getByText(/^Scaled ×3 from the recipe's/)).toBeVisible({ timeout: 15_000 });

    // A unit that cannot be related to the batch: said, and the sheet is the
    // recipe's own rather than a guess.
    await page.goto(`/sub-recipes/${prep.id}/print?make=1&unit=bunch`);
    await expect(page.getByRole("alert")).toContainText("The sheet below is the recipe's own batch", { timeout: 15_000 });
    await expect(page.getByText(/^Scaled ×/)).toHaveCount(0);
  });
});
