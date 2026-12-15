import { expect, test, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// PLT-007 / INV-002. A count typed with no connection is kept on the device,
// survives a reload, goes when the connection comes back, and never lands on
// top of a figure somebody else entered meanwhile without asking.

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const EMAIL = process.env.CCOS_EMAIL ?? "demo@culinarycore.local";
const PASSWORD = process.env.CCOS_PASSWORD ?? "demo-password-123";

async function signedIn(): Promise<SupabaseClient> {
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await db.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })).error).toBeNull();
  return db;
}

async function openCount(db: SupabaseClient, mode: "BLIND" | "GUIDED") {
  const ref = `T-off-${mode}-${Date.now()}`;
  const take = await db.from("stocktakes").insert({ kind: "SPOT", count_mode: mode, reference: ref }).select("id").single();
  expect(take.error).toBeNull();
  expect((await db.rpc("open_stocktake", { p_stocktake: take.data!.id })).error).toBeNull();
  const line = (await db.from("stocktake_variance").select("stocktake_line_id, product_name, expected_qty, version")
    .eq("stocktake_id", take.data!.id).order("product_name").limit(1).single()).data!;
  return { id: take.data!.id as string, ref, line };
}

async function cancel(db: SupabaseClient, id: string) {
  await db.from("stocktakes").update({ status: "CANCELLED", cancelled_reason: "browser test" }).eq("id", id);
}

async function showCount(page: Page, ref: string) {
  await page.goto("/stocktake");
  await page.getByRole("navigation", { name: "Counts" }).getByRole("button", { name: new RegExp(ref) }).click();
  await expect(page.getByText("Count sheet")).toBeVisible();
}

test("a count typed with no connection is kept, survives a reload, and is sent when the connection returns", async ({ page, context }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = await signedIn();
  const { id, ref, line } = await openCount(db, "BLIND");
  try {
    await showCount(page, ref);
    const box = page.getByLabel(new RegExp(`^Counted ${line.product_name},`));
    // The sheet has to have arrived before the connection goes, or there is
    // nothing on the device to count against.
    await expect(box).toBeVisible();

    // The connection drops in the cold room.
    await context.setOffline(true);
    await box.fill("7");
    await box.press("Enter");
    await expect(page.getByTestId("pending-counts")).toContainText("1 count is on this device and not sent yet");
    await expect(page.getByTestId("not-sent")).toBeVisible();

    // A reload needs the app itself, which comes from the network until the
    // iOS shell bundles it (PLT-008), so the request is what fails here.
    // The connection returning would send it at once, so the request is
    // made to fail first.
    await page.route("**/rest/v1/rpc/record_count", (r) => r.abort("internetdisconnected"));
    await context.setOffline(false);
    await page.reload();
    await page.getByRole("navigation", { name: "Counts" }).getByRole("button", { name: new RegExp(ref) }).click();
    await expect(page.getByTestId("pending-counts")).toContainText("1 count is on this device");
    await expect(box).toHaveValue("7");
    expect((await db.from("stocktake_lines").select("counted_qty").eq("id", line.stocktake_line_id).single()).data!.counted_qty).toBeNull();

    await page.unroute("**/rest/v1/rpc/record_count");
    await page.getByRole("button", { name: "Send now" }).click();
    await expect(page.getByTestId("pending-counts")).toHaveCount(0);
    await expect.poll(async () => Number((await db.from("stocktake_lines").select("counted_qty").eq("id", line.stocktake_line_id).single()).data!.counted_qty)).toBe(7);
  } finally {
    await page.unroute("**/rest/v1/rpc/record_count").catch(() => undefined);
    await cancel(db, id);
  }
});

test("a count sent after somebody else counted the same shelf asks which is right, and overwrites nothing", async ({ page, context }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = await signedIn();
  const { id, ref, line } = await openCount(db, "BLIND");
  try {
    await showCount(page, ref);
    const box = page.getByLabel(new RegExp(`^Counted ${line.product_name},`));
    // The sheet has to have arrived before the connection goes, or there is
    // nothing on the device to count against.
    await expect(box).toBeVisible();
    await context.setOffline(true);
    await box.fill("7");
    await box.press("Enter");
    await expect(page.getByTestId("pending-counts")).toBeVisible();

    // Meanwhile, on another tablet with a signal.
    expect((await db.rpc("record_count", { p_line: line.stocktake_line_id, p_counted: 5, p_base_version: line.version })).data.status).toBe("SAVED");

    await context.setOffline(false);
    const conflict = page.getByTestId("count-conflict");
    await expect(conflict).toContainText(/as\s+5/);
    await expect(conflict).toContainText(/Yours is\s+7/);
    expect(Number((await db.from("stocktake_lines").select("counted_qty").eq("id", line.stocktake_line_id).single()).data!.counted_qty)).toBe(5);

    // The notice holds a figure somebody counted, so it survives a reload.
    await page.reload();
    await page.getByRole("navigation", { name: "Counts" }).getByRole("button", { name: new RegExp(ref) }).click();
    await page.getByTestId("count-conflict").getByRole("button", { name: /Use mine/ }).click();
    await expect(page.getByTestId("count-conflict")).toHaveCount(0);
    await expect.poll(async () => Number((await db.from("stocktake_lines").select("counted_qty").eq("id", line.stocktake_line_id).single()).data!.counted_qty)).toBe(7);
  } finally {
    await context.setOffline(false);
    await cancel(db, id);
  }
});

test("a guided count shows what the books expect while counting, and a blind one does not", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  const db = await signedIn();
  const blind = await openCount(db, "BLIND");
  const guided = await openCount(db, "GUIDED");
  try {
    await showCount(page, blind.ref);
    await expect(page.getByRole("columnheader", { name: "Expected" })).toHaveCount(0);
    await expect(page.getByTestId("guided-notice")).toHaveCount(0);
    await showCount(page, guided.ref);
    await expect(page.getByRole("columnheader", { name: "Expected" })).toBeVisible();
    await expect(page.getByTestId("guided-notice")).toBeVisible();
  } finally {
    await cancel(db, blind.id);
    await cancel(db, guided.id);
  }
});
