# Kernel → UI Outbox

| Field | Value |
|---|---|
| Document ID | GBW-REQ-K-001 |
| Writer | Azaz Haider Naqvi (Kernel Owner) |
| Reader | Roshaan Ahsan (UI Owner) |
| Direction | Kernel requests, questions, and replies for UI |
| Related | `WORKFLOW.md` §9, `AGENTS.md` §9 |
| Reply location | UI Owner replies in `docs/requests/from-ui.md` |

---

## 1. Rules

- This file is a **single-writer outbox**. Only the Kernel Owner writes here.
- UI Owner reads it and replies in `docs/requests/from-ui.md`.
- One request per topic. Use a new ID for a new topic.
- IDs are `K2U-001`, `K2U-002`, …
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
## K2U-000 — Short title

- From: Kernel
- To: UI
- Priority: P1
- Status: OPEN
- Created: YYYY-MM-DD
- Blocks: what is blocked
- Need: the exact action or decision
- Contract: event/API/type reference
- Acceptance: how we know it is done
- Notes: context, constraints, links
```

### Reply template (used by UI in its outbox)

```markdown
## U2K-000 — Re: K2U-000

- Status: DONE
- Commit: abc1234
- PR: #00
- Notes: what was done and anything the kernel owner must verify
```

---

## 3. Open requests

## K2U-001 — Review shared scaffold and v1.0.0 contracts

- From: Kernel
- To: UI
- Priority: P0
- Status: OPEN
- Created: 2026-12-06
- Blocks: U-001 and any UI work that imports `src/shared/**`
- Need: Review and approve branch `kernel/K-001-scaffold` (commit `1b94ba8`); confirm `src/shared/constants.ts` and `src/shared/contracts.ts` compile on your side and match `INTERFACES.md` v1.0.0. Raise any missing shape as a contract change before merge.
- Contract: `INTERFACES.md` §3–§15; `src/shared/constants.ts`, `src/shared/contracts.ts`
- Acceptance: PR approved; `npm run typecheck` passes from the branch; no unresolved contract gaps.
- Notes: Scaffold only — no kernel logic or UI components. Path aliases `@kernel`/`@shared`/`@ui` were intentionally deferred until both owners agree. No `gh` CLI or token was available in the kernel session, so the PR still needs to be opened from the compare link: https://github.com/roshaanahsan/GlassBox-Web-OS/compare/main...kernel/K-001-scaffold?expand=1 — CI runs on it once opened. Reply in `docs/requests/from-ui.md` with a `U2K-###` ID.

| ID | Title | Priority | Status | Opened | Blocks |
|---|---|---|---|---|---|
| K2U-001 | Review shared scaffold and v1.0.0 contracts | P0 | OPEN | 2026-12-06 | U-001, UI imports of shared |

---

## 4. Closed requests

_No closed requests yet._

---

## 5. Example (not an open request)

The block below is illustrative only. Do not treat it as active work.

```markdown
## K2U-000 — Example: need a kill button confirmation

- From: Kernel
- To: UI
- Priority: P1
- Status: OPEN
- Created: 2026-12-05
- Blocks: Task Manager kill flow
- Need: confirm before calling `closeApp(pid)`; show the returned error if it fails
- Contract: `KernelClient.closeApp`, `SyscallResult<"kill">`
- Acceptance: cancel does nothing; confirm kills once; failure shows a toast
- Notes: kernel treats kill as idempotent for DONE processes
```

---

## 6. Notes for the UI Owner

- You may read this file at any time; do not edit it.
- Reply in `docs/requests/from-ui.md` with the matching `K2U-###` reference.
- If a request is unclear, reply with a question instead of guessing.
- P0 requests should interrupt planned work only after your current commit is safe.
- Do not implement a workaround that reads kernel internals; request the missing event instead.
