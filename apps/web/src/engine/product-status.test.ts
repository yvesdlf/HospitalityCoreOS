import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { productStatusOptions } from "./product-status";

describe("product status options", () => {
  it("never offers going back to unchecked", () => {
    for (const s of ["ACTIVE", "INACTIVE", "DISCONTINUED"] as const) {
      expect(productStatusOptions(s)).not.toContain("PENDING");
    }
  });

  it("offers exactly the moves the database allows", () => {
    const sql = readFileSync(resolve(__dirname, "../../../../supabase/migrations/0172_a_product_earns_its_status.sql"), "utf8");
    const body = sql.slice(sql.indexOf("not in ("), sql.indexOf("then\n    raise exception 'a product cannot go"));
    const allowed = [...body.matchAll(/\('(\w+)'(?:::public\.product_status)?, '(\w+)'/g)].map((m) => `${m[1]}>${m[2]}`).sort();
    const offered = (["PENDING", "ACTIVE", "INACTIVE", "DISCONTINUED"] as const)
      .flatMap((s) => productStatusOptions(s).slice(1).map((t) => `${s}>${t}`)).sort();
    expect(allowed).toHaveLength(7);
    expect(offered).toEqual(allowed);
  });
});
