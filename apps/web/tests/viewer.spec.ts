// ---------------------------------------------------------------------------
// IAM-008: a viewer is shown no Save, create or delete, and the database
// still refuses them
// ---------------------------------------------------------------------------
// Signed in as viewer@culinarycore.local, the read-only member seed.sql adds
// to Demo Kitchen. The screens checked are the catalogue's: the three lists
// and the three editors, where every write control sits behind
// PermissionGate. A control that is disabled still counts as offered, so the
// check is that the button is not there, not that it cannot be clicked.
//
// The second half is the half that matters (AGENTS.md §1). Hiding a button
// is not a control, so the same viewer's own session tries the write and the
// database is asked what happened, by row count.
// ---------------------------------------------------------------------------

import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { ready } from "./helpers";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const VIEWER = { email: "viewer@culinarycore.local", password: "demo-password-123" };
const configured = Boolean(URL && ANON);

// Its own session: the shared storage state is the owner's.
test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill(VIEWER.email);
  await page.getByLabel("Password").fill(VIEWER.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: 15_000 });
}

/** The write controls this suite looks for, by the names the screens give them. */
const WRITE = /^(save|delete\b.*|remove\b.*|move step .*|new( recipe| product| sub[- ]recipe)?|add\b.*|import.*|create.*)$/i;

async function writeControls(page: Page): Promise<string[]> {
  const names = await page.getByRole("button").evaluateAll((els) =>
    els.filter((e) => (e as HTMLElement).offsetParent !== null)
       .map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim()));
  const links = await page.getByRole("link").evaluateAll((els) =>
    els.filter((e) => (e as HTMLElement).offsetParent !== null)
       .map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim()));
  return [...names, ...links].filter((n) => WRITE.test(n));
}

test.describe("a viewer", () => {
  test.skip(!configured && !process.env.CI,
    "needs a local stack: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set");

  test("is offered no Save, create or delete on the catalogue", async ({ page }) => {
    test.setTimeout(90_000);
    const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
    expect((await db.auth.signInWithPassword(VIEWER)).error).toBeNull();
    const first = async (table: string) =>
      (await db.from(table).select("id").order("name").limit(1)).data?.[0]?.id as string;
    const [recipe, product, sub] = await Promise.all([first("recipes"), first("products"), first("sub_recipes")]);
    expect(recipe && product && sub, "the viewer reads nothing, so there is nothing to check").toBeTruthy();

    await signIn(page);
    const screens = [
      { path: "/recipes", heading: "Recipes" },
      { path: `/recipes/${recipe}`, heading: undefined },
      { path: "/products", heading: "Products" },
      { path: `/products/${product}`, heading: "Edit Product" },
      { path: "/sub-recipes", heading: "Sub Recipes" },
      { path: `/sub-recipes/${sub}`, heading: undefined },
    ];
    for (const s of screens) {
      await page.goto(s.path);
      if (s.heading) await ready(page, s.heading);
      else await page.waitForLoadState("networkidle");
      expect(await writeControls(page), `${s.path} offers a viewer a write control`).toEqual([]);
    }
    // And they are told why, rather than left looking for the button.
    await page.goto(`/products/${product}`);
    await expect(page.getByText("Read-only access").first()).toBeVisible();
  });

  test("is refused by the database when they try anyway", async () => {
    const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
    expect((await db.auth.signInWithPassword(VIEWER)).error).toBeNull();
    const { data: rows } = await db.from("products").select("id, name").order("name").limit(1);
    const p = rows![0];

    const update = await db.from("products").update({ name: `${p.name} (viewer)` }, { count: "exact" }).eq("id", p.id);
    // Refused outright or filtered to nothing; either way no row changed.
    expect(update.error !== null || update.count === 0, "a viewer changed a product").toBe(true);
    const insert = await db.from("products").insert({ name: "T-viewer product", category: "Vegetables", pack_unit: "kg" });
    expect(insert.error, "a viewer created a product").not.toBeNull();
    const del = await db.from("products").delete({ count: "exact" }).eq("id", p.id);
    expect(del.error !== null || del.count === 0, "a viewer deleted a product").toBe(true);

    const { data: after } = await db.from("products").select("name").eq("id", p.id).single();
    expect(after?.name).toBe(p.name);
  });
});
