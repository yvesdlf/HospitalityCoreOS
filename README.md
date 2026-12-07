# Hospitality Core OS (HCOS)

Working name. A hospitality operating platform, successor to CulinaryCoreOS.

## Stack
pnpm workspace · React 18 · TypeScript · Vite 5 · Tailwind CSS 4 · Supabase · Vitest · ESLint 9

## Layout
```
apps/web/          the web app
packages/shared/   framework-free shared code (@hcos/shared)
packages/tokens/   design tokens, generated tokens.css, contrast tests (@hcos/tokens)
supabase/          local Supabase config and migrations
docs/              module specs (docs/modules), decisions and progress
```

## Getting started
```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local   # optional: Supabase keys
pnpm dev                                        # http://localhost:5183
```

Checks: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`.

Local database: `supabase start` (ports 55321–55324, so it runs alongside CulinaryCoreOS).
