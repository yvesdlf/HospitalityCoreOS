// ---------------------------------------------------------------------------
// PRD-003: moving a product's Ref% asks why, and over 50 % it warns
// ---------------------------------------------------------------------------
// The database refuses the change without a reason (0164, supabase/tests/103).
// This is the screen's half: the warning is shown while typing, the save asks
// before it writes, a cancelled answer saves nothing, and a given answer
// reaches the ledger. The last is read back from the database, because a
// toast saying "updated" is what the save says before the write lands.
// ---------------------------------------------------------------------------

import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { ready } from "./helpers";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";
const configured = Boolean(URL && ANON);

test.describe("the waste factor", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test("a Ref% change asks why, warns over 50, and the reason is kept", async ({ page }) => {
    test.setTimeout(60_000);
    const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
    expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();

    // Its own product, removed afterwards. The seed's rows are screenshotted
    // by the visual suite and renamed by the live-catalogue one, and a save
    // here rewrites the whole form, which a restore of two columns would not
    // undo.
    const { data: made, error: makeError } = await db.from("products")
      .insert({ name: `T-waste factor ${Date.now()}`, category: "Vegetables", pack_unit: "kg",
                ref_percent: 10, yield_percent: 90 })
      .select("id").single();
    expect(makeError).toBeNull();
    const p = made!;
    const reason = `e2e ${Date.now()}`;

    try {
      await page.goto(`/products/${p.id}`);
      await ready(page, "Edit Product");
      await page.getByRole("tab", { name: "Cost & Yield" }).click();
      const ref = page.locator("div.space-y-1\\.5", { hasText: "Ref % (waste %)" }).locator("input");
      await ref.fill("70");
      await expect(page.getByText(/only 30% of what is bought reaches the plate/)).toBeVisible();

      // Cancelled: nothing is written and the page stays.
      page.once("dialog", (d) => d.dismiss());
      await page.getByRole("button", { name: /save/i }).click();
      await expect(page.getByText("Not saved: a change to Ref% needs a reason")).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/products/${p.id}`));

      page.once("dialog", (d) => d.accept(reason));
      await page.getByRole("button", { name: /save/i }).click();
      await expect(page).toHaveURL(/\/products$/);

      await expect.poll(async () => {
        const { data } = await db.from("ref_percent_changes")
          .select("new_value, reason").eq("product_id", p.id).eq("reason", reason);
        return data?.map((r) => `${Number(r.new_value)} ${r.reason}`).join() ?? "";
      }, { timeout: 15_000 }).toBe(`70 ${reason}`);

      // And the History tab says why, beside the edit it explains.
      await page.goto(`/products/${p.id}`);
      await ready(page, "Edit Product");
      await page.getByRole("tab", { name: "History" }).click();
      await expect(page.getByText(`Why: ${reason}`)).toBeVisible();
    } finally {
      await db.from("products").delete().eq("id", p.id);
    }
  });
});
