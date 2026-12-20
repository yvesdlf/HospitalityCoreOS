import { describe, expect, it } from "vitest";
import { setupSteps, type SetupFacts } from "./setup-steps";

const fresh: SetupFacts = {
  venueName: "New venue", currency: "EUR", nutritionReference: "EU_FIC", unitCount: 4,
  kitchenApproverEmail: null, memberCount: 1, pendingInvites: 0, productCount: 0, recipeCount: 0,
};

describe("first-run set-up steps", () => {
  it("starts with nothing done for a venue that has just signed up", () => {
    expect(setupSteps(fresh, new Set()).filter((s) => s.done)).toEqual([]);
  });

  it("takes what the database knows from the database, not from a tick", () => {
    const s = setupSteps(fresh, new Set(["TEAM", "PRODUCTS", "EXEC_CHEF"] as const));
    expect(s.filter((x) => x.done).map((x) => x.id)).toEqual([]);
    const later = setupSteps({ ...fresh, pendingInvites: 1, productCount: 3, kitchenApproverEmail: "chef@x.test" }, new Set());
    expect(later.filter((x) => x.done).map((x) => x.id)).toEqual(["TEAM", "EXEC_CHEF", "PRODUCTS"]);
  });

  it("lets the owner confirm only what has a default the database cannot tell apart", () => {
    const s = setupSteps(fresh, new Set(["VENUE", "NUTRITION"] as const));
    expect(s.filter((x) => x.done).map((x) => x.id)).toEqual(["VENUE", "NUTRITION"]);
    expect(s.filter((x) => x.confirmable).map((x) => x.id)).toEqual(["VENUE", "UNITS", "NUTRITION"]);
  });
});
