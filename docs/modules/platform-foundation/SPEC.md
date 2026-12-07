---
module: platform-foundation
prefix: PLT
phase: P1 Foundation
status: not-started
---
# Platform foundation

**Source requirements:** SRS 2, 5, 6; Platform Standards Manual 25; OPEN_SOURCE_PLAN P1-P3
**Depends on:** none

## Purpose
Monorepo, tenancy, design system, app shell, offline sync, i18n and delivery tooling that every module builds on.

## In scope
- Monorepo (packages/shared, packages/cost-engine, apps/web, apps/ios) with CI
- Organization > location hierarchy with base RLS
- Design system package: Midnight Atelier and Paper tokens only
- App shell: sidebar, venue block, command search, sign-in page
- Offline-first sync layer and conflict rules
- i18n layer (English, Bahasa Indonesia first)
- Capacitor 8 iOS shell
- Error tracking, structured logging, SECURITY.md, secret scanning

## Out of scope
- Business modules (see their own specs)
- Payment processing (never built, avoids PCI scope)

## Data entities
- organizations
- locations
- memberships
- feature_flags
- sync_queue (client)

## Business rules
- Design Bible is binding. Semantic tokens only, no raw hex in feature code.
- Money and quantities use numeric in Postgres and decimal.js in TypeScript, never floats.
- One forward-only migration per logical change.
- Engine logic lives in packages/shared as pure TypeScript with unit tests.
- Every user-visible string goes through the i18n layer.

## Permissions
- manage_organization
- manage_locations
- manage_feature_flags

## Integrations
- Supabase (Auth, Postgres, Storage, Edge Functions)
- Sentry or equivalent for errors

## Security notes
- No secrets in client or repo; scoped tokens only
- Dependency audit in CI; licences limited to MIT, Apache-2.0, BSD, ISC; record each in docs/DEPENDENCIES.md

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Offline sync layer choice (ADR; Apache-2.0 or MIT candidates)
- Final package scope name after name clearance

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
