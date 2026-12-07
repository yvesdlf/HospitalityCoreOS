# Decisions

- 2026-12-07: Repo created. Stack mirrors CulinaryCoreOS (React 18, Vite 5, Tailwind 4, Supabase). Name "Hospitality Core OS" is a working name pending the name check.
- 2026-12-07: HCOS is built from scratch following docs/modules, not ported from CulinaryCoreOS (yves: "build the new HCOS, follow the spec sheet").
- 2026-12-07: Tenancy roles are owner, admin, manager, staff, viewer on a membership per organization. Platform permissions map to roles in `role_has_permission()`; identity-rbac (IAM) replaces this with per-area permissions. Default location timezone Asia/Makassar (Bali).
- 2026-12-07: DB tests are plain SQL files in supabase/tests, each run inside a rolled-back transaction.
