import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;

/** RFC 6238, as an authenticator app computes it: no dependency for a dozen lines. */
function totp(secret: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const MAIL = process.env.E2E_MAIL_URL ?? "http://127.0.0.1:55324";

/**
 * Follows the confirmation link Supabase Auth emailed. Sign-up confirms its
 * address before it can sign in (yves, 2026-12-20); locally the mail is
 * caught by the stack's mail viewer, whose API this reads.
 */
async function confirmEmail(page: import("@playwright/test").Page, email: string) {
  let link: string | undefined;
  for (let i = 0; i < 20 && !link; i++) {
    const found = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    const id = found.messages?.[0]?.ID;
    if (id) link = ((await (await fetch(`${MAIL}/api/v1/message/${id}`)).json()).Text.match(/https?:\/\/\S+verify\S+/) ?? [])[0];
    if (!link) await page.waitForTimeout(500);
  }
  expect(link, "a confirmation email arrives").toBeTruthy();
  await page.goto(link!.replace(/&amp;/g, "&"));
}

// A throwaway owner, never the demo login: a factor left on demo@ would put
// every other test behind a code prompt.
test.use({ storageState: { cookies: [], origins: [] } });

test("an owner past the venue's deadline must set up a second step, and is asked for it at every sign-in", async ({ page }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  // It waits for the next 30-second code window once, on purpose.
  test.setTimeout(120_000);
  const email = `t-two-step-${Date.now()}@test.local`;
  const password = "t-two-step-password-1";
  const db = createClient(URL!, ANON!, { auth: { persistSession: false } });
  const signedUp = await db.auth.signUp({ email, password, options: { data: { organization_name: "T two-step kitchen" } } });
  expect(signedUp.error).toBeNull();
  // No session until the address is confirmed, and no way in either.
  expect(signedUp.data.session).toBeNull();
  expect((await db.auth.signInWithPassword({ email, password })).error?.code).toBe("email_not_confirmed");
  await confirmEmail(page, email);
  // The link signs the page in; wait for that to land before signing it out,
  // or the session is written back after the storage is cleared.
  await expect(page.getByRole("heading", { name: "Set up two-step sign-in" })).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => localStorage.clear());
  expect((await db.auth.signInWithPassword({ email, password })).error).toBeNull();
  const org = (await db.from("organizations").select("id").single()).data!;
  // Bringing the deadline forward is allowed; putting it back is not (0204).
  expect((await db.from("organizations").update({ mfa_required_from: new Date(Date.now() - 60_000).toISOString() }).eq("id", org.id)).error).toBeNull();
  // The rule is the database's: with a password alone this owner now changes nothing,
  // not even the deadline (the venue's row is no longer theirs to update).
  const putBack = await db.from("organizations").update({ mfa_required_from: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", org.id).select("id");
  expect(putBack.data).toEqual([]);
  const write = await db.from("business_units").insert({ org_id: org.id, code: "T2S", name: "T two-step bar" });
  expect(write.error?.message).toMatch(/row-level security|edit access|second step/);

  const signIn = async () => {
    await page.goto("/");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  };

  await signIn();
  await expect(page.getByRole("heading", { name: "Set up two-step sign-in" })).toBeVisible();
  await page.getByRole("button", { name: "Add an authenticator app" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("Code from your authenticator app").fill("000000");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("alert")).toContainText(/not right|invalid/i);
  await page.getByLabel("Code from your authenticator app").fill(totp(secret));
  await page.getByRole("button", { name: "Confirm" }).click();
  // Straight after the code, the offer of face or fingerprint; declined here,
  // taken in the test below.
  await expect(page.getByTestId("passkey-offer")).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "Set up two-step sign-in" })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

  // A password alone cannot reach the second step another way: a session at
  // the first step may not add a fresh authenticator app once one is verified.
  const pwOnly = createClient(URL!, ANON!, { auth: { persistSession: false } });
  expect((await pwOnly.auth.signInWithPassword({ email, password })).error).toBeNull();
  const sneaky = await pwOnly.auth.mfa.enroll({ factorType: "totp", friendlyName: "not mine" });
  expect(sneaky.error?.message ?? "enrolled").toMatch(/aal2|AAL2|assurance/i);

  // Next time, the password is not enough to get in.
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn();
  await expect(page.getByRole("heading", { name: "Confirm it's you" })).toBeVisible();
  // A new window, so the code is not the one just used.
  const wait = 30_000 - (Date.now() % 30_000) + 500;
  await page.waitForTimeout(wait);
  await page.getByLabel("Code from your authenticator app").fill(totp(secret));
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("heading", { name: "Confirm it's you" })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("a new member confirms their email, sets up a code at first sign-in, then signs in with face or fingerprint alone", async ({ page, context, browserName }) => {
  test.skip(!(URL && ANON) && !process.env.CI, "needs a local stack");
  test.skip(browserName !== "chromium", "the simulated fingerprint reader is a Chromium DevTools feature");
  test.setTimeout(120_000);
  // A simulated platform authenticator: what Touch ID, Face ID or Windows
  // Hello look like to the browser, with the face or finger always matching.
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true } });

  const email = `t-passkey-${Date.now()}@test.local`;
  const password = "t-passkey-password-1";
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/Follow it to confirm your address/)).toBeVisible();
  await confirmEmail(page, email);

  // First sign-in: the code is asked of a brand-new venue's owner at once,
  // not after the thirty-day deadline.
  await expect(page.getByRole("heading", { name: "Set up two-step sign-in" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Add an authenticator app" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("Code from your authenticator app").fill(totp(secret));
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.getByRole("button", { name: "Use face or fingerprint" }).click();
  await expect(page.getByTestId("passkey-offer")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 15_000 });

  // Next time: no email, no password, no code.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in with face or fingerprint" }).click();
  // The code screen has a Sign out button too, so the proof is the venue's
  // own dashboard, with no code asked for on the way.
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Confirm it's you" })).toHaveCount(0);
});
