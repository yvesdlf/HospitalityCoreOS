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
  it("leaves everybody else alone", () => {
    expect(decideMfaState("aal1", "aal1", false)).toBe("ok");
    expect(decideMfaState("aal1", "aal1", null)).toBe("ok");
  });
});
