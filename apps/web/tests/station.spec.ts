import { expect, test } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// PRO-002. The day's prep list on a station tablet: ticked off as it is
// made, with or without a connection, and a tick that disagrees with another
// tablet's asks rather than overwrites.

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

async function signedIn(): Promise<SupabaseClient> {
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  return db;
}

/** A dish that uses at least one preparation, so the prep list has a line. */
async function dishWithPrep(db: SupabaseClient): Promise<string> {
  const { data } = await db.from("recipe_lines").select("recipe_id").not("sub_recipe_id", "is", null).limit(1).single();
  return data!.recipe_id as string;
}

test("a cook ticks a line off with no signal, it is sent when the signal returns, and another tablet's opposite tick asks which is right", async ({ page, context }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = await signedIn();
  const today = new Date().toLocaleDateString("en-CA");
  const plan = (await db.from("production_plans").insert({ planned_for: today, note: "T-station" }).select("id").single()).data!;
  try {
    expect((await db.from("production_plan_lines").insert({ plan_id: plan.id, recipe_id: await dishWithPrep(db), covers: 12 })).error).toBeNull();

    await page.goto("/station");
    const first = page.getByTestId("prep-line").first();
    await expect(first).toHaveAttribute("aria-checked", "false");
    const name = (await first.locator("span.font-medium").textContent())!;
    const sub = (await db.from("sub_recipes").select("id").eq("name", name).limit(1).single()).data!.id;

    // No signal at the pass.
    await context.setOffline(true);
    await first.click();
    await expect(first).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("pending-ticks")).toContainText("1 tick is on this tablet");
    expect((await db.from("prep_ticks").select("id").eq("plan_id", plan.id)).data).toEqual([]);

    await context.setOffline(false);
    await expect(page.getByTestId("pending-ticks")).toHaveCount(0);
    await expect.poll(async () => (await db.from("prep_ticks").select("done").eq("plan_id", plan.id).eq("sub_recipe_id", sub).single()).data?.done).toBe(true);

    // Changing its mind on this tablet is not a clash with itself.
    await first.click();
    await expect.poll(async () => (await db.from("prep_ticks").select("done").eq("plan_id", plan.id).eq("sub_recipe_id", sub).single()).data?.done).toBe(false);
    await first.click();
    await expect.poll(async () => (await db.from("prep_ticks").select("done").eq("plan_id", plan.id).eq("sub_recipe_id", sub).single()).data?.done).toBe(true);
    await expect(page.getByTestId("tick-conflict")).toHaveCount(0);

    // This tablet loses signal again and un-ticks the line.
    await context.setOffline(true);
    await first.click();
    await expect(first).toHaveAttribute("aria-checked", "false");
    const v = (await db.from("prep_ticks").select("version").eq("plan_id", plan.id).eq("sub_recipe_id", sub).single()).data!.version;
    // Meanwhile a cook on another tablet un-ticks it and ticks it again,
    // so the line has moved on from the version this tablet saw.
    expect((await db.rpc("record_prep_tick", { p_plan: plan.id, p_sub_recipe: sub, p_done: false, p_base_version: v })).data.status).toBe("SAVED");
    expect((await db.rpc("record_prep_tick", { p_plan: plan.id, p_sub_recipe: sub, p_done: true, p_base_version: v + 1 })).data.status).toBe("SAVED");

    await context.setOffline(false);
    const conflict = page.getByTestId("tick-conflict");
    await expect(conflict).toContainText(/marked\s+done/);
    await expect(conflict).toContainText(/this tablet had it\s+not done/);
    expect((await db.from("prep_ticks").select("done").eq("plan_id", plan.id).eq("sub_recipe_id", sub).single()).data!.done).toBe(true);
    await conflict.getByRole("button", { name: "Keep it done" }).click();
    await expect(conflict).toHaveCount(0);
    await expect(first).toHaveAttribute("aria-checked", "true");
  } finally {
    await context.setOffline(false);
    await db.from("production_plans").delete().eq("id", plan.id);
  }
});
