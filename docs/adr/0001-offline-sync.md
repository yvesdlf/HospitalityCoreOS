# ADR 0001: Offline sync. Write to the device, send intents, and let the database judge

- Status: accepted, decided on yves's behalf on 2026-12-15 (PLT-007). The data-model part (a version on each count line) is awaiting yves's sign-off.
- Applies to: every screen that has to keep working without a connection. The first is stock counts (INV-002); the station tablet (PRO-002) is next.

## The problem

Kitchens lose signal in walk-in chillers, basements and cold rooms. A count of a cold room can take an hour, and losing that hour to a dropped connection is what makes people go back to paper. Two people counting the same shelf, one of them offline, is also normal.

## What we decided

1. **No sync library and no local replica of the database.** The device keeps a small queue of *intents*, such as "line X is 8, as of version 2", in IndexedDB. It also keeps a copy of the screens it last loaded, such as count sheets.
2. **An intent is sent through the same database function as an online write.** Every rule in the database (who may write, a closed count cannot change, the section guard) still judges it. There is one write path. Online is simply an intent that gets sent at once, so the offline path is not the untested one.
3. **Optimistic versions, and a person decides a conflict.** Each row that can be changed offline carries a `version`, which the database bumps.
   - If the version matches, the write is saved.
   - If the same figure is already there, the write is saved too. This covers a resend after an answer was lost.
   - Otherwise, nothing is written. The answer says what is there now, who wrote it and when.
   - The screen shows both figures, with "Use mine" and "Keep theirs". "Use mine" is an ordinary write against the version that was reported, so it can conflict again.
   - Nothing is merged automatically. For a count, "both were right" is never the answer: one of them miscounted.
4. **The database makes the check mandatory.** A signed-in person can change `counted_qty` only through `record_count`. A plain UPDATE carries no version, so allowing it would make the check optional for whichever screen forgot it.
5. **Drop only on a definite no.**
   - A queued intent leaves the device only when the database has answered about it: saved, conflict, or refused for a stated reason. A conflict or refusal becomes a notice that survives a reload.
   - Everything else keeps the intent: no network, a sign-in that expired during hours offline, a 5xx error, a timeout. The queue then retries on reconnect and every 20 seconds.
6. **Kept per venue and per person.**
   - On a shared tablet, the next person to sign in neither sees nor sends someone else's counts.
   - Sign-out keeps the person's unsent counts, which may be the only copy of an hour's work, and deletes the cached sheets.

## Why not a sync engine

These descriptions come from each vendor's own pages. They were not checked against each repository's LICENSE file, so treat them as unverified.

| Option | What it would add | Why not now |
|---|---|---|
| PowerSync | Client SDKs are described as Apache-2.0, with a server-side service under FSL. Gives a full SQLite replica on the device. | A second server to run, and its own sync rules duplicating the database's row-level security. The service licence is not open source today. |
| ElectricSQL | Postgres to client sync. Reportedly read-path only, with writes left to the app. | The hard part here is the write path, which it leaves to us anyway. Its hosted service is reportedly being wound down. |
| RxDB plus Supabase replication | A document store with replication plugins, Apache-2.0 core. | Some replication and storage features are premium. It replicates rows rather than intents, so a merge happens before any rule in the database sees it. |
| CRDTs (Yjs, Automerge) | Merge without conflicts. | A count must not be merged: two figures for one shelf means somebody is wrong, and a person has to say who. |

A library becomes worth it if many tables need to be readable offline in bulk. If that happens, this ADR is the one to supersede.

## What this does not cover yet

- **A cold start with no connection.** There is no service worker, so a page reload while offline loads nothing. Once a page is open, it works offline and survives losing the connection. The iOS shell (PLT-008) bundles the app, which is what makes a cold start work. A service worker for the web build is a separate decision.
- **Tables other than count lines.** Each table that joins needs its own version column, its own `record_…` function, and a test that a plain update is refused.
- **Very old queues.** An intent stays until it is answered. There is no expiry, because a count is not worthless just because it is old.
