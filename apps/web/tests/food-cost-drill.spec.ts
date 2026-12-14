import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

// INV-006: a variance row opens onto the movements it was built from.
test("a variance figure opens onto the sales and counts behind it", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const name = `T-drill ${Date.now()}`;
  const product = await db.from("products")
    .insert({ name, category: "Dry", pack_unit: "kg", status: "ACTIVE", gross_unit: "g", stock_unit: "g" })
    .select("id").single();
  expect(product.error).toBeNull();
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const moves = await db.from("stock_movements").insert([
    { product_id: product.data!.id, kind: "RECEIPT", quantity: 2000, unit: "g", occurred_at: day(3) },
    { product_id: product.data!.id, kind: "USAGE", reason: "sales", quantity: -600, unit: "g", occurred_at: day(2) },
    { product_id: product.data!.id, kind: "COUNT", quantity: -150, unit: "g", occurred_at: day(1) },
  ]);
  expect(moves.error).toBeNull();

  await page.goto("/food-cost");
  const toggle = page.getByRole("button", { name });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const evidence = page.getByRole("table", { name: "Movements behind this figure" });
  // The receipt is not evidence for either figure, so it is not listed.
  await expect(evidence.locator("tbody tr")).toHaveCount(2);
  await expect(evidence).toContainText("Count correction");
  await expect(evidence).toContainText("Sold, by recipe");
  // On hand after the count: 2000 − 600 − 150.
  await expect(evidence.locator("tbody tr").first()).toContainText("1250");
});
