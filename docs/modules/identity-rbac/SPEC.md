---
module: identity-rbac
prefix: IAM
phase: P1 Foundation
status: not-started
---
# Identity, roles and permissions

**Source requirements:** SRS 4.15; DOC3 Business Rules; Gap Brief Part 1; PERMISSIONS_PROMPT
**Depends on:** platform-foundation

## Purpose
Authentication and per-area permissions enforced by the database, so a cook cannot see costs, a chef cannot see payroll and staff see only their own pay.

## In scope
- Email, Apple and Google sign-in, magic link, MFA
- Permission per area; roles are editable bundles of permissions
- Default roles: owner, manager, chef, cook, purchasing, finance, viewer, auditor
- Server-side invite, role change and member removal flows
- Organisation switcher
- UI honours roles (VIEWER sees no write controls)
- Permission change audit

## Out of scope
- SSO/SAML (later)
- External supplier portal accounts (later)

## Data entities
- permissions
- roles
- role_permissions
- memberships
- invites
- user_location_scope

## Business rules
- Every request is authorised on the server and in RLS; hiding UI is not security.
- RLS cannot hide single columns: cost, price and payroll data live in separate tables or restricted views.
- Payroll tables are default deny, owner-only until granted.
- Staff read only their own shifts and payslip.
- Self-approval is banned for pay, time correction, leave override and approvals.

## Permissions
- view_recipes
- view_costs
- edit_costs
- view_supplier_prices
- approve_orders
- view_sales
- view_payroll
- manage_payroll
- manage_users
- manage_branding

## Integrations
- Supabase Auth
- Approval engine (shared)

## Security notes
- Highest-sensitivity module; per-role database tests are mandatory
- Audit every permission and role change
- Service-role keys never reach the client

## Open decisions (agent: decide and record in DECISIONS.md unless it is data model, auth, pricing or brand name, then stop and report)
- Cost and price table split (data model change: stop and report before applying)
- Whether location scope is a role attribute or a separate grant

## Definition of done (every ticket)
- Acceptance criteria met and demonstrated
- Unit tests written and passing; RLS tests for any new table
- Design Bible compliance checked; deviations flagged
- Security impact stated in the PR
- Ticket checkbox ticked and PROGRESS.md line added in the same commit
