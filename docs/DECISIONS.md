# Decisions

- 2026-12-07: Repo created. Stack mirrors CulinaryCoreOS (React 18, Vite 5, Tailwind 4, Supabase). Name "Hospitality Core OS" is a working name pending the name check.
- 2026-12-07: HCOS is built from scratch following docs/modules, not ported from CulinaryCoreOS (yves: "build the new HCOS, follow the spec sheet").
- 2026-12-07: Tenancy roles are owner, admin, manager, staff, viewer on a membership per organization. Platform permissions map to roles in `role_has_permission()`; identity-rbac (IAM) replaces this with per-area permissions. Default location timezone Asia/Makassar (Bali).
- 2026-12-07: DB tests are plain SQL files in supabase/tests, each run inside a rolled-back transaction.
- 2026-12-07: Design tokens (PLT-003) follow the Design Bible's Midnight Atelier and Paper values, with four contrast-forced deviations, flagged for design review: midnight text-muted #8290a5 -> #8f9bae; paper text-muted #77849a -> #5e687a; paper ai-accent #8f661d -> #88611c; Paper module and status colours (absent from the Bible) are the Midnight hues darkened to pass 4.5:1. Added tokens the Bible implies but does not list: text-on-action, Paper canvas-raised.
- 2026-12-07: i18n (PLT-006) uses i18next + react-i18next with catalogs in apps/web/src/i18n/locales. Language = saved choice, else browser language, else English. Hard-coded JSX text and literal alt/title/placeholder/aria-label/label values are lint errors (no-restricted-syntax), so no extra ESLint plugin is needed.
