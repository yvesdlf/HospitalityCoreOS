// PPL-002: a week of rota is copied, published, and a shift dragged to
// another day. Shifts come from a fixture and every write is caught; the
// rules, the copy and who is told are proved in test 189.
import { expect, test } from "@playwright/test";

test("a week is copied and published, and a shift dragged to another day", async ({ page }) => {
  const now = new Date();
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const day = (n: number) => new Date(monday.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  await page.route(/\/rest\/v1\/shifts\?/, async (route) => {
    if (route.request().method() === "PATCH") { moved = route.request().postDataJSON(); return route.fulfill({ status: 204, body: "" }); }
    return route.fulfill({ json: [{
      id: "s-1", employee_id: null, business_unit_id: null, job_role_id: null,
      starts_at: `${day(1)}T09:00:00.000Z`, ends_at: `${day(1)}T17:00:00.000Z`, break_minutes: 30, status: "DRAFT",
    }] });
  });
  let moved: Record<string, unknown> | null = null;
  let copied: Record<string, unknown> | null = null;
  let published: Record<string, unknown> | null = null;
  await page.route(/\/rest\/v1\/rpc\/copy_rota_week/, async (route) => { copied = route.request().postDataJSON(); await route.fulfill({ json: 1 }); });
  await page.route(/\/rest\/v1\/rpc\/publish_rota_week/, async (route) => {
    published = route.request().postDataJSON();
    await route.fulfill({ json: { published: 0, refused: [{ shift_id: "s-1", starts_at: `${day(1)}T09:00:00Z`, reason: "Uncertified Technician is not currently certified" }] } });
  });

  await page.goto("/people");
  await page.getByRole("tab", { name: /Rota/ }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Copy to next week" }).click();
  await expect(page.getByText("1 shift copied to next week as drafts")).toBeVisible();
  expect(copied).toMatchObject({ p_from: day(0), p_to: day(7) });

  await page.getByRole("button", { name: /Publish week \(1\)/ }).click();
  await expect(page.getByText("0 published, 1 held back")).toBeVisible();
  await expect(page.getByText(/not currently certified/)).toBeVisible();
  expect(published).toMatchObject({ p_week: day(0) });

  await page.getByRole("button", { name: /Open shift/ }).dragTo(page.getByTestId(`rota-day-${day(3)}`));
  await expect(page.getByText("Shift moved")).toBeVisible();
  expect(moved).toMatchObject({ starts_at: `${day(3)}T09:00:00.000Z`, ends_at: `${day(3)}T17:00:00.000Z` });
});
