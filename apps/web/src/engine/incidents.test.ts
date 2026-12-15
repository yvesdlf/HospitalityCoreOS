import { describe, expect, it } from "vitest";
import { closeOutProblems, isHealthKind, mayDecideClose, nextStatuses, reportProblems, tellsAdministrators } from "./incidents";

describe("reporting an incident", () => {
  it("needs a line saying what happened", () => {
    expect(reportProblems({ kind: "OTHER", summary: "  ", allergens: [] })).toHaveLength(1);
    expect(reportProblems({ kind: "OTHER", summary: "Glass broken at the bar", allergens: [] })).toEqual([]);
  });
  it("an allergen incident names its allergen", () => {
    expect(reportProblems({ kind: "ALLERGEN", summary: "Guest reacted", allergens: [] }))
      .toEqual(["An allergen incident has to say which allergen."]);
    expect(reportProblems({ kind: "ALLERGEN", summary: "Guest reacted", allergens: ["PEANUTS"] })).toEqual([]);
  });
});

describe("closing one", () => {
  it("needs an owner and what was done, and says which is missing", () => {
    expect(closeOutProblems({ actionTaken: null, ownerEmployeeId: null })).toHaveLength(2);
    expect(closeOutProblems({ actionTaken: " ", ownerEmployeeId: "e1" })).toEqual(["Say what was done."]);
    expect(closeOutProblems({ actionTaken: "Retrained the section", ownerEmployeeId: "e1" })).toEqual([]);
  });
  it("is the end: a closed or withdrawn incident moves nowhere", () => {
    expect(nextStatuses("CLOSED")).toEqual([]);
    expect(nextStatuses("WITHDRAWN")).toEqual([]);
  });
  it("is never a plain status change: it is asked for and decided", () => {
    for (const s of ["OPEN", "INVESTIGATING", "ACTIONED"] as const) expect(nextStatuses(s)).not.toContain("CLOSED");
  });
  it("is decided by neither the person who asked nor the owner", () => {
    const i = { status: "ACTIONED" as const, closeRequestedByEmail: "Cook@venue.test", ownerUserId: "u-owner" };
    expect(mayDecideClose(i, { email: "cook@venue.test", userId: "u-cook" })).toBe(false);
    expect(mayDecideClose(i, { email: "boss@venue.test", userId: "u-owner" })).toBe(false);
    expect(mayDecideClose(i, { email: "boss@venue.test", userId: "u-boss" })).toBe(true);
    expect(mayDecideClose({ ...i, status: "INVESTIGATING" }, { email: "boss@venue.test", userId: "u-boss" })).toBe(false);
  });
});

describe("who hears", () => {
  it("health kinds are People's, and serious ones tell administrators", () => {
    expect(isHealthKind("INJURY")).toBe(true);
    expect(isHealthKind("ALLERGEN")).toBe(false);
    expect(tellsAdministrators("SERIOUS")).toBe(true);
    expect(tellsAdministrators("MODERATE")).toBe(false);
  });
});
