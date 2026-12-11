import { describe, expect, it } from "vitest";
import { automaticChecksNotice, CONTACT_PLACEHOLDER, noticeNeedsContact } from "./automatic-checks";

const text = automaticChecksNotice();

describe("the automatic checks notice", () => {
  // Each line is a rule from docs/modules/ai-verifier/SPEC.md that staff are
  // promised. Deleting the promise from the notice turns its line red.
  it.each([
    ["no ranking of people", "no scores, rankings or league tables"],
    ["no automatic pay, rota or discipline", "No pay, rota or disciplinary decision is made by the checks"],
    ["a person decides every flag", "does not change your record and does not decide anything"],
    ["never trained on staff work", "never used to train the checking model"],
    ["photos stay on the device by default", "Photos stay on that device"],
    ["a decision can be looked at again", "looked at again by someone else"],
  ])("promises %s", (_label, phrase) => {
    expect(text).toContain(phrase);
  });

  it("names no country, because any venue may send it", () => {
    expect(text).not.toMatch(/Indonesia|Bahasa|UAE|Emirates|GDPR|Law \d|Regulation/i);
  });

  it("cannot be sent until someone is named to ask", () => {
    expect(noticeNeedsContact(text)).toBe(true);
    expect(noticeNeedsContact(text.replace(CONTACT_PLACEHOLDER, "the general manager"))).toBe(false);
  });
});
