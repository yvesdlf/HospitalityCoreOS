// ---------------------------------------------------------------------------
// AUD-003: two saved versions of a recipe, side by side
// ---------------------------------------------------------------------------
// The diff is the engine's (engine/version-diff.test.ts). The versions are
// answered here so the comparison is fixed.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

const snap = (over: Record<string, unknown>) => ({
  id: "r", org_id: "o", version: 1, updated_at: "x", name: "Lamb shank", menu_price: "120000.00", allergens: ["CELERY"],
  lines: [{ id: "l1", line_number: 1, product_id: "gone-1", sub_recipe_id: null, nett_qty: 0.4, nett_unit: "KG" }],
  ...over,
});

test("the latest save is compared with the one before, field by field and line by line", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const { data } = await db.from("recipes").select("id").order("name").limit(1);
  const recipeId = data![0].id as string;

  await page.route(/\/rest\/v1\/entity_versions\?/, (route) => route.fulfill({ json: [
    { id: "v3", version_no: 3, saved_by_email: "chef@example.test", saved_at: "2026-12-12T10:00:00Z",
      snapshot: snap({ version: 3, menu_price: "125000", allergens: ["CELERY", "MUSTARD"],
        lines: [{ id: "l1", line_number: 1, product_id: "gone-1", sub_recipe_id: null, nett_qty: 0.45, nett_unit: "KG" },
                { id: "l2", line_number: 2, product_id: "gone-2", sub_recipe_id: null, nett_qty: 0.02, nett_unit: "KG" }] }) },
    { id: "v2", version_no: 2, saved_by_email: "chef@example.test", saved_at: "2026-12-01T10:00:00Z", snapshot: snap({ version: 2 }) },
    { id: "v1", version_no: 1, saved_by_email: null, saved_at: "2026-11-01T10:00:00Z", snapshot: snap({ version: 1 }) },
  ] }));

  await page.goto(`/recipes/${recipeId}`);
  const card = page.getByTestId("version-compare");
  await expect(card).toBeVisible({ timeout: 15_000 });

  const fields = card.getByTestId("version-fields");
  await expect(fields.getByRole("row", { name: /Menu price/ })).toContainText("120000");
  await expect(fields.getByRole("row", { name: /Menu price/ })).toContainText("125000");
  await expect(fields.getByRole("row", { name: /Allergens/ })).toContainText("CELERY, MUSTARD");
  const lines = card.getByTestId("version-lines");
  await expect(lines.getByText("Changed")).toBeVisible();
  await expect(lines).toContainText("0.4 → 0.45");
  await expect(lines.getByText("Added")).toBeVisible();

  // The same version on both sides says so rather than showing an empty table.
  await card.getByLabel("Earlier").selectOption("1");
  await card.getByLabel("Later").selectOption("2");
  await expect(card).toContainText("These two versions say the same thing.");
});
