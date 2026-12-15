import { describe, expect, it } from "vitest";
import { auditVariance, type AuditLine } from "./asset-audit";

const line = (id: string, result: AuditLine["result"], over: Partial<AuditLine> = {}): AuditLine => ({
  id, assetId: `a-${id}`, label: id, expectedLocation: "Kitchen", foundLocation: null, result, note: null, ...over,
});

describe("the variance of an asset audit", () => {
  const v = auditVariance([
    line("slicer", "FOUND"),
    line("mixer", "FOUND_ELSEWHERE", { foundLocation: "Store" }),
    line("scale", "MISSING"),
    line("blender", null),
    { id: "bath", assetId: null, label: "Sous-vide bath", expectedLocation: null, foundLocation: "Kitchen", result: "UNREGISTERED", note: null },
  ]);

  it("counts each outcome, and the unregistered apart from the register", () =>
    expect(v).toMatchObject({ onRegister: 4, found: 1, foundElsewhere: 1, missing: 1, notChecked: 1, unregistered: 1 }));

  it("the share found is of what was checked, not of the register", () => expect(v.foundShare).toBe(66.7));

  it("says what to do about each exception, and nothing about the found or the unchecked", () =>
    expect(v.actions.map((a) => `${a.label}: ${a.action}`)).toEqual([
      "mixer: Moves to Store on the register when the audit is closed",
      "scale: Request its disposal as lost, or find it",
      "Sous-vide bath: Register it",
    ]));
});

it("nothing checked is no share at all, not 0 %", () =>
  expect(auditVariance([line("a", null), line("b", null)]).foundShare).toBeNull());

it("an unchecked line is not counted missing", () =>
  expect(auditVariance([line("a", null)]).missing).toBe(0));
