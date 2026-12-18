// ---------------------------------------------------------------------------
// Checklist items (NOT-005): the same rules the database applies on save
// (0223), run here so the builder can say what is wrong before saving.
// The database is still the rule; this is the explanation.
// ---------------------------------------------------------------------------

export const ITEM_TYPES = ["yes_no", "temperature", "number", "text", "choice", "photo", "signature"] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const TYPE_LABELS: Record<ItemType, string> = {
  yes_no: "Yes or no",
  temperature: "Temperature (°C)",
  number: "Number",
  text: "Text",
  choice: "Choice",
  photo: "Photograph",
  signature: "Signature",
};

export interface ChecklistItem {
  key: string;
  label: string;
  type: ItemType;
  required?: boolean;
  min?: number | null;
  max?: number | null;
  options?: string[];
  raises_request?: boolean;
}

/**
 * A key from the question, unique within the form. Fixed once made: answers
 * refer to it, so rewording a question must not change it.
 */
export function makeKey(label: string, taken: string[]): string {
  const base = label.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "item";
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
}

export function checkItems(items: ChecklistItem[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  items.forEach((it, i) => {
    const where = `Question ${i + 1}`;
    if (!it.label.trim()) problems.push(`${where} has no wording.`);
    if (seen.has(it.key)) problems.push(`${where} repeats the key ${it.key}.`);
    seen.add(it.key);
    if (it.type === "choice" && (it.options ?? []).filter((o) => o.trim()).length < 2) {
      problems.push(`${where} is a choice with fewer than two options.`);
    }
    if ((it.type === "number" || it.type === "temperature") && it.min != null && it.max != null && it.min > it.max) {
      problems.push(`${where} has its lowest allowed value above its highest.`);
    }
  });
  if (items.length === 0) problems.push("A checklist needs at least one question.");
  return problems;
}
