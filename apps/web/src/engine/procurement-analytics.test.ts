import { describe, it, expect } from "vitest";
import {
  spendBreakdown, paymentProposal,
  spendBySupplier, invoiceAgeing, matchRate, approvalCycleTime, deliveryPerformance,
  type OrderSummary, type InvoiceSummary,
} from "./procurement-analytics";

const order = (over: Partial<OrderSummary> = {}): OrderSummary => ({
  id: "o1", reference: "PO-1", supplierId: "s1", supplierName: "Acme",
  businessUnitId: "cc1", status: "ORDERED", orderedOn: "2026-01-05",
  expectedOn: "2026-01-10", totalAmount: "1000000", ...over,
});

const invoice = (over: Partial<InvoiceSummary> = {}): InvoiceSummary => ({
  id: "i1", supplierId: "s1", supplierName: "Acme", invoiceDate: "2026-01-05",
  dueDate: "2026-02-04", totalAmount: "1000000", status: "MATCHING",
  exceptionCount: 0, ...over,
});

describe("spend by supplier", () => {
  it("groups and shares out the total", () => {
    const out = spendBySupplier([
      order({ supplierId: "a", supplierName: "A", totalAmount: "750000" }),
      order({ supplierId: "b", supplierName: "B", totalAmount: "250000" }),
    ]);
    expect(out[0].supplierName).toBe("A");
    expect(out[0].sharePercent).toBeCloseTo(75, 5);
  });

  it("ignores drafts and cancellations", () => {
    // Money that was never committed is not spend.
    const out = spendBySupplier([
      order({ totalAmount: "100" }),
      order({ status: "DRAFT", totalAmount: "999999" }),
      order({ status: "CANCELLED", totalAmount: "999999" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].committed).toBe("100.00");
  });

  it("returns nothing rather than dividing by zero", () => {
    expect(spendBySupplier([])).toEqual([]);
  });
});

describe("invoice ageing", () => {
  const today = new Date("2026-03-01T00:00:00Z");

  it("buckets by how late, not by an average", () => {
    const out = invoiceAgeing([
      invoice({ dueDate: "2026-04-01" }),
      invoice({ dueDate: "2026-02-20" }),
      invoice({ dueDate: "2026-01-10" }),
      invoice({ dueDate: "2025-11-01" }),
    ], today);
    expect(out.map((b) => b.count)).toEqual([1, 1, 1, 1]);
  });

  it("leaves out what is already paid", () => {
    const out = invoiceAgeing([invoice({ status: "PAID", dueDate: "2025-01-01" })], today);
    expect(out.every((b) => b.count === 0)).toBe(true);
  });

  it("treats an invoice with no due date as not yet due", () => {
    const out = invoiceAgeing([invoice({ dueDate: null })], today);
    expect(out[0].count).toBe(1);
  });
});

describe("match rate", () => {
  it("reports what went through untouched and what is held", () => {
    const r = matchRate([invoice(), invoice({ exceptionCount: 2 }), invoice()]);
    expect(r.clean).toBe(2);
    expect(r.held).toBe(1);
    expect(r.straightThroughPercent).toBeCloseTo(66.67, 1);
    expect(r.valueHeld).toBe("1000000.00");
  });

  it("is zero rather than NaN with no invoices", () => {
    expect(matchRate([]).straightThroughPercent).toBe(0);
  });
});

describe("approval cycle time", () => {
  it("uses the median so one holiday does not distort it", () => {
    const out = approvalCycleTime([
      { submittedAt: "2026-01-01T00:00:00Z", approvedAt: "2026-01-02T00:00:00Z" },
      { submittedAt: "2026-01-01T00:00:00Z", approvedAt: "2026-01-02T00:00:00Z" },
      { submittedAt: "2026-01-01T00:00:00Z", approvedAt: "2026-01-15T00:00:00Z" },
    ]);
    expect(out.medianDays).toBe(1);
    expect(out.count).toBe(3);
  });

  it("ignores anything not yet approved", () => {
    expect(approvalCycleTime([{ submittedAt: "2026-01-01T00:00:00Z", approvedAt: null }]).medianDays)
      .toBeNull();
  });
});

describe("delivery performance", () => {
  it("scores only orders that had an expected date", () => {
    // Scoring undated orders would flatter the number.
    const out = deliveryPerformance([
      { ...order({ supplierName: "A" }), receivedOn: "2026-01-09" },
      { ...order({ supplierName: "A", expectedOn: null }), receivedOn: "2026-01-30" },
    ]);
    expect(out[0].ordersScored).toBe(1);
    expect(out[0].onTimePercent).toBe(100);
  });

  it("counts a delivery on the expected day as on time", () => {
    const out = deliveryPerformance([
      { ...order(), receivedOn: "2026-01-10" },
    ]);
    expect(out[0].onTime).toBe(1);
  });

  it("puts the worst performer first", () => {
    const out = deliveryPerformance([
      { ...order({ supplierName: "Good" }), receivedOn: "2026-01-09" },
      { ...order({ supplierName: "Late" }), receivedOn: "2026-01-20" },
    ]);
    expect(out[0].supplierName).toBe("Late");
  });
});

// ── Contract price checking, which lives in invoice matching ────────────────

import { matchInvoice } from "./invoice-matching";

describe("invoice against contract", () => {
  const base = {
    invoiceNumber: "INV-1",
    supplierId: "s1",
    orderLines: [{
      id: "ol1", description: "Pancetta", quantity: 10,
      unitPrice: "700000", quantityReceived: 10,
    }],
    existingInvoiceNumbers: [],
  };

  it("catches a price above contract even when it agrees with the order", () => {
    /*
     * The case contracts exist for. The order was raised at 700.000, the
     * invoice agrees with it, and both are above the 500.000 that was agreed.
     * Only the contract catches this.
     */
    const ex = matchInvoice({
      ...base,
      invoiceLines: [{
        lineNumber: 1, purchaseOrderLineId: "ol1", description: "Pancetta",
        quantity: 10, unitPrice: "700000", lineTotal: "7000000",
        contractPrice: "500000",
      }],
      invoiceTotal: "7000000",
    });
    expect(ex.some((e) => e.kind === "PRICE_ABOVE_ORDER")).toBe(false);
    const c = ex.find((e) => e.kind === "PRICE_ABOVE_CONTRACT");
    expect(c).toBeTruthy();
    expect(c!.variance).toBe("2000000.00");
  });

  it("says nothing when the charge is at or under the contract", () => {
    const ex = matchInvoice({
      ...base,
      invoiceLines: [{
        lineNumber: 1, purchaseOrderLineId: "ol1", description: "Pancetta",
        quantity: 10, unitPrice: "500000", lineTotal: "5000000",
        contractPrice: "500000",
      }],
      invoiceTotal: "5000000",
    });
    expect(ex.some((e) => e.kind === "PRICE_ABOVE_CONTRACT")).toBe(false);
  });

  it("says nothing when no contract covers the line", () => {
    // Most lines. An absent contract is not a finding.
    const ex = matchInvoice({
      ...base,
      invoiceLines: [{
        lineNumber: 1, purchaseOrderLineId: "ol1", description: "Pancetta",
        quantity: 10, unitPrice: "700000", lineTotal: "7000000",
        contractPrice: null,
      }],
      invoiceTotal: "7000000",
    });
    expect(ex.some((e) => e.kind === "PRICE_ABOVE_CONTRACT")).toBe(false);
  });
});

describe("spend by category and product (PUR-009)", () => {
  const line = (o: Partial<import("./procurement-analytics").SpendLine>) => ({
    status: "ORDERED", supplierName: "A", productId: null, productName: null, category: null, description: "x", lineTotal: "0", ...o,
  });
  const lines = [
    line({ productId: "p1", productName: "Lemons", category: "Produce", lineTotal: "120.10" }),
    line({ productId: "p1", productName: "Lemons", category: "Produce", lineTotal: "0.20" }),
    line({ productId: "p2", productName: "Sea bass", category: "Fish", lineTotal: "176.00" }),
    line({ description: "Delivery charge", lineTotal: "15.00" }),
    line({ productId: "p3", productName: "Turbot", category: "Fish", lineTotal: "999", status: "CANCELLED" }),
  ];
  it("groups by category, biggest first, in decimal", () => {
    expect(spendBreakdown(lines, "category").map((g) => [g.label, g.amount, g.lines]))
      .toEqual([["Fish", "176.00", 1], ["Produce", "120.30", 2], ["Uncategorised", "15.00", 1]]);
  });
  it("groups by product, a line without one by its description", () => {
    expect(spendBreakdown(lines, "product").map((g) => g.label)).toEqual(["Sea bass", "Lemons", "Delivery charge"]);
  });
  it("leaves out cancelled orders, and the shares add up to the whole", () => {
    const g = spendBreakdown(lines, "category");
    expect(g.some((x) => x.amount === "999.00")).toBe(false);
    expect(g.reduce((n, x) => n + x.sharePercent, 0)).toBeCloseTo(100, 6);
  });
});

describe("the weekly payment proposal (PUR-008)", () => {
  const inv = (id: string, supplierName: string, dueDate: string | null, totalAmount: string, status = "APPROVED_FOR_PAYMENT") =>
    ({ id, supplierName, dueDate, totalAmount, status });
  // Wednesday 16 December 2026: the run covers up to Sunday 27 December.
  const today = "2026-12-16";
  const list = [
    inv("a", "Fishmonger", "2026-12-01", "100.10"),
    inv("b", "Fishmonger", "2026-12-27", "0.20"),
    inv("c", "Greengrocer", "2026-12-28", "50.00"),
    inv("d", "Greengrocer", null, "12.00"),
    inv("e", "Butcher", "2026-12-20", "80.00", "DISPUTED"),
    inv("f", "Butcher", "2026-12-20", "70.00", "PAID"),
  ];
  it("pays what is approved and due by the Sunday after next, overdue included", () => {
    const p = paymentProposal(list, today);
    expect(p.runUntil).toBe("2026-12-27");
    expect(p.bySupplier.map((s) => [s.supplierName, s.amount, s.invoices.map((i) => i.id)]))
      .toEqual([["Fishmonger", "100.30", ["a", "b"]], ["Greengrocer", "12.00", ["d"]]]);
    expect(p.total).toBe("112.30");
  });
  it("lists a disputed invoice as held, never as proposed", () => {
    const p = paymentProposal(list, today);
    expect(p.held.map((i) => i.id)).toEqual(["e"]);
    expect(p.bySupplier.some((s) => s.supplierName === "Butcher")).toBe(false);
  });
  it("on a Sunday still reaches the Sunday after", () => {
    expect(paymentProposal([], "2026-12-20").runUntil).toBe("2026-12-27");
  });
});
