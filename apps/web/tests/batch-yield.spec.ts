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
  // The newest batch is first, and this run's is the newest with this note.
  const row = page.getByRole("row").filter({ hasText: "T-yield" }).first();
  await row.getByLabel(`What ${prep.name} yielded, in ${prep.batch_yield_unit}`).fill(String(actual));
  await row.getByRole("button", { name: "Weigh" }).click();
  await expect(row.getByTestId("batch-yield")).toContainText("(-20 %)");

  // Weighed once: the database refuses a second weighing of the same batch.
  const again = await db.from("production_yields").insert({ production_record_id: made.data, yield_qty: expected, unit: prep.batch_yield_unit });
  expect(again.error?.message).toMatch(/duplicate key/);

  // A change needs the executive chef (yves, 2026-12-15). The demo login is
  // the owner, not the kitchen's approver, so it is refused and told who to ask.
  await row.getByRole("button", { name: /Change the yield/ }).click();
  await row.getByLabel(/New yield of/).fill(String(expected));
  await row.getByLabel("Why it is being changed").fill("misread the jug");
  await row.getByRole("button", { name: "Save change" }).click();
  await expect(page.getByText(/only the executive chef/)).toBeVisible();

  // Made the kitchen's approver, the same person can, and the change is dated.
  const kitchen = (await db.from("departments").select("id").eq("code", "KITCHEN").single()).data!;
  const before = (await db.from("department_approvers").select("approver_email").eq("department_id", kitchen.id).single()).data!;
  expect((await db.from("department_approvers").update({ approver_email: EMAIL }).eq("department_id", kitchen.id)).error).toBeNull();
  try {
    await row.getByRole("button", { name: "Save change" }).click();
    await expect(row.getByTestId("batch-yield")).toContainText("(0 %)");
    await expect(row.getByTestId("batch-yield-changed")).toContainText("changed once, last");
  } finally {
    await db.from("department_approvers").update({ approver_email: before.approver_email }).eq("department_id", kitchen.id);
  }
});
