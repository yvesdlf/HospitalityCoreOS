/**
 * Design tokens: the single source of truth for colour in HCOS.
 *
 * Values follow the Design Bible (Midnight Atelier default, Paper light theme).
 * Deviations, each forced by the 4.5:1 contrast rule and listed in docs/DECISIONS.md:
 * - midnight text-muted #8290a5 -> #8f9bae (was 4.05:1 on surface-overlay)
 * - paper text-muted #77849a -> #5e687a (was 3.36:1 on canvas-base)
 * - paper ai-accent #8f661d -> #88611c (was 4.28:1 on canvas-deep)
 * - paper module and status colours are not in the Bible; they are the Midnight hues
 *   darkened until they pass 4.5:1 on every Paper background.
 * Feature code uses the semantic CSS variables, never these values directly.
 */
export const themeNames = ["midnight", "paper"] as const;
export type ThemeName = (typeof themeNames)[number];

export const colorTokens = [
  "canvas-base", "canvas-deep", "canvas-raised",
  "surface-base", "surface-raised", "surface-overlay", "surface-input",
  "text-primary", "text-secondary", "text-muted", "text-on-action",
  "border-subtle", "border-strong", "focus-ring",
  "action-primary", "action-primary-hover", "ai-accent",
  "module-recipes", "module-ingredients", "module-subrecipes", "module-inventory",
  "module-purchasing", "module-production", "module-reports", "module-ai",
  "status-success", "status-warning", "status-danger", "status-info",
] as const;
export type ColorToken = (typeof colorTokens)[number];

export const themes: Record<ThemeName, Record<ColorToken, string>> = {
  midnight: {
    "canvas-base": "#09111f",
    "canvas-deep": "#060b14",
    "canvas-raised": "#101b2d",
    "surface-base": "#121f33",
    "surface-raised": "#18273d",
    "surface-overlay": "#20314a",
    "surface-input": "#0f1a2c",
    "text-primary": "#f4f7fb",
    "text-secondary": "#bac5d6",
    "text-muted": "#8f9bae",
    "text-on-action": "#09111f",
    "border-subtle": "#243653",
    "border-strong": "#3a5276",
    "focus-ring": "#8ab4f8",
    "action-primary": "#82a879",
    "action-primary-hover": "#98bd8e",
    "ai-accent": "#d8b86e",
    "module-recipes": "#8ebb83",
    "module-ingredients": "#b4b974",
    "module-subrecipes": "#73a989",
    "module-inventory": "#72aee6",
    "module-purchasing": "#df9575",
    "module-production": "#d88995",
    "module-reports": "#a89be9",
    "module-ai": "#d8b86e",
    "status-success": "#74c18d",
    "status-warning": "#f0be63",
    "status-danger": "#ef7d7d",
    "status-info": "#72aee6",
  },
  paper: {
    "canvas-base": "#eef2f6",
    "canvas-deep": "#e5ebf2",
    "canvas-raised": "#f4f7fa",
    "surface-base": "#ffffff",
    "surface-raised": "#ffffff",
    "surface-overlay": "#ffffff",
    "surface-input": "#f8fafc",
    "text-primary": "#172033",
    "text-secondary": "#56657b",
    "text-muted": "#5e687a",
    "text-on-action": "#ffffff",
    "border-subtle": "#dbe3ed",
    "border-strong": "#aebdce",
    "focus-ring": "#2369be",
    "action-primary": "#476d43",
    "action-primary-hover": "#365c34",
    "ai-accent": "#88611c",
    "module-recipes": "#546e4d",
    "module-ingredients": "#686b43",
    "module-subrecipes": "#4c705a",
    "module-inventory": "#466a8c",
    "module-purchasing": "#8a5c49",
    "module-production": "#8c5961",
    "module-reports": "#6a6293",
    "module-ai": "#88611c",
    "status-success": "#447253",
    "status-warning": "#7d6333",
    "status-danger": "#9e5252",
    "status-info": "#466a8c",
  },
};

/** Non-colour tokens shared by both themes. */
export const shapeTokens = {
  "radius-control": "0.75rem",
  "radius-dialog": "1rem",
  "touch-target": "44px",
  "font-sans": 'Inter, "SF Pro Text", "SF Pro Display", ui-sans-serif, system-ui, sans-serif',
} as const;

export const themeExtras: Record<ThemeName, Record<string, string>> = {
  midnight: {
    "gradient-canvas":
      "radial-gradient(100% 70% at 5% 0%, rgb(66 101 148 / 0.22), transparent 56%), linear-gradient(145deg, #09111f 0%, #0c1727 48%, #09111f 100%)",
    "shadow-raised": "0 1px 1px rgb(0 0 0 / 0.20), 0 12px 32px rgb(0 0 0 / 0.20)",
  },
  paper: {
    "gradient-canvas": "linear-gradient(145deg, #eef2f6 0%, #e9eef4 100%)",
    "shadow-raised": "0 1px 1px rgb(23 32 51 / 0.06), 0 8px 24px rgb(23 32 51 / 0.08)",
  },
};

/** Text-like tokens and the backgrounds each must stay readable on (4.5:1). */
export const textTokens: ColorToken[] = [
  "text-primary", "text-secondary", "text-muted", "focus-ring", "action-primary", "ai-accent",
  "module-recipes", "module-ingredients", "module-subrecipes", "module-inventory",
  "module-purchasing", "module-production", "module-reports", "module-ai",
  "status-success", "status-warning", "status-danger", "status-info",
];
export const backgroundTokens: ColorToken[] = [
  "canvas-base", "canvas-deep", "canvas-raised",
  "surface-base", "surface-raised", "surface-overlay", "surface-input",
];
