// ---------------------------------------------------------------------------
// Sub-recipe store — Zustand, in-memory
// ---------------------------------------------------------------------------

import { create } from "zustand";
import type { SubRecipe } from "@ccos/shared";
import { isSupabaseConfigured } from "@/lib/supabase";
import { MOCK_SUB_RECIPES } from "@/data/mock-sub-recipes";

export interface SubRecipeState {
  subRecipes: SubRecipe[];
  getById: (id: string) => SubRecipe | undefined;
  search: (query: string) => SubRecipe[];
  create: (subRecipe: Omit<SubRecipe, "id" | "createdAt" | "updatedAt">) => SubRecipe;
  update: (id: string, changes: Partial<SubRecipe>) => void;
  remove: (id: string) => void;
}

export const useSubRecipeStore = create<SubRecipeState>((set, get) => ({
  // Empty when there is a database. The demo catalogue used to sit here until
  // the venue's own arrived, and when that load failed it stayed: a venue
  // with the database out of reach was shown the demo dishes' allergens as
  // if they were its own (ALG-003).
  subRecipes: isSupabaseConfigured ? [] : [...MOCK_SUB_RECIPES],

  getById: (id) => get().subRecipes.find((s) => s.id === id),

  search: (query) => {
    const q = query.toLowerCase();
    return get().subRecipes.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q),
    );
  },

  create: (data) => {
    const now = new Date().toISOString();
    const subRecipe: SubRecipe = {
      ...data,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    set((state) => ({ subRecipes: [...state.subRecipes, subRecipe] }));
    return subRecipe;
  },

  update: (id, changes) => {
    set((state) => ({
      subRecipes: state.subRecipes.map((s) =>
        s.id === id ? { ...s, ...changes, updatedAt: new Date().toISOString() } : s,
      ),
    }));
  },

  remove: (id) => {
    set((state) => ({
      subRecipes: state.subRecipes.filter((s) => s.id !== id),
    }));
  },
}));
