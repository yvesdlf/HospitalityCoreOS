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

test("bringing back an old version and pressing Save stores it as the latest, minus an ingredient since deleted", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  test.setTimeout(60_000);
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const org = (await db.from("organizations").select("id").eq("name", "Demo Kitchen").single()).data!.id as string;
  const keep = (await db.from("products").select("id").eq("status", "ACTIVE").order("name").limit(1).single()).data!.id as string;
  const stamp = Date.now();
  const gone = (await db.from("products").insert({ org_id: org, name: `T-gone-${stamp}`, category: "Store", pack_unit: "g", status: "ACTIVE", gross_unit: "g", stock_unit: "g" }).select("id").single()).data!.id as string;
  const recipe = (await db.from("recipes").insert({ org_id: org, name: `T-revert-${stamp}`, category: "Mains", status: "NEW", yield_qty: 1, yield_unit: "por", menu_price: 50000 }).select("id").single()).data!.id as string;
  const line = (n: number, product: string, qty: number) => ({ recipe_id: recipe, line_number: n, product_id: product, nett_qty: qty, nett_unit: "g", gross_qty: qty, gross_unit: "g" });
  expect((await db.from("recipe_lines").insert([line(1, keep, 200), line(2, gone, 10)])).error).toBeNull();
  const versions = async () => ((await db.from("entity_versions").select("version_no, snapshot").eq("entity_id", recipe).order("version_no")).data ?? []) as { version_no: number; snapshot: any }[];
  const target = (await versions()).at(-1)!;
  expect(target.snapshot.lines).toHaveLength(2);

  try {
    // The edit to undo: renamed, repriced, quantity changed, the second line removed, and its product deleted.
    expect((await db.from("recipes").update({ name: `T-revert-${stamp} (changed)`, menu_price: 61000 }).eq("id", recipe)).error).toBeNull();
    expect((await db.from("recipe_lines").delete().eq("recipe_id", recipe).eq("line_number", 2)).error).toBeNull();
    expect((await db.from("recipe_lines").update({ nett_qty: 250, gross_qty: 250 }).eq("recipe_id", recipe)).error).toBeNull();
    expect((await db.from("products").delete().eq("id", gone)).error).toBeNull();
    const before = await versions();

    await page.goto(`/recipes/${recipe}`);
    const card = page.getByTestId("version-compare");
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.getByLabel("Earlier").selectOption(String(target.version_no));
    await card.getByRole("button", { name: `Bring back v${target.version_no}` }).click();
    await expect(page.getByTestId("restored-banner")).toContainText("One ingredient");
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(page).toHaveURL(/\/recipes$/);

    await expect.poll(async () => {
      const latest = (await versions()).at(-1)!.snapshot;
      return [latest.name, Number(latest.menu_price), (latest.lines ?? []).map((l: any) => `${l.product_id}:${Number(l.nett_qty)}`).join()];
    }, { timeout: 15_000 }).toEqual([`T-revert-${stamp}`, 50000, `${keep}:200`]);

    const after = await versions();
    // Nothing before the restore was rewritten.
    expect(after.slice(0, before.length)).toEqual(before);
    // One Save is one version (0198). It was three, the middle one a dish with no lines.
    expect(after.length - before.length).toBe(1);
  } finally {
    await db.from("recipes").delete().eq("id", recipe);
    await db.from("products").delete().eq("id", gone);
  }
});
