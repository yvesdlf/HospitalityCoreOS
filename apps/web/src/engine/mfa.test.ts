import { describe, expect, it } from "vitest";
import { decideMfaState } from "./mfa";

describe("decideMfaState", () => {
  it("lets a session that took the second step in", () => {
    expect(decideMfaState("aal2", "aal2", false)).toBe("ok");
    expect(decideMfaState("aal2", "aal2", null)).toBe("ok");
  });
  it("asks for the code again once the device's last one is thirty days old", () => {
    expect(decideMfaState("aal2", "aal2", true)).toBe("challenge");
  });
  it("asks for the code before anything else when a factor exists", () => {
    expect(decideMfaState("aal1", "aal2", true)).toBe("challenge");
    expect(decideMfaState("aal1", "aal2", false)).toBe("challenge");
  });
  it("sends an owner or admin with no factor to set one up once required", () => {
    expect(decideMfaState("aal1", "aal1", true)).toBe("enrol");
  });
  it("asks every member to set one up at their first sign-in, before any deadline", () => {
    expect(decideMfaState("aal1", "aal1", false, { member: true })).toBe("enrol");
  });
  it("lets a passkey the database counts stand in for the code", () => {
    expect(decideMfaState("aal1", "aal2", false, { usedPasskey: true, member: true })).toBe("ok");
  });
  it("asks for the code after a passkey the database does not count", () => {
    expect(decideMfaState("aal1", "aal2", true, { usedPasskey: true, member: true })).toBe("challenge");
  });
  it("leaves somebody who is not a member alone", () => {
    expect(decideMfaState("aal1", "aal1", false)).toBe("ok");
    expect(decideMfaState("aal1", "aal1", null)).toBe("ok");
  });
});
