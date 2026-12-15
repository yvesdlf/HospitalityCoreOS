import { describe, expect, it } from "vitest";
import { closeOutProblems, isHealthKind, nextStatuses, reportProblems, tellsAdministrators } from "./incidents";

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
    expect(nextStatuses("ACTIONED")).not.toContain("OPEN");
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
