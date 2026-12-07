# Dependency register

Every direct dependency, why it is here, and its licence. CI (`scripts/check-dependencies.mjs`)
fails if a direct dependency in any `package.json` is missing from this table.
Ideas from open-source projects are welcome; their code is not copied in.

| Package | Used in | Why | Licence |
|---|---|---|---|
| @supabase/supabase-js | apps/web | Supabase client (auth, Postgres, storage) | MIT |
| @sentry/react | apps/web | Error tracking, loaded only when VITE_SENTRY_DSN is set (PLT-009) | MIT |
| i18next | apps/web | Translation runtime (PLT-006) | MIT |
| react-i18next | apps/web | React bindings for i18next | MIT |
| react | apps/web | UI library | MIT |
| react-dom | apps/web | React renderer for the browser | MIT |
| @eslint/js | apps/web (dev) | ESLint recommended rules | MIT |
| @tailwindcss/vite | apps/web (dev) | Tailwind CSS 4 Vite plugin | MIT |
| @types/react | apps/web (dev) | React type definitions | MIT |
| @types/react-dom | apps/web (dev) | React DOM type definitions | MIT |
| @vitejs/plugin-react | apps/web (dev) | React support for Vite | MIT |
| eslint | apps/web (dev) | Linter | MIT |
| eslint-plugin-react-hooks | apps/web (dev) | Rules of hooks | MIT |
| eslint-plugin-react-refresh | apps/web (dev) | Fast refresh safety | MIT |
| globals | apps/web (dev) | Browser globals for ESLint | MIT |
| tailwindcss | apps/web (dev) | CSS framework | MIT |
| typescript | apps/web, packages/shared, packages/tokens (dev) | Type checker | Apache-2.0 |
| typescript-eslint | apps/web (dev) | TypeScript rules for ESLint | MIT |
| @types/node | packages/tokens (dev) | Node types for the CSS generator and tests | MIT |
| vite | apps/web (dev) | Dev server and bundler | MIT |
| vitest | apps/web, packages/tokens (dev) | Unit test runner | MIT |

## CI actions
| Action | Why | Licence |
|---|---|---|
| actions/checkout | Check out the repo | MIT |
| actions/setup-node | Install Node | MIT |
| pnpm/action-setup | Install pnpm | MIT |
| gitleaks/gitleaks-action | Secret scan | MIT |
