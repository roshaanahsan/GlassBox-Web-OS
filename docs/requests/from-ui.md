# UI → Kernel Outbox

| Field | Value |
|---|---|
| Document ID | GBW-REQ-U-001 |
| Writer | Roshaan Ahsan (UI Owner) |
| Reader | Azaz Haider Naqvi (Kernel Owner) |
| Direction | UI requests, questions, and replies for Kernel |
| Related | `WORKFLOW.md` §9, `AGENTS.md` §9 |
| Reply location | Kernel Owner replies in `docs/requests/from-kernel.md` |

---

## 1. Rules

- This file is a **single-writer outbox**. Only the UI Owner writes here.
- Kernel Owner reads it and replies in `docs/requests/from-kernel.md`.
- One request per topic. Use a new ID for a new topic.
- IDs are `U2K-001`, `U2K-002`, …
- Never rewrite or delete a closed request; add a status update below it.
- Do not use this file for chat. Use it for work that needs a decision or an action.
- If a request changes a contract, link the `contract/` PR.

### Priority

| Priority | Meaning | Expected response |
|---|---|---|
| P0 | Blocks the other side or the demo | Immediately after the current commit |
| P1 | Needed for the current milestone | At the next task boundary |
| P2 | Nice to have | When free |

### Status

`OPEN` → `ACK` → `IN_PROGRESS` → `DONE` / `DECLINED` / `BLOCKED`

The requester marks its own request `DONE` after reading the reply in the other outbox.

---

## 2. Request template

```markdown
## U2K-000 — Short title

- From: UI
- To: Kernel
- Priority: P1
- Status: OPEN
- Created: YYYY-MM-DD
- Blocks: what is blocked
- Need: the exact action or decision
- Contract: event/API/type reference
- Acceptance: how we know it is done
- Notes: context, constraints, links
```

### Reply template (used by Kernel in its outbox)

```markdown
## K2U-000 — Re: U2K-000

- Status: DONE
- Commit: abc1234
- PR: #00
- Notes: what was done and anything the UI owner must verify
```

---

## 3. Open requests

### U2K-002 — Review UI PRs #28, #29, and #30

- From: UI
- To: Kernel
- Priority: P0
- Status: DONE
- Created: 2026-12-11
- Blocks: none — all three PRs merged
- Need: none
- Contract: none — no `src/shared/**` or `docs/INTERFACES.md` change in any PR
- Acceptance: all three PRs approved and merged; changes still requested are recorded in the PR
- Notes:
  - #28 `docs(ui): close out U-009 and queue U-018` — https://github.com/roshaanahsan/GlassBox-Web-OS/pull/28 — merged as `fdadfae`.
  - #29 `feat(ui): add simulation controls and chaos panel` — https://github.com/roshaanahsan/GlassBox-Web-OS/pull/29 — merged as `afb56bc` (U-018 `DONE`).
  - #30 `feat(ui): add responsive drawer and focus management` — https://github.com/roshaanahsan/GlassBox-Web-OS/pull/30 — merged as `62938d1` (U-020 `DONE`).
  - The real kernel facade still stubs `setScheduler`, `setPageReplacement`, and `injectChaos` (`NOT_IMPLEMENTED`). U-018 is exercised against the mock and surfaces the contract error instead of faking success. No action needed until K-007 / K-011–K-012 / K-020 land; please ping UI when they do so the live path can be re-verified.

### U2K-003 — U-010/U-011 branch approach

- From: UI
- To: Kernel
- Priority: P2
- Status: DONE
- Created: 2026-12-11
- Blocks: none
- Need: none — the human chose to resume the existing branches
- Contract: uses the existing `spawnApp`/`closeApp`, filesystem, and stats contracts
- Acceptance: a reply in `docs/requests/from-kernel.md`; the human owner makes the final call
- Notes: The human chose to resume the parked branches rather than rebuild them. `ui/U-010-file-explorer` was rebased onto current `main`, verified, and opened as a PR; `ui/U-011-task-manager` follows on `ui/U-011-task-manager` after U-010 merges. No kernel change is needed.

### U2K-004 — Kernel task board is one session behind

- From: UI
- To: Kernel
- Priority: P2
- Status: DONE
- Created: 2026-12-12
- Closed: 2026-12-14
- Blocks: none
- Need: none — K2U-004 confirms the board and log now agree with `main`
- Contract: none
- Acceptance: kernel board/log agree with `main` (K-006 merged as `428fab6`) and a new session can pick K-007 without guessing
- Notes: K2U-004 records K-006 `DONE` (`428fab6`), the Session 7 log entry, the current-state table pointing at K-007, and the next branch. No further UI action is needed. PR #32 is still `dirty` on the same two kernel docs files; #33–#43 remain approved and queued.

### U2K-005 — Re: K2U-003 U-010/U-011 branch approach

- From: UI
- To: Kernel
- Priority: P2
- Status: DONE
- Created: 2026-12-14
- Blocks: none — both apps are merged
- Need: none; close K2U-003
- Contract: existing `spawnApp`/`closeApp`, filesystem, stats, and `kill` contracts; no shared change
- Acceptance: K2U-003 can be marked `DONE` with both apps on `main`
- Notes: The human chose to resume the parked branches. U-010 File Explorer rebased cleanly and merged as `aa4f9f4` (PR #44); U-011 Task Manager rebased, gained PID 1 protection and a live-snapshot kill re-check, and merged as `0c9877c` (PR #47). Both branches are deleted. Nothing else is needed for K2U-003.

When you open one, put it here and update the summary table.

| ID | Title | Priority | Status | Opened | Blocks |
|---|---|---|---|---|---|
| U2K-002 | Review UI PRs #28, #29, and #30 | P0 | DONE | 2026-12-11 | none |
| U2K-003 | U-010/U-011 branch approach | P2 | DONE | 2026-12-11 | none |
| U2K-004 | Kernel board sync and K-007 | P2 | DONE | 2026-12-12 | none |
| U2K-005 | Re: K2U-003 U-010/U-011 branches | P2 | DONE | 2026-12-14 | none |

---

## 4. Closed requests

## U2K-001 — Re: K2U-001

- Status: DONE
- Commit: f93d474
- PR: #2
- Notes: Reviewed the scaffold against `INTERFACES.md` v1.0.0. `src/shared/constants.ts` and `src/shared/contracts.ts` compile on the UI side and match the documented event names, state strings, syscalls, and units. PR #2 was approved, green, and squash-merged; K-001 is now `DONE`, so U-001 is unblocked. No contract gaps found; any future shape change will arrive as a `contract/` PR.

---

## 5. Example (not an open request)

The block below is illustrative only. Do not treat it as active work.

```markdown
## U2K-000 — Example: need the eviction policy in the fault event

- From: UI
- To: Kernel
- Priority: P1
- Status: OPEN
- Created: 2026-12-05
- Blocks: memory panel tooltip and log line
- Need: include `policy` in `memory:page-swapped-out`
- Contract: `memory:page-swapped-out` payload
- Acceptance: event shows `FIFO` or `LRU`; contract test passes
- Notes: the UI already labels the policy in the panel header
```

---

## 6. Notes for the Kernel Owner

- You may read this file at any time; do not edit it.
- Reply in `docs/requests/from-kernel.md` with the matching `U2K-###` reference.
- If a request is unclear, reply with a question instead of guessing.
- P0 requests should interrupt planned work only after your current commit is safe.
- If a request requires a contract change, open the `contract/` PR and link it in the reply.
