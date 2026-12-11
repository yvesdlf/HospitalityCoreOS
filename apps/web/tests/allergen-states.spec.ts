// ---------------------------------------------------------------------------
// ALG-001: contains, may contain, free from — set on a product's page and
// stored as three lists the database keeps consistent (0171)
// ---------------------------------------------------------------------------
// One demo product is changed through the screen and read back through the
// API, then put back as it was so the rest of the suite sees the seed.
// ---------------------------------------------------------------------------

import { test, expect } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const OWNER = { email: "demo@culinarycore.local", password: "demo-password-123" };
const configured = Boolean(URL && ANON);

async function owner(): Promise<SupabaseClient> {
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword(OWNER)).error).toBeNull();
  return db;
}

test.describe("allergen states on a product", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test("contains, may contain and free from are saved as declared", async ({ page }) => {
    const db = await owner();
    const { data: product } = await db.from("products")
      .select("id, name, allergens, may_contain, free_from, allergens_need_review")
      .eq("allergens_need_review", false).eq("status", "ACTIVE")
      .order("name").limit(1).single();
    expect(product).toBeTruthy();

    try {
      await page.goto(`/products/${product!.id}`);
      await expect(page.getByRole("group", { name: "Allergen declarations" })).toBeVisible({ timeout: 15_000 });

      await page.getByRole("radio", { name: "Milk: Contains" }).check();
      await page.getByRole("radio", { name: "Peanuts: May contain" }).check();
      await page.getByRole("radio", { name: "Sesame: Free from" }).check();
      await page.getByRole("button", { name: /^Save/ }).first().click();

      await expect.poll(async () => {
        const { data } = await db.from("products")
          .select("allergens, may_contain, free_from").eq("id", product!.id).single();
        return data ? [data.allergens.includes("MILK"), data.may_contain, data.free_from] : null;
      }).toEqual([true, ["PEANUTS"], ["SESAME"]]);
    } finally {
      await db.from("products").update({
        allergens: product!.allergens, may_contain: product!.may_contain, free_from: product!.free_from,
      }).eq("id", product!.id);
    }
  });
});
