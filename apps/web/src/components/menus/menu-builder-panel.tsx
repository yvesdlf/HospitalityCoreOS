// ---------------------------------------------------------------------------
// Menu builder (MNU-001): dates, sections, and what each outlet changes
// ---------------------------------------------------------------------------
// Sits under the priced list on the Menus page. The list stays the place to
// set the menu's own price; this panel arranges the card and records where an
// outlet differs. Every rule (a section belongs to its menu, an override names
// one of the venue's own outlets and changes something) is in 0220, so this
// screen only has to say what the database said.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import {
  addMenuSection, deleteMenuSection, deletePlaceOverride, fetchMenuSections, fetchPlaceOverrides,
  reorderMenuSections, savePlaceOverride, setItemSection, updateMenuDates,
  type Menu, type MenuItemPricing, type MenuSection, type PlaceOverride,
} from "@/data/menus";
import { fetchBusinessUnits, type BusinessUnit } from "@/data/purchasing";
import { groupBySection, moveSection } from "@/engine/menu-sections";

const selectClass = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";

function said(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}

export function MenuBuilderPanel({
  menu, items, canWrite, onDatesSaved,
}: {
  menu: Menu;
  items: MenuItemPricing[];
  canWrite: boolean;
  onDatesSaved: () => void | Promise<void>;
}) {
  const [sections, setSections] = useState<MenuSection[]>([]);
  const [itemSection, setItemSectionMap] = useState<Record<string, string | null>>({});
  const [overrides, setOverrides] = useState<PlaceOverride[]>([]);
  const [units, setUnits] = useState<BusinessUnit[]>([]);
  const [from, setFrom] = useState(menu.activeFrom ?? "");
  const [to, setTo] = useState(menu.activeTo ?? "");
  const [newSection, setNewSection] = useState("");
  const [ovItem, setOvItem] = useState("");
  const [ovUnit, setOvUnit] = useState("");
  const [ovPrice, setOvPrice] = useState("");
  const [ovOff, setOvOff] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, o] = await Promise.all([fetchMenuSections(menu.id), fetchPlaceOverrides(menu.id)]);
      setSections(s.sections);
      setItemSectionMap(s.itemSection);
      setOverrides(o);
    } catch (err) {
      toast.error("Could not load the menu's sections", { description: said(err) });
    }
  }, [menu.id]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { fetchBusinessUnits().then(setUnits, () => setUnits([])); }, []);
  useEffect(() => { setFrom(menu.activeFrom ?? ""); setTo(menu.activeTo ?? ""); }, [menu.activeFrom, menu.activeTo]);

  const groups = useMemo(() => groupBySection(sections, items, itemSection), [sections, items, itemSection]);
  const datesWrong = from !== "" && to !== "" && to < from;

  async function run(what: string, f: () => Promise<void>) {
    setBusy(true);
    try {
      await f();
      await load();
    } catch (err) {
      toast.error(what, { description: said(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card data-testid="menu-builder">
      <CardHeader>
        <CardTitle className="text-base">Build the card</CardTitle>
        <p className="text-sm text-muted-foreground">
          When it runs, the sections a guest reads, and where an outlet charges differently or does not sell a dish.
        </p>
      </CardHeader>
      <CardContent className="space-y-8">
        {/* Dates */}
        <section className="space-y-2" aria-labelledby="mb-dates">
          <h3 id="mb-dates" className="text-sm font-medium">Dates</h3>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="mb-from" className="text-xs">Runs from</Label>
              <Input id="mb-from" type="date" value={from} disabled={!canWrite} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="mb-to" className="text-xs">Until (blank: no end)</Label>
              <Input id="mb-to" type="date" value={to} disabled={!canWrite} onChange={(e) => setTo(e.target.value)} />
            </div>
            {canWrite && (
              <Button variant="outline" disabled={busy || datesWrong}
                onClick={() => void run("Could not save the dates", async () => {
                  await updateMenuDates(menu.id, from || null, to || null);
                  await onDatesSaved();
                  toast.success("Dates saved");
                })}>
                Save dates
              </Button>
            )}
          </div>
          {datesWrong && <p className="text-sm text-status-danger">The end is before the start.</p>}
        </section>

        {/* Sections */}
        <section className="space-y-3" aria-labelledby="mb-sections">
          <h3 id="mb-sections" className="text-sm font-medium">Sections</h3>
          {canWrite && (
            <form className="flex gap-2" onSubmit={(e) => {
              e.preventDefault();
              const name = newSection.trim();
              if (!name) return;
              void run("Could not add the section", async () => {
                await addMenuSection(menu.id, name, sections.length + 1);
                setNewSection("");
              });
            }}>
              <Input aria-label="New section name" placeholder="e.g. Starters" value={newSection}
                onChange={(e) => setNewSection(e.target.value)} className="max-w-xs" />
              <Button type="submit" variant="outline" disabled={busy || !newSection.trim()}>Add section</Button>
            </form>
          )}
          <ol className="space-y-4">
            {groups.map((g) => (
              <li key={g.section?.id ?? "none"} data-testid="menu-section" className="rounded-md border p-3">
                <div className="mb-2 flex items-center gap-2">
                  <span className="flex-1 text-sm font-semibold">{g.section?.name ?? "Not in a section"}</span>
                  {canWrite && g.section && (
                    <>
                      <Button size="icon" variant="ghost" aria-label={`Move ${g.section.name} up`} disabled={busy}
                        onClick={() => void run("Could not move the section", () =>
                          reorderMenuSections(moveSection(sections.map((s) => s.id), g.section!.id, -1)))}>
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={`Move ${g.section.name} down`} disabled={busy}
                        onClick={() => void run("Could not move the section", () =>
                          reorderMenuSections(moveSection(sections.map((s) => s.id), g.section!.id, 1)))}>
                        <ArrowDown className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label={`Remove section ${g.section.name}`} disabled={busy}
                        onClick={() => void run("Could not remove the section", () => deleteMenuSection(g.section!.id))}>
                        <Trash2 className="size-4" />
                      </Button>
                    </>
                  )}
                </div>
                {g.items.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No dishes in this section yet.</p>
                ) : (
                  <ul className="space-y-1">
                    {g.items.map((i) => (
                      <li key={i.menuItemId} className="flex items-center gap-2 text-sm">
                        <span className="flex-1">{i.itemName ?? "Unnamed dish"}</span>
                        {canWrite && sections.length > 0 && (
                          <select aria-label={`Section for ${i.itemName ?? "dish"}`} className={`${selectClass} max-w-40`}
                            value={itemSection[i.menuItemId] ?? ""} disabled={busy}
                            onChange={(e) => void run("Could not move the dish", () =>
                              setItemSection(i.menuItemId, e.target.value || null))}>
                            <option value="">Not in a section</option>
                            {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </section>

        {/* Place overrides */}
        <section className="space-y-3" aria-labelledby="mb-places">
          <h3 id="mb-places" className="text-sm font-medium">Where an outlet differs</h3>
          {overrides.length === 0 ? (
            <p className="text-sm text-muted-foreground">No outlet differs: every one sells this menu at the menu's own prices.</p>
          ) : (
            <ul className="space-y-1">
              {overrides.map((o) => (
                <li key={o.overrideId} data-testid="place-override" className="flex items-center gap-3 text-sm">
                  <span className="flex-1">
                    <span className="font-medium">{o.placeName}</span>: {o.itemName ?? "Unnamed dish"}
                    {" · "}
                    {o.isAvailable ? (
                      <>
                        {o.price === null ? "no price set" : <CurrencyDisplay value={o.price} />}
                        {o.pricedBy === "place" ? " here" : " (menu price)"}
                        {o.foodCostPercent !== null && `, food cost ${o.foodCostPercent}%`}
                      </>
                    ) : (
                      "not sold here"
                    )}
                  </span>
                  {canWrite && (
                    <Button size="icon" variant="ghost" aria-label={`Remove the ${o.placeName} change to ${o.itemName ?? "dish"}`}
                      disabled={busy}
                      onClick={() => void run("Could not remove the change", () => deletePlaceOverride(o.overrideId))}>
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canWrite && items.length > 0 && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
              e.preventDefault();
              void run("Could not save the change", async () => {
                await savePlaceOverride({
                  menuItemId: ovItem,
                  businessUnitId: ovUnit,
                  price: ovPrice.trim() === "" ? null : Number(ovPrice),
                  isAvailable: ovOff ? false : null,
                });
                setOvPrice("");
                setOvOff(false);
              });
            }}>
              <div className="min-w-40 flex-1">
                <Label htmlFor="ov-item" className="text-xs">Dish</Label>
                <select id="ov-item" className={selectClass} value={ovItem} onChange={(e) => setOvItem(e.target.value)}>
                  <option value="">Choose…</option>
                  {items.map((i) => <option key={i.menuItemId} value={i.menuItemId}>{i.itemName ?? "Unnamed dish"}</option>)}
                </select>
              </div>
              <div className="min-w-40 flex-1">
                <Label htmlFor="ov-unit" className="text-xs">Outlet</Label>
                <select id="ov-unit" className={selectClass} value={ovUnit} onChange={(e) => setOvUnit(e.target.value)}>
                  <option value="">Choose…</option>
                  {units.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
              <div className="w-32">
                <Label htmlFor="ov-price" className="text-xs">Price there</Label>
                <Input id="ov-price" type="number" min="0" step="any" value={ovPrice} disabled={ovOff}
                  onChange={(e) => setOvPrice(e.target.value)} />
              </div>
              <label className="flex items-center gap-2 pb-2 text-sm">
                <input type="checkbox" checked={ovOff} onChange={(e) => setOvOff(e.target.checked)} />
                Not sold there
              </label>
              <Button type="submit" variant="outline"
                disabled={busy || !ovItem || !ovUnit || (!ovOff && ovPrice.trim() === "")}>
                Save change
              </Button>
            </form>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
