import { describe, expect, it } from "vitest";
import { moveLine } from "./line-order";

const lines = ["a", "b", "c", "d"].map((id, i) => ({ id, lineNumber: i + 1 }));
const ids = (ls: { id: string }[]) => ls.map((l) => l.id).join("");

describe("moving a line", () => {
  it("moves down and renumbers from 1", () => {
    const out = moveLine(lines, 0, 2);
    expect(ids(out)).toBe("bcad");
    expect(out.map((l) => l.lineNumber)).toEqual([1, 2, 3, 4]);
  });

  it("moves up", () => {
    expect(ids(moveLine(lines, 3, 0))).toBe("dabc");
  });

  it("clamps a move past either end instead of losing the line", () => {
    expect(ids(moveLine(lines, 0, 99))).toBe("bcda");
    expect(ids(moveLine(lines, 2, -5))).toBe("cabd");
  });

  it("leaves the card alone for a move to the same place or from nowhere", () => {
    expect(ids(moveLine(lines, 1, 1))).toBe("abcd");
    expect(ids(moveLine(lines, 7, 0))).toBe("abcd");
  });

  it("does not change the lines it was given", () => {
    moveLine(lines, 0, 3);
    expect(ids(lines)).toBe("abcd");
    expect(lines[0].lineNumber).toBe(1);
  });
});
