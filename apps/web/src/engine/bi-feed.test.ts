import { describe, expect, it } from "vitest";
import { readFeedRequest, refusalStatus, rowsToCsv } from "./bi-feed";

const base = "http://x/functions/v1/bi-feed";

describe("readFeedRequest", () => {
  it("reads the dataset from the path and the dates from the query", () => {
    const r = readFeedRequest(`${base}/cost-of-goods?from=2026-01-01&to=2026-01-31&format=CSV`, "Bearer hcos_bi_abc");
    expect(r).toEqual({ ok: true, request: { key: "hcos_bi_abc", dataset: "cost_of_goods", from: "2026-01-01", to: "2026-01-31", format: "csv" } });
  });
  it("needs the key in the header and refuses it in the address", () => {
    expect(readFeedRequest(`${base}/sales?from=2026-01-01&to=2026-01-02`, null)).toMatchObject({ ok: false, status: 401 });
    expect(readFeedRequest(`${base}/sales?from=2026-01-01&to=2026-01-02&key=abc`, "Bearer abc")).toMatchObject({ ok: false, status: 400 });
  });
  it("needs both dates", () => {
    expect(readFeedRequest(`${base}/sales?from=2026-01-01`, "Bearer k")).toMatchObject({ ok: false, status: 400 });
  });
});

describe("refusalStatus", () => {
  it("answers a bad key 401 and a scope it lacks 403", () => {
    expect(refusalStatus("key revoked")).toBe(401);
    expect(refusalStatus("dataset not allowed for this key")).toBe(403);
    expect(refusalStatus("at most 366 days per call")).toBe(400);
  });
});

describe("rowsToCsv", () => {
  it("quotes what needs quoting and keeps a formula from running", () => {
    expect(rowsToCsv([{ a: "x,y", b: -12.5, c: "=SUM(A1)", d: null }]))
      .toBe('a,b,c,d\r\n"x,y",-12.5,\'=SUM(A1),\r\n');
  });
  it("gives nothing for no rows of an unknown shape, and the header for a known one", () => {
    expect(rowsToCsv([])).toBe("");
    expect(rowsToCsv([], "cost_of_goods")).toBe("on_date,business_unit_code,business_unit_name,used_cost,wasted_cost,total_cost,movements_with_no_cost\r\n");
  });
  it("puts the date first whatever order the keys came in", () => {
    expect(rowsToCsv([{ total_cost: 3, on_date: "2026-01-01" }], "COST_OF_GOODS").split("\r\n")[1]).toBe("2026-01-01,,,,,3,");
  });
});
