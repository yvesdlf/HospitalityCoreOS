// ---------------------------------------------------------------------------
// Which optional columns a venue's lists show ("Fields shown")
// ---------------------------------------------------------------------------
// yves, 10 December: a venue that does not use categories, brands or
// portion counts should not have to read past them. Decided then, and
// written here because it is the whole design:
//
// - Display only. Hiding a column hides it from a list; the value is still
//   stored, still imported and exported, and still on the record. It is not
//   a permission and protects nothing (who may see costs is Costs access).
// - Allergens may be hidden from the dishes list and nowhere else. The dish
//   record, its printouts and labels always state them: Regulation
//   1169/2011 Art 9(1)(c) and Art 44 make the allergen statement a legal
//   requirement, and a setting that could remove it from a label would make
//   the label unlawful.
// - Name, status and cost are not optional: a list without them is not the
//   list.
//
// The keys are also the database's check constraint (0183); the test reads
// that migration so the two cannot drift.
// ---------------------------------------------------------------------------

export interface OptionalField {
  key: string;
  list: "products" | "preparations" | "dishes";
  label: string;
  note?: string;
}

export const OPTIONAL_FIELDS: OptionalField[] = [
  { key: "products.category",   list: "products",     label: "Category", note: "Also hides the category filter." },
  { key: "products.brand",      list: "products",     label: "Brand" },
  { key: "products.supplier",   list: "products",     label: "Supplier" },
  { key: "products.pack",       list: "products",     label: "Pack" },
  { key: "products.yield",      list: "products",     label: "Yield %" },
  { key: "preparations.category",    list: "preparations", label: "Category", note: "Also hides the category filter." },
  { key: "preparations.batch_yield", list: "preparations", label: "Batch yield" },
  { key: "dishes.category",     list: "dishes",       label: "Category", note: "Also hides the category filter." },
  { key: "dishes.allergens",    list: "dishes",       label: "Allergens",
    note: "From this list only. The dish itself, its printouts and labels always show its allergens." },
  { key: "dishes.ingredients",  list: "dishes",       label: "Ingredients" },
  { key: "dishes.portions",     list: "dishes",       label: "Portions" },
];

const KNOWN = new Set(OPTIONAL_FIELDS.map((f) => f.key));

/** Unknown keys are dropped rather than trusted: a stale setting hides nothing it does not name. */
export function normaliseHidden(keys: readonly string[]): string[] {
  return [...new Set(keys.filter((k) => KNOWN.has(k)))].sort();
}

export function isShown(hidden: readonly string[], key: string): boolean {
  return !hidden.includes(key);
}
