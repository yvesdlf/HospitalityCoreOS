// ---------------------------------------------------------------------------
// HAC-004: the recorder of a HACCP record does not countersign it (0184)
// ---------------------------------------------------------------------------
// Route-intercepted: the demo database holds no HACCP records, and a test
// that wrote some would leave them there for every later run, since a
// record cannot be deleted. The refusal itself is the database's, proved
// in 121; this checks the screen says so before anybody tries.
// ---------------------------------------------------------------------------
import { test, expect } from "@playwright/test";

const ME = "demo@culinarycore.local";

test("a record you made waits for somebody else; one somebody else made you can countersign", async ({ page }) => {
  let patched: string | null = null;
  await page.route(/\/rest\/v1\/haccp_records\?/, async (route) => {
    const req = route.request();
    if (req.method() === "PATCH") {
      patched = new URL(req.url()).searchParams.get("id");
      return route.fulfill({ status: 200, json: [{ id: "r-theirs" }] });
    }
    const response = await route.fetch();
    const row = (id: string, by: string) => ({
      id, form_id: "f", covers_date: "2026-12-11", shift: null, location: null,
      breach: true, breach_detail: `T-${id}`, corrective_action: "T-redone",
      completed_by_email: by, verified_by_email: null,
    });
    await route.fulfill({ response, json: [row("r-mine", ME), row("r-theirs", "chef@culinarycore.local")] });
  });
  await page.goto("/hygiene");
  await page.getByRole("tab", { name: /Records/ }).click({ timeout: 15_000 });
  const mine = page.getByRole("row").filter({ hasText: "T-r-mine" });
  const theirs = page.getByRole("row").filter({ hasText: "T-r-theirs" });
  await expect(mine.getByTestId("needs-countersign")).toBeVisible();
  await expect(mine.getByRole("button", { name: "Verify" })).toHaveCount(0);
  await theirs.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("Countersigned")).toBeVisible();
  await expect.poll(() => patched).toBe("eq.r-theirs");
});
