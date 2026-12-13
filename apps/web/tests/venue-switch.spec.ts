import { expect, test } from "@playwright/test";

// IAM-007. The demo login belongs to one venue, and only the database can add
// a membership, so the second venue is added to the membership list the app
// reads, and the switch itself is answered as the database would answer it.
// What is under test is the screen: that switching discards everything the
// page held about the venue before.
const SECOND = "00000000-0000-4000-8000-0000000a1007";

test("switching venue without signing out starts the page afresh", async ({ page }) => {
  await page.route("**/rest/v1/organization_members?*", async (route) => {
    const res = await route.fetch();
    const rows = await res.json();
    if (!Array.isArray(rows) || !route.request().url().includes("organizations")) return route.fulfill({ response: res });
    rows.push({ role: "OWNER", created_at: "2026-01-01T00:00:00Z", organizations: { id: SECOND, name: "Second Kitchen", slug: "second-kitchen" } });
    return route.fulfill({ response: res, json: rows });
  });
  await page.route("**/rest/v1/rpc/set_active_org", (route) => route.fulfill({ json: SECOND }));

  // A duplicated key here once left the old venue's page mounted beside the new one.
  const warnings: string[] = [];
  page.on("console", (m) => { if (m.type() === "warning" || m.type() === "error") warnings.push(m.text()); });
  await page.goto("/verifier");
  await page.getByRole("tab", { name: /Decided/ }).click();
  await expect(page.getByRole("tab", { name: /Decided/ })).toHaveAttribute("aria-selected", "true");

  const picker = page.getByLabel("Which venue you are working in");
  await picker.selectOption({ label: "Second Kitchen" });
  await expect(page.getByText("Now working in Second Kitchen")).toBeVisible();
  // Still signed in, on the same screen, with nothing carried over from before.
  await expect(page).toHaveURL(/\/verifier$/);
  await expect(page.getByRole("tab", { name: /To review/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Verifier", level: 1 })).toHaveCount(1);
  expect(warnings.filter((w) => /same key/.test(w))).toEqual([]);
});
