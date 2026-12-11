// ---------------------------------------------------------------------------
// The catalogue did not load
// ---------------------------------------------------------------------------
// Before ALG-003 a failed load left the demo catalogue on screen, allergens
// and all, under a venue's name. Now the screens are empty when that happens,
// and an empty recipe list reads as "you have no recipes" unless something
// says otherwise. This says otherwise, and points to the one thing that can
// still be answered: the allergen list this device kept.
// ---------------------------------------------------------------------------

import { useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { WifiOff } from "lucide-react";
import { getPersistenceStatus, subscribeToPersistence } from "@/stores/persistence";

export function CatalogueUnavailableBanner() {
  const status = useSyncExternalStore(subscribeToPersistence, getPersistenceStatus, getPersistenceStatus);
  if (status !== "error") return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-3 border-b border-status-warning-border bg-status-warning-soft px-6 py-2.5"
    >
      <WifiOff className="mt-0.5 size-4 shrink-0 text-status-warning" aria-hidden="true" />
      <p className="text-xs text-foreground/80">
        <span className="font-medium text-status-warning">The catalogue could not be loaded.</span>{" "}
        Recipes, preparations and products are not shown until it can be. For allergens,{" "}
        <Link to="/allergens/offline" className="font-medium underline underline-offset-2">
          see the list saved on this device
        </Link>
        .
      </p>
    </div>
  );
}
