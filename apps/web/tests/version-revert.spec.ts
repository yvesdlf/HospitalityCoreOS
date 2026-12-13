// ---------------------------------------------------------------------------
// AUD-004: bringing an earlier version back fills the editor and saves nothing
// ---------------------------------------------------------------------------
// That the Save it leads to is the next version, with the history untouched,
// is proved in supabase/tests/131. Here: the button appears only against the
// latest version, it puts the old content in the form, and no request writes.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("bringing back v1 puts its name and price in the editor, says nothing is saved, and writes nothing", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const { data } = await db.from("recipes").select("id, name, category, menu_price, yield_qty, yield_unit").order("name").limit(1);
  const r = data![0];
  const base = { id: r.id, category: r.category, yield_qty: r.yield_qty, yield_unit: r.yield_unit, status: "NEW", lines: [] };

  await page.route(/\/rest\/v1\/entity_versions\?/, (route) => route.fulfill({ json: [
    { id: "v2", version_no: 2, saved_by_email: "chef@example.test", saved_at: "2026-12-12T10:00:00Z",
      snapshot: { ...base, version: 2, name: r.name, menu_price: r.menu_price } },
    { id: "v1", version_no: 1, saved_by_email: "chef@example.test", saved_at: "2026-11-01T10:00:00Z",
      snapshot: { ...base, version: 1, name: "The old name", menu_price: "12345.00" } },
  ] }));
  let wrote = false;
  page.on("request", (q) => { if (q.method() !== "GET" && q.method() !== "HEAD" && /\/rest\/v1\/(recipes|recipe_lines|rpc\/(apply|save))/.test(q.url())) wrote = true; });

  await page.goto(`/recipes/${r.id}`);
  const card = page.getByTestId("version-compare");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole("button", { name: "Bring back v1" }).click();

  await expect(page.getByTestId("restored-banner")).toContainText("as v3");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("The old name");
  await expect(page.getByLabel(/Menu Price/)).toHaveValue("12345");

  // Comparing two old versions offers nothing: what it would undo is not shown.
  await card.getByLabel("Later").selectOption("1");
  await expect(card.getByRole("button", { name: /Bring back/ })).toHaveCount(0);
  expect(wrote).toBe(false);
});
