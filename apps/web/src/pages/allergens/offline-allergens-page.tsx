// ---------------------------------------------------------------------------
// Allergens on this device (ALG-003)
// ---------------------------------------------------------------------------
// The page a server opens when the connection is gone. Imported eagerly, not
// lazily like the other pages: a lazy page is a file still to be fetched,
// and the moment this is needed is the moment nothing can be.
//
// Allergens are written out in full. A code or an icon never stands in for
// the name (1169/2011 Art 21), least of all on the screen read when nobody
// can be asked.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuthStore } from "@/stores/auth-store";
import { loadAllergenSnapshot } from "@/lib/allergen-snapshot-storage";
import { searchSnapshot, snapshotAge } from "@/engine/allergen-snapshot";
import { allergenNames } from "@/lib/allergens";

export function OfflineAllergensPage() {
  const userId = useAuthStore((s) => s.session?.user.id ?? null);
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const [query, setQuery] = useState("");

  // Read when the page opens, and again if the venue changes. Not kept in a
  // store: the point is what this device holds, not what the screens hold.
  const snapshot = useMemo(
    () => (userId ? loadAllergenSnapshot(orgId, userId) : null),
    [orgId, userId],
  );
  // The age is worked out once per render of a page somebody opened to read;
  // it is not a ticking clock and does not need to be.
  const [openedAt] = useState(() => new Date());

  if (!snapshot) {
    return (
      <div>
        <PageHeader title="Allergens on this device" />
        <p className="max-w-prose text-sm">
          This device has no allergen list saved for this venue. It keeps one each time the
          catalogue loads, so open the app once with a connection. Until then, ask the kitchen
          and check the ingredient labels.
        </p>
      </div>
    );
  }

  const dishes = searchSnapshot(snapshot, query);
  const takenAt = new Date(snapshot.takenAt);

  return (
    <div>
      <PageHeader
        title="Allergens on this device"
        description="The list this device saved the last time the catalogue loaded. Use it when there is no connection."
      />
      <div
        role="status"
        data-testid="snapshot-as-of"
        className="mb-4 flex items-start gap-2 rounded-md border border-status-warning-border bg-status-warning-soft px-3 py-2 text-sm"
      >
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-warning" aria-hidden="true" />
        <p>
          <span className="font-medium">
            As of {takenAt.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} (
            {snapshotAge(snapshot.takenAt, openedAt)}). Not live.
          </span>{" "}
          A change made since then is not here. A dish that is not listed is not available offline;
          that does not mean it has no allergens.
        </p>
      </div>
      <Input
        className="mb-4 max-w-sm"
        placeholder="Find a dish"
        aria-label="Find a dish"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Dish</TableHead>
            <TableHead>Contains</TableHead>
            <TableHead>May contain</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {dishes.map((d) => (
            <TableRow key={d.id} data-testid="snapshot-dish">
              <TableCell className="align-top font-medium">
                {d.name}
                {d.kind === "sub_recipe" && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">(preparation)</span>
                )}
                {d.needsChecking && (
                  <span className="mt-1 block text-xs font-normal text-status-warning">
                    An ingredient's allergens have not been checked against its label.
                  </span>
                )}
              </TableCell>
              <TableCell className="align-top">
                {d.contains.length > 0 ? allergenNames(d.contains).join(", ") : "None declared"}
              </TableCell>
              <TableCell className="align-top">
                {d.mayContain.length > 0 ? allergenNames(d.mayContain).join(", ") : "None declared"}
              </TableCell>
            </TableRow>
          ))}
          {dishes.length === 0 && (
            <TableRow>
              <TableCell colSpan={3}>
                No dish on this device matches "{query}". That is not an answer about its
                allergens: ask the kitchen.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
