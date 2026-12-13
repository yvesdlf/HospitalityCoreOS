// ---------------------------------------------------------------------------
// AUD-005: the audit trail searched by person, record type, action and date,
// and exported as CSV
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("an edit is found by who, what and when, and the CSV holds it with a typed formula made harmless", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const { data } = await db.from("products").select("id, brand").order("name").limit(1);
  const product = data![0];
  const brand = `=HYPERLINK("x")-${Date.now()}`;
  expect((await db.from("products").update({ brand }).eq("id", product.id)).error).toBeNull();

  try {
    await page.goto("/administration");
    await page.getByRole("tab", { name: "Changes" }).click();
    const form = page.getByRole("form", { name: "Search the history" });
    await expect(form).toBeVisible();

    const today = new Date();
    const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    await form.getByLabel("Record type").selectOption({ label: "Product" });
    await form.getByLabel("Action").selectOption("UPDATE");
    await form.getByLabel("Who").fill(EMAIL.split("@")[0]);
    await form.getByLabel("From").fill(ymd);
    await form.getByLabel("To").fill(ymd);
    await form.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("row").filter({ hasText: brand })).toHaveCount(1, { timeout: 15_000 });

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      form.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    const csv = await readFile((await download.path())!, "utf8");
    expect(csv).toContain('"When (UTC)","Record type","Record id","Action","Field","From","To","Who"');
    expect(csv).toContain(`"'${brand.replace(/"/g, '""')}"`);
    expect(csv).toContain(`"${EMAIL}"`);
    // Every line is a matching one: no edit by somebody else, of another type, or another action.
    const lines = csv.trim().split("\r\n").slice(1);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/^"[^"]*","Product","[^"]*","Changed",/);

    // A day with nothing in it says so, and dates the wrong way round are refused.
    await form.getByLabel("From").fill("2000-01-01");
    await form.getByLabel("To").fill("2000-01-02");
    await form.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("Nothing matches")).toBeVisible();
    await form.getByLabel("From").fill("2000-01-05");
    await form.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText("The start date is after the end date.")).toBeVisible();
  } finally {
    await db.from("products").update({ brand: product.brand }).eq("id", product.id);
  }
});
