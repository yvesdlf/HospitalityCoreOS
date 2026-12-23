// Which optional modules are on for the active venue (0298). Read once per
// venue, and again after an owner flips one. Hiding a link is not the control:
// the database refuses new cleaning tasks while housekeeping is off.
import { create } from "zustand";
import { fetchModuleEnabled } from "@/data/repository";

interface ModuleState {
  orgId: string | null;
  housekeeping: boolean;
  load: (orgId: string | null) => Promise<void>;
}

export const useModuleStore = create<ModuleState>((set, get) => ({
  orgId: null,
  housekeeping: true,
  load: async (orgId) => {
    if (!orgId) { set({ orgId: null, housekeeping: true }); return; }
    try {
      const on = await fetchModuleEnabled(orgId, "HOUSEKEEPING");
      set({ orgId, housekeeping: on });
    } catch {
      // Unknown is shown as on: hiding a section somebody uses is the worse mistake.
      if (get().orgId !== orgId) set({ orgId, housekeeping: true });
    }
  },
}));

/** Paths a switched-off module hides. */
export const hiddenPaths = (s: { housekeeping: boolean }): string[] => (s.housekeeping ? [] : ["/housekeeping"]);
