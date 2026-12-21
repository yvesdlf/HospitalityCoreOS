import { describe, expect, it } from "vitest";
import { assess, checklistFor, keyFor, type Checklist } from "./inspection-checklist";

const items = [
  { key: "bed", label: "Bed", critical: true, maintenance: false },
  { key: "lamp", label: "Lamp", critical: false, maintenance: true },
  { key: "bins", label: "Bins", critical: false, maintenance: false },
];
const general: Checklist = { id: "g", familyId: "fg", name: "Rooms", roomTypeId: null, version: 2, items };
const villa: Checklist = { ...general, id: "v", familyId: "fv", roomTypeId: "VILLA" };

describe("checklistFor", () => {
  it("prefers the room type's own checklist, then the general one", () => {
    expect(checklistFor([general, villa], "VILLA")?.id).toBe("v");
    expect(checklistFor([general, villa], "SUITE")?.id).toBe("g");
    expect(checklistFor([villa], null)).toBeNull();
  });
});

describe("assess", () => {
  it("matches the database: a third passed is 33, and a failed critical item cannot pass", () => {
    const a = assess(general, { bed: { passed: false, note: "" }, lamp: { passed: false, note: "" }, bins: { passed: true, note: "" } });
    expect(a).toMatchObject({ unanswered: 0, score: 33, canPass: false });
    expect(a.maintenanceFailed.map((i) => i.key)).toEqual(["lamp"]);
  });
  it("has no score until every item is answered", () => {
    expect(assess(general, { bed: { passed: true, note: "" } })).toMatchObject({ unanswered: 2, score: null, canPass: false });
  });
});

describe("keyFor", () => {
  it("makes a unique key from the label", () => {
    expect(keyFor("Mini-bar stocked", [])).toBe("mini_bar_stocked");
    expect(keyFor("Bed", ["bed"])).toBe("bed_2");
  });
});
