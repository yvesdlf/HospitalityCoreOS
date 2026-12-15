// ---------------------------------------------------------------------------
// MNU-005: a menu's history, putting an old version back, and cloning
// ---------------------------------------------------------------------------
// Unlike a recipe (AUD-004), a restored menu is saved at once: the menu has
// no single editor to load it into. The restore is a new version, so the
// one it replaced stays in the list below and can itself be brought back.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Copy, History } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { VersionCompare } from "@/components/shared/version-compare";
import { cloneMenu, restoreMenuVersion, type Menu } from "@/data/menus";

/** `stamp` changes whenever the menu or its dishes do, so the history is read again after any save. */
export function MenuVersions({ menu, stamp, canWrite, onChanged }: { menu: Menu; stamp: string; canWrite: boolean; onChanged: () => void }) {
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);

  async function restore(versionNo: number) {
    if (!window.confirm(`Put the menu back as v${versionNo} had it? This is saved straight away, as a new version.`)) return;
    setBusy(true);
    try {
      const r = await restoreMenuVersion(menu.id, versionNo);
      const parts = [`Menu restored to v${versionNo}`];
      if (r.removed > 0) parts.push(`${r.removed} dish${r.removed === 1 ? "" : "es"} taken off`);
      if (r.returnedWithoutModifiers > 0) {
        parts.push(`${r.returnedWithoutModifiers} brought back without modifiers or outlet prices, which versions do not keep`);
      }
      toast.success(parts.join("; "));
      setRound((n) => n + 1);
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <VersionCompare key={`${menu.id}-${round}-${stamp}`} entity="menus" entityId={menu.id} extra={(from, to, latest) =>
      canWrite && to.versionNo === latest.versionNo && from.versionNo !== latest.versionNo ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void restore(from.versionNo)}>
            <History className="mr-1 size-4" aria-hidden="true" />Restore v{from.versionNo}
          </Button>
          <span className="text-xs text-muted-foreground">Saved at once as v{latest.versionNo + 1}; v{latest.versionNo} stays in the history.</span>
        </div>
      ) : null
    } />
  );
}

export function CloneMenuButton({ menu, onCloned }: { menu: Menu; onCloned: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <>
      <Button variant="outline" onClick={() => { setName(`${menu.name} (copy)`); setFrom(""); setTo(""); setOpen(true); }}>
        <Copy aria-hidden="true" />Clone
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clone {menu.name}</DialogTitle>
            <DialogDescription>
              Copies the sections, dishes, prices, modifiers and outlet prices into a new menu for the same outlet. The original is not changed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="clone-name">New menu name</Label><Input id="clone-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="flex gap-3">
              <div className="space-y-1"><Label htmlFor="clone-from">Runs from</Label><Input id="clone-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="clone-to">Until</Label><Input id="clone-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={busy || name.trim() === "" || (from !== "" && to !== "" && to < from)} onClick={async () => {
              setBusy(true);
              try {
                const id = await cloneMenu(menu.id, { name: name.trim(), businessUnitId: null, activeFrom: from || null, activeTo: to || null });
                toast.success(`${name.trim()} created`);
                setOpen(false);
                onCloned(id);
              } catch (e) { toast.error((e as Error).message); }
              finally { setBusy(false); }
            }}>Clone menu</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
