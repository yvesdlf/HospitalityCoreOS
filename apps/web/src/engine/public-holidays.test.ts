import { describe, expect, it } from "vitest";
import { leaveDaysBetween, planHolidayImport } from "./public-holidays";

describe("planHolidayImport", () => {
  it("adds new days, skips known ones, and says why a line will not import", () => {
    const plan = planHolidayImport(
      "date,name,closed\n2027-03-08,Nyepi,yes\n2027-12-25,Christmas Day,\n2027-02-30,Bad,no\n2027-05-01,,no\n2027-06-01,X,maybe\n2027-03-08,nyepi,yes\n2027-01-01,New Year,no",
      [{ holidayOn: "2027-01-01", name: "New Year" }],
    );
    expect(plan.add.map((r) => [r.holidayOn, r.closed])).toEqual([["2027-03-08", true], ["2027-12-25", false]]);
    expect(plan.already.map((r) => r.line)).toEqual([8]);
    expect(plan.rejected).toEqual([
      { line: 4, reason: '"2027-02-30" is not a date (YYYY-MM-DD)' },
      { line: 5, reason: "no name" },
      { line: 6, reason: 'closed is "maybe"; use yes or no' },
      { line: 7, reason: "repeats an earlier line" },
    ]);
  });

  it("rejects a month that does not exist rather than failing the whole file", () => {
    expect(planHolidayImport("2027-13-01,Bad,no\n2027-08-17,Independence Day,yes", []).rejected).toEqual([
      { line: 1, reason: '"2027-13-01" is not a date (YYYY-MM-DD)' },
    ]);
  });

  it("reads a file without a header from the first line", () => {
    expect(planHolidayImport("2027-08-17,Independence Day,yes", []).add).toHaveLength(1);
  });
});

describe("leaveDaysBetween", () => {
  const hol = [
    { holidayOn: "2027-03-08", closed: true },
    { holidayOn: "2027-03-10", closed: false },
  ];
  it("does not take a closed holiday from leave", () => {
    expect(leaveDaysBetween("2027-03-07", "2027-03-11", hol)).toEqual({ days: 4, closedHolidays: ["2027-03-08"], tradingHolidays: ["2027-03-10"] });
  });
  it("counts a holiday the venue trades through", () => {
    expect(leaveDaysBetween("2027-03-10", "2027-03-10", hol).days).toBe(1);
  });
  it("is zero for an end before the start", () => {
    expect(leaveDaysBetween("2027-03-10", "2027-03-09", hol).days).toBe(0);
  });
});
