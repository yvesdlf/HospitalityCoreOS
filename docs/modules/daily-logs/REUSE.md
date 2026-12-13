# Daily logs: what already exists, and what the module reuses (LOG-001)

Written 2026-12-13 before any daily-log table exists. The spec lists six
entities and six permissions. Most of what they describe is already in the
schema under another name, so this maps each part of the spec to what it
reuses. The point is to avoid a second copy of anything, because two copies
drift apart.

## Where the dependencies stand

| Dependency | Ticket state | What the log needs from it | Verdict |
|---|---|---|---|
| insights-reporting | INS-002 sales import and INS-006 forecast done; INS-001 metrics layer not started | The day's sales and covers | **Enough.** `daily_takings` (0065) holds sales and covers per department, per channel, per day. The log reads it. It doesn't wait for a metrics layer. |
| notifications-tasks | NOT-003 tasks done; NOT-001 "notify() function" not ticked | Notify when a log is shared | **Enough.** `public.notify()` (0027) and the `notification_kind_sections` registry (0187) already exist and are in use. NOT-001's acceptance (recipients by role and by duty manager) is a wider version. LOG-007 uses notify() as it stands. |
| integrations-hub | INT-001 adapter interface not started; INT-008 weather adapter is P2 | Weather | **Not there.** LOG-004 stores weather typed in by hand, stamped with source `manual`. A provider comes with INT-008, behind the adapter INT-001 defines, once the licence question below is settled. |

So every LOG ticket can be built on what exists today. Weather is the only
part that is narrower than the spec, and the screen says so.

## The spec's entities, mapped

| Spec entity | Decision | Why |
|---|---|---|
| `daily_logs` | **New.** One per venue (organisation) per business day: `unique (org_id, on_date)`. | "One log per location per business day." In this schema a location is the venue. Business units are departments (0058, flat, no root), so a department is a section of the log, not a log of its own. |
| `daily_log_periods` | **New, small.** Service periods with a person in charge each. | Handovers already name a `service` as free text (0071). The log uses the same strings so the two line up, and adds who was in charge, which no table records. |
| `daily_log_data_pulls` | **New.** Stamped snapshots of sales, covers and weather: `kind`, `source`, `taken_at`, payload. | A pull is a photograph of the day as it stood when the log was written, like `cost_snapshots` (0197). Sales and covers are **separate kinds** so covers can be shown without sales (see permissions). |
| `daily_log_notes` | **New.** Notes by department (`business_unit_id`), with photos through the existing media bucket (0059). | **Not** handover items. A handover is what one shift tells the next. The log is the manager's account of the day. The log *shows* that day's handovers and whether each was acknowledged (read-only, linked by date), so nothing is typed twice. |
| `daily_log_links` | **New.** Follow-ups pointing at a request, work order or task. | Same pattern as `handover_items.request_id / work_order_id` (0071): a follow-up names the thing itself, so its status stays live. |
| `location_events` | **Reuse `known_events`** (0107). No new table. LOG-005 adds columns if the screen needs them (time, kind). | The spec says the events table is "shared with the forecast". `known_events` already is that table, and the forecast reads it. A second table would mean the log and the forecast disagree about Saturday's wedding. |
| Addenda (spec: "corrections are addenda") | **New** `daily_log_addenda`, append-only, with author and time. | Same rule as every ledger here (AGENTS.md §4): after submit nothing changes, and a correction is a new row that both stay beside. |

## The spec's permissions, mapped onto the section grid

No parallel permission model. The section grid (`member_access`,
`can_read_section` / `can_write_section`) is the only one.

| Spec permission | Becomes |
|---|---|
| `view_daily_log` | READ on a new section `DAILY_LOG` |
| `write_daily_log` | WRITE on `DAILY_LOG` |
| `submit_daily_log` | WRITE on `DAILY_LOG`. Submitting is not an approval, so it doesn't need a second person. The submitter is recorded. |
| `share_daily_log` | WRITE on `DAILY_LOG` |
| `view_sales` | READ on `REVENUE`, enforced on the **pull rows** by RLS. A reader without it gets no sales rows, not hidden ones ("server never sends hidden data"). |
| `manage_events` | Whatever `known_events` already requires (`auth_can_write`). Unchanged. |

**Why a new section and not `HANDOVER`:** a commis chef writes handovers. The
day's log carries a manager's notes about staff and guests. Putting it under
`HANDOVER` would open those notes to everybody who writes a handover.

## Weather provider (an open decision)

The spec flags a licence check, and it is legal and commercial rather than
technical, so it isn't decided here. Until a provider is chosen:

- Weather is typed in by hand (conditions, high, low), stamped `manual`.
- The pull table's `source` column is what a provider will fill later.
- INT-008 (P2) carries the provider choice. It has to check the terms for
  commercial use, attribution and keys at that time, not from memory.

## What is out, matching the spec

- Public share links.
- The AI weekly summary.
- Any change to `daily_takings` or `handovers`. The log only reads them.
