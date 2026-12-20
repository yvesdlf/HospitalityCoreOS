// ---------------------------------------------------------------------------
// First-run set-up steps for a new venue's owner (DOC4 §9.4, yves's fix list)
// ---------------------------------------------------------------------------
// A guided tour points at buttons. What a new owner actually lacks is the
// order: venue and currency before prices, units before people, an executive
// chef before the first dish is sent for approval, products before recipes.
//
// Where the database can answer "is this done", it does: a step is not ticked
// because somebody clicked past it. Where it cannot (the currency has a
// default, so "set" and "never looked at" read the same), the owner confirms
// it, and the confirmation is only a reminder, not a control.
// ---------------------------------------------------------------------------

export interface SetupFacts {
  venueName: string;
  currency: string;
  nutritionReference: string;
  unitCount: number;
  kitchenApproverEmail: string | null;
  memberCount: number;
  pendingInvites: number;
  productCount: number;
  recipeCount: number;
}

export type SetupStepId = "VENUE" | "UNITS" | "NUTRITION" | "TEAM" | "EXEC_CHEF" | "PRODUCTS" | "RECIPES";

export interface SetupStep {
  id: SetupStepId;
  title: string;
  detail: string;
  to: string;
  done: boolean;
  /** True where only the owner's own confirmation can mark it done. */
  confirmable: boolean;
}

export function setupSteps(f: SetupFacts, confirmed: ReadonlySet<SetupStepId>): SetupStep[] {
  const team = f.memberCount > 1 || f.pendingInvites > 0;
  return [
    { id: "VENUE", title: "Venue name and currency", to: "/settings?tab=venue", confirmable: true,
      detail: `${f.venueName}, prices in ${f.currency}. Check the country, tax and time zone too: every cost is shown in this currency.`,
      done: confirmed.has("VENUE") },
    { id: "UNITS", title: "Departments and sites", to: "/administration?tab=parameters", confirmable: true,
      detail: `${f.unitCount} set up. Add a site or rename a department so costs and people land in the right place.`,
      done: confirmed.has("UNITS") },
    { id: "NUTRITION", title: "Nutrition reference", to: "/settings?tab=venue", confirmable: true,
      detail: `Percentages are of ${f.nutritionReference === "EU_FIC" ? "the EU/UK reference intakes (1169/2011)" : f.nutritionReference}. Change it if you label for another market.`,
      done: confirmed.has("NUTRITION") },
    { id: "TEAM", title: "Invite your team", to: "/settings?tab=invitations", confirmable: false,
      detail: team ? `${f.memberCount} member${f.memberCount === 1 ? "" : "s"}${f.pendingInvites ? `, ${f.pendingInvites} invited` : ""}.` : "Only you so far. Invite chefs and managers by email; each sets their own password.",
      done: team },
    { id: "EXEC_CHEF", title: "Name the executive chef", to: "/administration?tab=hiring", confirmable: false,
      detail: f.kitchenApproverEmail
        ? `${f.kitchenApproverEmail} approves recipes and kitchen changes.`
        : "Until one is named, any admin or owner approves recipes and kitchen changes. Set the Kitchen approver under Who approves a hire.",
      done: f.kitchenApproverEmail !== null },
    { id: "PRODUCTS", title: "Add or import products", to: "/products", confirmable: false,
      detail: f.productCount ? `${f.productCount} product${f.productCount === 1 ? "" : "s"}.` : "Import your price list from a spreadsheet, or add products as you go.",
      done: f.productCount > 0 },
    { id: "RECIPES", title: "Add or import recipes", to: "/recipes", confirmable: false,
      detail: f.recipeCount ? `${f.recipeCount} recipe${f.recipeCount === 1 ? "" : "s"}.` : "Import recipes from a file, or write the first one.",
      done: f.recipeCount > 0 },
  ];
}
