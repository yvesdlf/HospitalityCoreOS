import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// INV-005. Asked for on screen; the asker is not offered the approval (the
// database refuses it too, test 161); a changed amount is dated; a cancel
// needs a reason. Approval by a second person, sending and receiving are
// proved in test 161, because the demo has one login.

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

test("a transfer is asked for, its asker cannot approve it, and a change is kept", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  const org = (await db.from("organization_members").select("organization_id").limit(1).single()).data!.organization_id;

  async function place(code: string, name: string): Promise<string> {
    const found = (await db.from("locations").select("id").eq("code", code).maybeSingle()).data;
    if (found) return found.id;
    const made = await db.from("locations").insert({ org_id: org, code, name, kind: "STORE_ROOM" }).select("id").single();
    expect(made.error).toBeNull();
    return made.data!.id;
  }
  const main = await place("T-E2E-MAIN", "T-e2e main store");
  await place("T-E2E-SAT", "T-e2e satellite store");
  const product = (await db.from("products").select("id, name, stock_unit, total_unit, pack_unit").eq("status", "ACTIVE").order("name").limit(1).single()).data!;
  // The unit is whatever the screen will post in; the database refuses any
  // other for stock already at that place, so read it back from there.
  const unit = (await db.from("stock_movements").select("unit").eq("product_id", product.id).eq("location_id", main).limit(1).maybeSingle()).data?.unit;
  await page.goto("/inventory");
  await page.getByRole("tab", { name: "Transfers" }).click();
  await page.getByLabel("From", { exact: true }).selectOption({ label: "T-e2e main store" });
  if (!unit) {
    // First run: put stock there in the unit the screen uses.
    // The screen's rule: stock unit, else the pack's total unit, else the pack unit.
    const screenUnit = product.stock_unit ?? (product.total_unit || null) ?? product.pack_unit;
    expect((await db.from("stock_movements").insert({
      org_id: org, product_id: product.id, kind: "RECEIPT", quantity: 5, unit: screenUnit, unit_cost: 1, location_id: main,
    })).error).toBeNull();
    await page.reload();
    await page.getByRole("tab", { name: "Transfers" }).click();
    await page.getByLabel("From", { exact: true }).selectOption({ label: "T-e2e main store" });
  }
  const stockUnit = unit ?? (await db.from("stock_movements").select("unit").eq("product_id", product.id).eq("location_id", main).limit(1).single()).data!.unit;

  await page.getByLabel("Product held there").selectOption({ value: product.id });
  await page.getByLabel("To", { exact: true }).selectOption({ label: "T-e2e satellite store" });
  await page.getByLabel(/^Amount/).fill("2");
  const note = `T-e2e ${Date.now()}`;
  await page.getByLabel("Note", { exact: true }).fill(note);
  await page.getByRole("button", { name: "Request" }).click();

  const card = page.getByTestId("transfer").filter({ hasText: note });
  await expect(card).toContainText("Waiting for approval");
  await expect(card.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(card).toContainText("Somebody else approves your request.");

  await card.getByRole("button", { name: "Change amount" }).click();
  await card.getByLabel(/New amount/).fill("3");
  await card.getByLabel("Why").fill("one more case");
  await card.getByRole("button", { name: "Confirm" }).click();
  await expect(card).toContainText(`3 ${stockUnit}`);
  const id = (await db.from("stock_transfers").select("id").eq("note", note).single()).data!.id;
  const events = (await db.from("stock_transfer_events").select("old_qty, new_qty, note").eq("transfer_id", id).not("old_qty", "is", null)).data!;
  expect(events).toEqual([{ old_qty: 2, new_qty: 3, note: "one more case" }]);

  await card.getByRole("button", { name: "Cancel" }).click();
  await card.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("say why it is cancelled")).toBeVisible();
  await card.getByLabel("Why").fill("not needed after all");
  await card.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("transfer").filter({ hasText: note })).toHaveCount(0);
});
