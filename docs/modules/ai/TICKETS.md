# Tickets: AI import and assistant

Priority: P0 must for first release, P1 next, P2 later. Size: S under half a day, M about a day, L several days. Update status in place.

## [x] AI-001 Workbook import tool
- Priority: P0 | Size: L | Status: done (parse and preview in PRD-005; rollback in 0182: each import remembered, undo removes only what is as the import left it and lists what it kept)
- Depends on: recipes, products, identity-rbac
- Acceptance: Parses templates; validation dashboard; rollback
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AI-001 Workbook import tool: done`

## [x] AI-002 Provider abstraction
- Priority: P2 | Size: M | Status: done (0284, ai-venue function, engine/ai/venue.ts: the venue's links in the administrator's order, keys on the server, local Ollama from the browser, every call on ai_usage)
- Depends on: recipes, products, identity-rbac
- Acceptance: Fallback and usage tracking
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AI-002 Provider abstraction: done`

## [x] AI-003 Photo and PDF import
- Priority: P2 | Size: L | Status: done (photo, or PDF: its own text first, page pictures only for a scan, capped at 4; a confidence per line from the model, listed worst first on the review; the same preview as a spreadsheet)
- Depends on: recipes, products, identity-rbac
- Acceptance: Confidence per field; review screen
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AI-003 Photo and PDF import: done`

## [x] AI-004 Text and URL import
- Priority: P2 | Size: M | Status: done (text was already there; a page's address: schema.org markup first with no AI, AI on the page text only when there is none; fetch-page refuses internal addresses)
- Depends on: recipes, products, identity-rbac
- Acceptance: schema.org first; AI fallback
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AI-004 Text and URL import: done`

## [x] AI-005 Assistant core
- Priority: P3 | Size: L | Status: done (told only the screens this person can read; links kept only to those, outside links become text; the recipe or product on screen summarised from what RLS already let the app load)
- Depends on: recipes, products, identity-rbac
- Acceptance: Permission-aware answers with links
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AI-005 Assistant core: done`

## [x] AI-006 Substitution and cost suggestions
- Priority: P3 | Size: M | Status: done (What if > Suggest: stocked candidates in the same category with the cost, energy and allergen change for the line; the AI's ideas matched to the catalogue, unstocked named, never costed)
- Depends on: recipes, products, identity-rbac
- Acceptance: Cost and nutrition impact shown
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AI-006 Substitution and cost suggestions: done`

## [x] AI-007 AI audit
- Priority: P2 | Size: S | Status: done (0284: claim and outcome rows in ai_usage with the person who asked, the link and the task; append-only)
- Depends on: recipes, products, identity-rbac
- Acceptance: Every action logged with the human
- Tests: unit tests; RLS tests if a table is touched
- Security: state impact in the PR
- PROGRESS line: `AI-007 AI audit: done`
