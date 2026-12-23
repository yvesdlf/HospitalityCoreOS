# Dependency register

Every direct dependency and its licence. CI (`scripts/check-dependencies.mjs`) fails if a
direct dependency in any workspace `package.json` is missing from this table. Ideas from
open-source projects are welcome; their code is not copied in.

Allowed licences (platform-foundation spec): MIT, Apache-2.0, BSD, ISC.

## Exceptions awaiting a decision
These came with the CulinaryCoreOS port and are outside the allowed list:
- `@fontsource-variable/inter`, `@fontsource-variable/geist`: **OFL-1.1**, the standard font
  licence; fonts may be bundled and shipped, but not sold on their own.
- `axe-core`, `@axe-core/playwright`: **MPL-2.0**, test-only (accessibility checks), never shipped
  in the app bundle.

| Package | Used in | Licence |
|---|---|---|
| @types/node | packages/tokens, packages/cost-engine (dev) | MIT |
| @axe-core/playwright | apps/web (dev) | MPL-2.0 |
| @base-ui/react | apps/web | MIT |
| @eslint/js | apps/web (dev) | MIT |
| @fontsource-variable/geist | apps/web | OFL-1.1 |
| @fontsource-variable/inter | apps/web | OFL-1.1 |
| @playwright/test | apps/web (dev) | Apache-2.0 |
| @supabase/supabase-js | apps/web | MIT |
| pdfjs-dist | apps/web (loaded only when a PDF recipe is read) | Apache-2.0 |
| @tailwindcss/vite | apps/web (dev) | MIT |
| @types/react | apps/web (dev) | MIT |
| @types/react-dom | apps/web (dev) | MIT |
| @types/uuid | apps/web (dev) | MIT |
| @vitejs/plugin-react | apps/web (dev) | MIT |
| autoprefixer | apps/web (dev) | MIT |
| axe-core | apps/web (dev) | MPL-2.0 |
| barcode-detector | apps/web | MIT |
| class-variance-authority | apps/web | Apache-2.0 |
| clsx | apps/web | MIT |
| cmdk | apps/web | MIT |
| decimal.js | apps/web, packages/cost-engine | MIT |
| docx | apps/web | MIT |
| esbuild | apps/web (dev) | MIT |
| eslint | apps/web (dev) | MIT |
| eslint-plugin-react-hooks | apps/web (dev) | MIT |
| eslint-plugin-react-refresh | apps/web (dev) | MIT |
| exceljs | apps/web | MIT |
| globals | apps/web (dev) | MIT |
| lucide-react | apps/web | ISC |
| next-themes | apps/web | MIT |
| qrcode-generator | apps/web | MIT |
| react | apps/web | MIT |
| react-dom | apps/web | MIT |
| react-router-dom | apps/web | MIT |
| shadcn | apps/web | MIT |
| sonner | apps/web | MIT |
| tailwind-merge | apps/web | MIT |
| tailwindcss | apps/web (dev) | MIT |
| tw-animate-css | apps/web | MIT |
| typescript | apps/web (dev) | Apache-2.0 |
| typescript | packages/shared, packages/cost-engine (dev) | Apache-2.0 |
| typescript-eslint | apps/web (dev) | MIT |
| uuid | apps/web | MIT |
| vite | apps/web (dev) | MIT |
| vitest | apps/web, packages/cost-engine (dev) | MIT |
| zustand | apps/web | MIT |
| zxing-wasm | apps/web | MIT |

## CI actions
| Action | Why | Licence |
|---|---|---|
| actions/checkout | Check out the repo | MIT |
| actions/setup-node | Install Node | MIT |
| actions/upload-artifact | Keep test reports on failure | MIT |
| pnpm/action-setup | Install pnpm | MIT |
| supabase/setup-cli | Local Supabase for DB and browser suites | MIT |
| gitleaks/gitleaks-action | Secret scan | MIT |

## Edge functions (Deno imports)
Not in any package.json, so the CI check does not see them; listed here by hand.

| Import | Used in | Licence |
|---|---|---|
| jsr:@supabase/supabase-js@2 | ai-proxy, ai-venue, bi-feed, feeds-pull, fetch-page, simphony-pull | MIT |
| jsr:@db/postgres@0.19 (deno-postgres) | mcp: runs each tool as the key's person over SUPABASE_DB_URL | MIT |
