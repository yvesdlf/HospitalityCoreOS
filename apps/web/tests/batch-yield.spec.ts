import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// PRO-004. A batch is weighed once, after it is made, and the screen shows
// what it came out at against what the recipe says it makes.

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("a batch weighed after it is made shows its yield against the recipe's", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const prep = (await db.from("sub_recipes").select("id, name, batch_yield_qty, batch_yield_unit")
    .gt("batch_yield_qty", 0).limit(1).single()).data!;
  const made = await db.rpc("record_production", {
    p_sub_recipe_id: prep.id, p_batches: 2, p_unit: prep.batch_yield_unit, p_consumption: [],
    p_plan_id: null, p_occurred_at: null, p_note: "T-yield", p_corrects_id: null, p_correction_reason: null,
  });
  expect(made.error).toBeNull();
  const expected = 2 * Number(prep.batch_yield_qty);
  const actual = expected * 0.8;

  await page.goto("/production");
  await page.getByRole("tab", { name: /Made today/ }).click();
  const box = page.getByLabel(`What ${prep.name} yielded, in ${prep.batch_yield_unit}`).first();
  await box.fill(String(actual));
  await page.getByRole("row").filter({ has: box }).getByRole("button", { name: "Weigh" }).click();
  await expect(page.getByTestId("batch-yield").first()).toContainText("(-20 %)");

  // Weighed once: the database refuses a second weighing of the same batch.
  const again = await db.from("production_yields").insert({ production_record_id: made.data, yield_qty: expected, unit: prep.batch_yield_unit });
  expect(again.error?.message).toMatch(/duplicate key/);
});
