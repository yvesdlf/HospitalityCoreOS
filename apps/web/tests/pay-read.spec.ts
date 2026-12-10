// ---------------------------------------------------------------------------
// IAM-004: pay is read through a door that writes down who opened it (0169)
// ---------------------------------------------------------------------------
// The Pay tab shows the venue's rates, and each time it does the database has
// one more line in `pay_reads`. A direct read of the table, which is what any
// script with a session token would try first, returns nothing.
// ---------------------------------------------------------------------------

import { test, expect } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { ready } from "./helpers";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const OWNER = { email: "demo@culinarycore.local", password: "demo-password-123" };
const configured = Boolean(URL && ANON);

async function owner(): Promise<SupabaseClient> {
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword(OWNER)).error).toBeNull();
  return db;
}

async function reads(db: SupabaseClient): Promise<number> {
  const { count, error } = await db.from("pay_reads")
    .select("id", { count: "exact", head: true }).eq("what", "PAY_RATES");
  expect(error).toBeNull();
  return count ?? 0;
}

test.describe("reading pay", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test("the table answers nothing; the door answers and is written down", async () => {
    const db = await owner();
    const direct = await db.from("pay_rates").select("id");
    expect(direct.error).toBeNull();
    expect(direct.data).toHaveLength(0);

    const before = await reads(db);
    const viaDoor = await db.rpc("read_pay_rates");
    expect(viaDoor.error).toBeNull();
    expect((viaDoor.data ?? []).length).toBeGreaterThan(0);
    expect(await reads(db)).toBe(before + 1);
  });

  test("the Pay tab shows rates, and opening it leaves a trace", async ({ page }) => {
    const db = await owner();
    const before = await reads(db);

    await page.goto("/human-resources");
    await ready(page);
    await page.getByRole("tab", { name: "Pay", exact: true }).click();
    const rates = page.locator("[data-slot=card]").filter({ hasText: "Rates" });
    await expect(rates.getByRole("row").nth(1)).toBeVisible();

    await expect.poll(() => reads(db)).toBeGreaterThan(before);
  });
});
