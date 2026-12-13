import { describe, expect, it } from "vitest";
import { auditCsvRows, auditDateBounds, likePattern, neutraliseFormula, type AuditRow } from "./audit-search";

describe("audit search — AUD-005", () => {
  it("includes the whole of the last day, and refuses dates the wrong way round", () => {
    const b = auditDateBounds("2026-12-01", "2026-12-13");
    expect(b.gte).toBe(new Date(2026, 11, 1).toISOString());
    expect(b.lt).toBe(new Date(2026, 11, 14).toISOString());
    expect(auditDateBounds(undefined, undefined)).toEqual({});
    expect(() => auditDateBounds("2026-12-20", "2026-12-01")).toThrow(RangeError);
    expect(() => auditDateBounds("13/12/2026")).toThrow(RangeError);
  });

  it("treats % and _ typed into the person box as letters", () => {
    expect(likePattern(" chef_1%")).toBe("%chef\\_1\\%%");
  });

  it("makes a typed formula into text, and leaves ordinary values alone", () => {
    expect(neutraliseFormula('=HYPERLINK("http://x")')).toBe(`'=HYPERLINK("http://x")`);
    expect(neutraliseFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutraliseFormula("Lamb shank")).toBe("Lamb shank");
  });

  it("spells out a withheld value and a missing sign-in, and keeps a real empty empty", () => {
    const base: AuditRow = { changedAt: "2026-12-13T01:00:00Z", tableName: "employee_private", recordId: "e1",
      action: "UPDATE", fieldName: "bank_account", oldValue: null, newValue: null, valuesWithheld: true, changedByEmail: null };
    const rows = auditCsvRows([
      base,
      { ...base, tableName: "products", fieldName: "brand", oldValue: "", newValue: "=1+1", valuesWithheld: false, changedByEmail: "+chef@x" },
      { ...base, action: "DELETE", fieldName: null, valuesWithheld: false },
    ], (t) => t.toUpperCase(), (_t, f) => `«${f}»`);
    expect(rows[0].slice(3)).toEqual(["Changed", "«bank_account»", "(not recorded)", "(not recorded)", "(no sign-in recorded)"]);
    expect(rows[1].slice(5)).toEqual(["", "'=1+1", "'+chef@x"]);
    expect(rows[2].slice(3, 7)).toEqual(["Deleted", "", "", ""]);
  });
});
