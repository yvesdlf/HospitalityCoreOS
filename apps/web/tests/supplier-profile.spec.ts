import { expect, test } from "@playwright/test";

// SUP-001: a supplier opens onto a profile with contacts, terms and documents.
// Contacts and documents are served from fixtures, and the new contact is
// caught on its way out, so the demo data is untouched.
test("a supplier's profile lists contacts and documents and adds a contact", async ({ page }) => {
  let posted: any = null;
  await page.route(/\/rest\/v1\/supplier_contacts/, async (route) => {
    if (route.request().method() === "POST") {
      posted = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { id: "new", ...posted } });
    }
    return route.fulfill({ json: [
      { id: "c1", supplier_id: "x", name: "Ana", role: "Sales rep", email: "ana@fish.test", phone: null, is_primary: true },
    ] });
  });

  await page.goto("/suppliers");
  await page.getByRole("tab", { name: "Profiles" }).click();
  const first = page.getByTestId("supplier-record").first().getByRole("link");
  await expect(first).toBeVisible({ timeout: 15_000 });
  const name = (await first.innerText()).trim();
  const href = await first.getAttribute("href");
  const id = href!.split("/").pop()!;

  await page.route(/\/rest\/v1\/supplier_certificates/, (route) => route.fulfill({ json: [
    { id: "d1", supplier_id: id, kind: "HACCP certificate", reference: "H-1", issued_on: "2020-01-01", expires_on: "2021-01-01" },
    { id: "d2", supplier_id: id, kind: "Halal certificate", reference: null, issued_on: null, expires_on: null },
  ] }));
  await first.click();
  await expect(page.getByRole("heading", { name })).toBeVisible();

  await expect(page.getByTestId("supplier-contact")).toContainText("Primary");
  const docs = page.getByTestId("supplier-document");
  await expect(docs.filter({ hasText: "HACCP" })).toContainText("Expired");
  await expect(docs.filter({ hasText: "Halal" })).toContainText("No expiry date recorded");

  await page.getByLabel("Contact name").fill("Budi");
  await page.getByLabel("Contact role").fill("Accounts");
  await page.getByLabel("Contact phone").fill("+62 21 555");
  await page.getByRole("button", { name: "Add contact" }).click();
  await expect.poll(() => posted).not.toBeNull();
  expect(posted).toMatchObject({ supplier_id: id, name: "Budi", role: "Accounts", phone: "+62 21 555", is_primary: false });
});
