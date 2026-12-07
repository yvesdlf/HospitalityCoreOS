// ---------------------------------------------------------------------------
// SRF-004: Where used says what uses a preparation directly, and what saving
// an edit would do to each dish, before anything is saved
// ---------------------------------------------------------------------------
// Nothing is saved here. The edit is typed and the page is left, so the
// seeded catalogue the visual suite screenshots is never written.
// ---------------------------------------------------------------------------

import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { ready } from "./helpers";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";
const configured = Boolean(URL && ANON);

test.describe("where used", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test("names direct use, and the cost an unsaved edit would move", async ({ page }) => {
    const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
    expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
    // A preparation some dish uses on its own lines.
    const { data: lines } = await db.from("recipe_lines").select("sub_recipe_id")
      .not("sub_recipe_id", "is", null).order("sub_recipe_id").limit(1);
    const id = lines?.[0]?.sub_recipe_id as string;
    expect(id, "no dish uses a preparation in this catalogue").toBeTruthy();
    const { data: prep } = await db.from("sub_recipes").select("name").eq("id", id).single();

    await page.goto(`/sub-recipes/${id}`);
    await ready(page, prep!.name);
    const panel = page.locator("[data-slot=card]", { hasText: "Where this is used" });
    await expect(panel.getByText("Uses it directly").first()).toBeVisible();
    await expect(panel.getByText(/Saving your changes moves/)).toHaveCount(0);

    // Halve the batch: every gram of it costs twice as much.
    const batch = page.locator("#batch-yield");
    const was = Number(await batch.inputValue());
    await batch.fill(String(was / 2));
    await expect(panel.getByText(/Saving your changes moves the cost of \d+/)).toBeVisible();
    await expect(panel.getByText(/^\+/).first()).toBeVisible();
  });
});
