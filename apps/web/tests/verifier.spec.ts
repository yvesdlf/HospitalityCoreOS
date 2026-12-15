import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("an owner switches a check on, the checks flag a copied reading, and nobody decides a flag on their own work", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const setOff = () => db.from("verifier_settings").update({ enabled: false }).eq("check_key", "READING_COPIED");
  await setOff();

  try {
    await page.goto("/verifier");
    await expect(page.getByText("Every check is switched off")).toBeVisible();
    await expect(page.getByRole("button", { name: "Run the checks" })).toBeDisabled();

    const row = page.getByTestId("setting-READING_COPIED");
    await row.getByRole("switch").click();
    await row.getByRole("button", { name: "Save" }).click();
    await expect(row).toContainText(`last changed by ${EMAIL}`);

    // Two ordinary readings, identical, a moment apart: not a breach, just copied.
    const form = (await db.from("haccp_forms").select("id").eq("code", "3.7").limit(1).single()).data!;
    const today = new Date().toISOString().slice(0, 10);
    const shift = `T-ver-${Date.now()}`;
    const values = { "Walk-in chiller": "3", "Larder fridge": "4", "Bar fridge": "2", "Freezer": "-20" };
    const ins = await db.from("haccp_records").insert([
      { form_id: form.id, covers_date: today, shift, values, breach: false },
      { form_id: form.id, covers_date: today, shift, values, breach: false },
    ]).select("id");
    expect(ins.error).toBeNull();
    const ids = ins.data!.map((r) => r.id as string);

    await page.getByRole("button", { name: "Run the checks" }).click();
    await expect(page.getByText(/new flag/)).toBeVisible();
    await expect.poll(async () => (await db.from("verifier_flags").select("id").in("record_id", ids)).data?.length).toBe(1);

    // Running again finds it, and does not raise it twice.
    await page.getByRole("button", { name: "Run the checks" }).click();
    await expect(page.getByText(/already flagged before/)).toBeVisible();
    await expect.poll(async () => (await db.from("verifier_flags").select("id").in("record_id", ids)).data?.length).toBe(1);

    // The readings are this user's own, so the database refuses their decision.
    const flag = page.getByRole("list", { name: "Flags to review" }).getByTestId("verifier-flag")
      .filter({ hasText: "Every reading matches another record" }).first();
    await flag.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByText("nobody decides a flag on their own work")).toBeVisible();
    await expect(flag.getByRole("button", { name: "Dismiss" })).toBeDisabled();
  } finally {
    await setOff();
  }
});

test("the cooling and stocktake records reach their checks", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const keys = ["COOLING_OUT_OF_ORDER", "COUNT_IMPLAUSIBLE"];
  const setOff = () => db.from("verifier_settings").update({ enabled: false }).in("check_key", keys);

  try {
    expect((await db.from("verifier_settings").update({ enabled: true }).in("check_key", keys)).error).toBeNull();

    // A cooling curve that warms between its readings.
    const log = await db.from("cooling_logs").insert({ product_description: `T-ver stock ${Date.now()}`, start_temperature_c: 70 }).select("id").single();
    expect(log.error).toBeNull();
    for (const [stage, c] of [["TWO_HOUR", 21], ["SIX_HOUR", 30]] as const) {
      const r = await db.from("cooling_readings").insert({ cooling_log_id: log.data!.id, stage, temperature_c: c });
      expect(r.error, `cooling reading ${stage}`).toBeNull();
    }

    // A spot count of a thousand times what was expected: grams typed for kilograms.
    const product = (await db.from("products").select("id").limit(1).single()).data!;
    const take = await db.from("stocktakes").insert({ kind: "SPOT", note: "T-ver" }).select("id").single();
    expect(take.error).toBeNull();
    // As the count screen does it: the line exists with what was expected, then the count is entered,
    // which is when the database stamps who counted and when (0091).
    const line = await db.from("stocktake_lines").insert({ stocktake_id: take.data!.id, product_id: product.id, expected_qty: 2.5, count_unit: "kg" })
      .select("id").single();
    expect(line.error).toBeNull();
    expect((await db.rpc("record_count", { p_line: line.data!.id, p_counted: 2500, p_base_version: 1 })).error).toBeNull();

    await page.goto("/verifier");
    await page.getByRole("button", { name: "Run the checks" }).click();
    await expect(page.getByText(/new flag/)).toBeVisible();
    await expect.poll(async () => (await db.from("verifier_flags").select("check_key")
      .in("record_id", [log.data!.id, line.data!.id])).data?.map((f) => f.check_key).sort()).toEqual(["COOLING_OUT_OF_ORDER", "COUNT_IMPLAUSIBLE"]);
  } finally {
    await setOff();
  }
});
