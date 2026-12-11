// ---------------------------------------------------------------------------
// Station mode (ALG-004)
// ---------------------------------------------------------------------------
// A tablet on the pass, read at arm's length under heat lamps, by somebody
// with gloves on and a ticket in the other hand. The normal badges are a
// three-letter code in amber on cream, which is fine at a desk and is not
// fine there. Station mode writes every allergen out in full, large, black on
// white (or white on black), bordered, with no meaning in the colour.
//
// Per device, not per person: it is a property of where the screen is.
// ---------------------------------------------------------------------------

import { create } from "zustand";

const KEY = "hcos-station-mode";

function initial(): boolean {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

interface StationModeState {
  on: boolean;
  toggle: () => void;
}

export const useStationMode = create<StationModeState>((set, get) => ({
  on: initial(),
  toggle: () => {
    const next = !get().on;
    try {
      localStorage.setItem(KEY, next ? "on" : "off");
    } catch {
      // Storage refused: the mode still applies until the page is reloaded.
    }
    set({ on: next });
  },
}));
