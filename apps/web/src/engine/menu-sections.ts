// ---------------------------------------------------------------------------
// A menu as the guest reads it (MNU-001)
// ---------------------------------------------------------------------------
// Sections in their order, each with its dishes; anything not yet placed in a
// section comes last under "Not in a section", rather than vanishing, so a
// dish added to the menu is never missing from the preview of it.
// ---------------------------------------------------------------------------

export interface SectionLike { id: string; name: string; sortOrder: number }

export function groupBySection<T extends { menuItemId: string }>(
  sections: SectionLike[],
  items: T[],
  itemSection: Record<string, string | null>,
): { section: SectionLike | null; items: T[] }[] {
  const ordered = [...sections].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const known = new Set(ordered.map((s) => s.id));
  const groups = ordered.map((s) => ({
    section: s as SectionLike | null,
    items: items.filter((i) => itemSection[i.menuItemId] === s.id),
  }));
  const loose = items.filter((i) => {
    const s = itemSection[i.menuItemId];
    return !s || !known.has(s);
  });
  if (loose.length > 0) groups.push({ section: null, items: loose });
  return groups;
}

/** The new order after moving one section up (-1) or down (+1). */
export function moveSection(order: string[], id: string, by: -1 | 1): string[] {
  const i = order.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const next = [...order];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
