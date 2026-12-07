# Module index

Status key: `[ ]` not started, `[~]` in progress, `[x]` done and verified. Agents update the ticket files and this index in the same commit as the code.

| Module | Prefix | Phase | Depends on | Tickets | Done |
|---|---|---|---|---|---|
| [Platform foundation](platform-foundation/SPEC.md) | PLT | P1 Foundation | - | 10 | 2 |
| [Identity, roles and permissions](identity-rbac/SPEC.md) | IAM | P1 Foundation | platform-foundation | 10 | 0 |
| [Audit and versioning](audit-versioning/SPEC.md) | AUD | P1 Foundation | platform-foundation, identity-rbac | 6 | 0 |
| [Products and ingredients](products/SPEC.md) | PRD | P1 Foundation | platform-foundation, identity-rbac | 7 | 0 |
| [Cost engine (Culinary Core OS module 1)](cost-engine/SPEC.md) | CST | P1 Foundation | platform-foundation | 10 | 0 |
| [Sub-recipes](sub-recipes/SPEC.md) | SRF | P1 Foundation | products, cost-engine | 7 | 0 |
| [Recipes](recipes/SPEC.md) | RCP | P1 Foundation | products, sub-recipes, cost-engine | 10 | 0 |
| [Nutrition](nutrition/SPEC.md) | NUT | P1 Foundation | products, recipes | 6 | 0 |
| [Allergens](allergens/SPEC.md) | ALG | P1 Foundation | products, recipes | 6 | 0 |
| [Menu and engineering](menu/SPEC.md) | MNU | P2 Operations | recipes, insights-reporting | 5 | 0 |
| [Suppliers](suppliers/SPEC.md) | SUP | P2 Operations | products | 5 | 0 |
| [Purchasing and receiving](purchasing/SPEC.md) | PUR | P2 Operations | suppliers, inventory, identity-rbac | 9 | 0 |
| [Inventory](inventory/SPEC.md) | INV | P2 Operations | products, recipes, purchasing | 7 | 0 |
| [Production and prep](production/SPEC.md) | PRO | P2 Operations | recipes, sub-recipes, inventory | 5 | 0 |
| [HACCP and food safety](haccp/SPEC.md) | HAC | P2 Operations | notifications-tasks, identity-rbac | 8 | 0 |
| [Daily logs](daily-logs/SPEC.md) | LOG | P2 Operations | insights-reporting, notifications-tasks, integrations-hub | 9 | 0 |
| [People (rostering, time, leave, payroll export)](people/SPEC.md) | PPL | P3 Intelligence | identity-rbac, insights-reporting | 9 | 0 |
| [Housekeeping (hotel module)](housekeeping/SPEC.md) | HSK | P4 Scale | notifications-tasks, people | 5 | 0 |
| [Insights and reporting](insights-reporting/SPEC.md) | INS | P2 Operations | cost-engine, inventory | 9 | 0 |
| [Notifications, tasks and checklists](notifications-tasks/SPEC.md) | NOT | P2 Operations | identity-rbac | 6 | 0 |
| [Documents and SOP library](documents-sop/SPEC.md) | DOC | P3 Intelligence | identity-rbac | 4 | 0 |
| [Incidents and team communication](incidents-comms/SPEC.md) | INC | P3 Intelligence | notifications-tasks, identity-rbac | 4 | 0 |
| [Integrations hub](integrations-hub/SPEC.md) | INT | P3 Intelligence | platform-foundation, insights-reporting | 9 | 0 |
| [AI import and assistant](ai/SPEC.md) | AI | P3 Intelligence | recipes, products, identity-rbac | 7 | 0 |
| [Branding and branded documents](branding-documents/SPEC.md) | BRD | P2 Operations | platform-foundation, identity-rbac | 9 | 0 |
| [Offline AI verifier (checks staff work)](ai-verifier/SPEC.md) | VER | P4 Scale | haccp, inventory, notifications-tasks, ai | 8 | 0 |
| [Workspace integrations: Drive, file sharing, calendar, video meetings](workspace-integrations/SPEC.md) | WSP | P4 Scale | integrations-hub, documents-sop, identity-rbac | 8 | 0 |
| [Asset management](asset-management/SPEC.md) | AST | P3 Intelligence | documents-sop, haccp, purchasing | 11 | 0 |
