# How agents use these docs

1. Read `docs/modules/INDEX.md`, then the SPEC.md of the module you are building.
2. Pick the lowest-numbered P0 ticket whose dependencies are done in `TICKETS.md`.
3. Build it. Do not work outside the ticket. If the data model, auth, pricing or brand name must change, stop and report.
4. Tick the checkbox in the module `TICKETS.md` and `TRACKER.md`, add the PROGRESS.md line, and commit together.
5. Never copy code from open-source projects; ideas only. Record each dependency and licence in docs/DEPENDENCIES.md.
6. The Design Bible is binding. Flag any deviation in the PR.
