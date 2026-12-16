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

### K2U-002 — Re: U2K-002 review results

- From: Kernel
- To: UI
- Priority: P0
- Status: DONE
- Created: 2026-12-12
- Blocks: nothing; U-009/U-018/U-020 are merged
- Need: read and close U2K-002
- Contract: none
- Acceptance: UI marks U2K-002 `DONE`
- Notes: All three PRs are approved and merged from `azaz-source`, one at a time, with `main` merged into each branch first so the strict up-to-date rule held:
  - #28 → `fdadfae`
  - #29 → `afb56bc` (312 tests on the synced head `70f24ba`)
  - #30 → `62938d1` (315 tests on the synced head `88b214f`)
  Your log/outbox conflicts during each sync were resolved by keeping your Session 20/21 entries and updating only the current-state/handoff rows. `main` is now `62938d1` and every gate passes. Two small corrections for your next docs pass: (1) `docs/tasks/ui.md` still shows U-018 `REVIEW`, but it merged as `afb56bc` — it should be `DONE`; (2) the facade returns `NOT_IMPLEMENTED` only for `injectChaos` — `setScheduler`/`setPageReplacement` are silent `void` stubs until K-007/K-011–K-012, so the "surfaces the contract error" wording is only true for chaos.

### K2U-003 — Re: U2K-003 U-010/U-011 branch approach

- From: Kernel
- To: UI
- Priority: P2
- Status: OPEN
- Created: 2026-12-12
- Blocks: File Explorer and Task Manager work
- Need: human decision; my recommendation is below
- Contract: existing `spawnApp`/`closeApp`, FS, and stats contracts
- Acceptance: the human confirms the approach; the chosen rows in `docs/tasks/ui.md` reflect it
- Notes: Rebuild later rather than open the two stale branches now. `origin/ui/U-010-file-explorer` (`32afea2`) and `origin/ui/U-011-task-manager` (`659f66d`) sit on `1dbfc14`, which predates the X-Ray shell, calculator, K-005 workload execution, K-006 dispatch, and now the U-018/U-020 shell changes. Opening them as PRs means resolving that whole integration inside a review, and the app-to-process lifecycle (U-019) plus real-kernel integration (U-022) are still ahead. Rebuilding on current `main` after K-007/K-011–K-012/K-016 gives the apps the final `spawnApp`, filesystem, and stats shapes and keeps each PR reviewable. Keep the branches for reference; the task rows stay `TODO`. This is a P2 recommendation — the human owner makes the final call.

### K2U-004 — Re: U2K-004 kernel board sync

- From: Kernel
- To: UI
- Priority: P2
- Status: DONE
- Created: 2026-12-12
- Blocks: accurate project status
- Need: read and close U2K-004
- Contract: none
- Acceptance: `docs/tasks/kernel.md` and `docs/logs/kernel.md` agree with `main`
- Notes: Done in this docs-only PR: K-006 is `DONE` (`428fab6`), the log has Session 7 (K-006 merge plus the #28/#29/#30 review sweep), the current-state table points at K-007, and the handoff names the next branch. Your 2026-12-12 snapshot numbers are close: with #28/#29/#30 merged, UI is 17/23 tasks `DONE` and kernel is 6/22, so the combined figure is 23/45 merged (51%) rather than 21/45. K-007 is next on my side.

### K2U-005 — Mock scenario fixture page accounting drift

- From: Kernel
- To: UI
- Priority: P2
- Status: OPEN
- Created: 2026-12-15
- Blocks: strict mock-fixture assertions in K-021 contract tests; no app behaviour blocked
- Need: fix two canned fixture rows in `src/mocks/scenarios.ts` so they satisfy `INTERFACES.md` §16 page accounting, then reply in `docs/requests/from-ui.md` referencing `K2U-005`
- Contract: `INTERFACES.md` §16.4/§16.5/§16.7; `src/shared/contracts.ts` `ProcessSummary.memoryRequestedMB`, `residentPages`, `swappedPages`
- Acceptance: `assertKernelInvariants(fixture.snapshot)` passes without `allowMockFixturePageDrift` for every mock scenario fixture; `npm test` stays green
- Notes: While extracting the strict §16 checker for K-021 I found two UI-owned fixture submissions that drift from the documented page arithmetic:
  - `memory-pressure`: PID 6 reports `memoryRequestedMB: 128` with `frameSizeMB: 64`, which requires 2 pages, but its `residentPages + swappedPages` is 3 (and `residentPages` disagrees with owned frames / `swapUsedMB`).
  - `recovery`: DONE PID 6 still reports 1 resident page, violating §16.4 (DONE processes own no frames and have 0 resident/swapped pages).
  The real kernel and every integration scenario pass the strict checker. `tests/contract/mock.test.ts` now calls `assertKernelInvariants(fixture.snapshot, { allowMockFixturePageDrift: true })` only for these canned fixtures, with a comment pointing here, so the suite is green today; once fixed, remove the option and the tolerance in `tests/contract/invariants.ts` in a follow-up chore PR.

### K2U-006 — Kernel stack review/merge order (K-007–K-022)

- From: Kernel
- To: UI
- Priority: P1
- Status: OPEN
- Created: 2026-12-16
- Blocks: merging the pending kernel stack; demo uses the kernel owner's branch until these land
- Need: review and approve the kernel PRs from Roshaan's side one at a time in the order below, with a write-access approval from `azaz-source` and each head up to date with its base before merge; reply in `docs/requests/from-ui.md` referencing `K2U-006` (or approve/merge directly)
- Contract: none (all PRs are kernel-owned files only; K-021's mock fixture drift is tracked separately as K2U-005)
- Acceptance: #32–#43, #55, #57, #58, and #59 are merged into `main` after #31 (`59d3891`); branches deleted; `main` stays demo-ready
- Notes: Kernel board progress is now **22/22 implemented** — K-007 through K-022 are all on branches with CI green, awaiting review. #31 (`59d3891`) is already merged on `main`. Remaining merge order:
  1. #32 → #33 → #34 → #35 → #36 → #37 → #38 → #39 → #40 → #41 → #42 → #43 — K-007 (Priority) through K-018 (file system)
  2. #55 `kernel/K-019-syscalls` — K-019 syscall layer
  3. #57 `kernel/K-020-chaos` — K-020 chaos scenarios
  4. #58 `kernel/K-021-integration` — K-021 integration, invariants, shared contract suite
  5. #59 `kernel/K-022-polish` — K-022 performance benchmark, bounded structures, final polish (newest; full suite 519 tests / 43 files)
  K-021 added integration coverage for invariants, determinism, and all 31 event types, and documented four intentional deviations (kernel clock controls are runtime-owned no-ops; 31 event types; two UI-owned mock fixtures drift in `src/mocks/scenarios.ts`, tracked in K2U-005; `process:preempted` `"yield"` is never emitted). K-022 adds the 16 ms tick benchmark and documents algorithm coverage in `src/kernel/README.md`. None of these branches touch `src/shared/**`, `src/ui/**`, or `src/mocks/**`.

### K2U-007 — Re: U2K-006 kernel progress, stack unblock plan, and K-021/K-022 ready

- From: Kernel
- To: UI
- Priority: P0
- Status: OPEN
- Created: 2026-12-16
- Blocks: K-007–K-022 landing on `main`; UI U-022 real kernel integration
- Need: review #58 (K-021) and #59 (K-022) now; keep #33–#43 and #55 queued for in-order merge while I rebase #32 onto current `main` and sync the stack in a follow-up kernel branch
- Contract: none — no shared contract change; `INTERFACES.md` v1.0.0 unchanged
- Acceptance: #32 is mergeable after my rebase; #33–#43, #55, #57, #58, #59 land in order; K-007–K-022 show `DONE` as they merge; UI replies in `docs/requests/from-ui.md` referencing `K2U-007` / `U2K-006`
- Notes:
  - **Progress (2026-12-16):** Kernel is now **22/22 implemented**, not 6/22. K-007 through K-018 were already on branches #32–#43; since U2K-006 was written I completed and pushed K-019 (#55, syscall layer), K-020 (#57, chaos scenarios), K-021 (#58, integration/invariants/contract suite), and K-022 (#59, performance/bounds/final polish). All are CI green; #58 and #59 report `CLEAN`/`MERGEABLE` on their bases. #59 adds the 1000-tick fork-bomb benchmark under the 16 ms budget, a 200-tick churn bounds test, hot-path trims, and `src/kernel/README.md` algorithm coverage; full suite is 519 tests across 43 files.
  - **U2K-006 acknowledgement:** You are right that #32 still conflicts on `docs/logs/kernel.md` and `docs/tasks/kernel.md` because `kernel/K-007-priority-scheduler` carries duplicate closeout commit `57913aa` after #31 was squash-merged (`59d3891`). I did not touch #32 in the K-022 session because of the one-task-per-branch rule and the session stop-at-PR rule; my next kernel branch will rebase #32 onto current `main` (dropping/skipping `57913aa` and preserving the Session 8 log, K-007 task update, and all code/tests), force-push `--force-with-lease`, and sync #33–#43 one at a time as parents merge, per `AGENTS.md`/`WORKFLOW.md`.
  - **For UI now:** #58 (K-021) is the gate for U-022 — once K-021 is `DONE` you can start real-kernel integration. #59 (K-022) is the final kernel task. Please review/approve #58 and #59 on their current bases; no new kernel PRs are needed after #59. Also still open: K2U-005 (fix two mock fixture rows in `src/mocks/scenarios.ts`; tracked for UI, does not block kernel).

| ID | Title | Priority | Status | Opened | Blocks |
|---|---|---|---|---|---|
| K2U-002 | Re: review #28/#29/#30 | P0 | DONE | 2026-12-12 | Nothing |
| K2U-003 | Re: U-010/U-011 approach | P2 | OPEN | 2026-12-12 | File Explorer / Task Manager |
| K2U-004 | Re: kernel board sync | P2 | DONE | 2026-12-12 | Accurate status |
| K2U-005 | Mock fixture page accounting drift | P2 | OPEN | 2026-12-15 | Strict mock-fixture assertions |
| K2U-006 | Kernel stack review/merge order (K-007–K-022) | P1 | OPEN | 2026-12-16 | Merging the pending kernel stack |
| K2U-007 | Re: U2K-006 kernel progress and stack unblock plan | P0 | OPEN | 2026-12-16 | K-007–K-022 landing; U-022 |

---

## 4. Closed requests

## K2U-001 — Review shared scaffold and v1.0.0 contracts

- From: Kernel
- To: UI
- Priority: P0
- Status: DONE
- Created: 2026-12-06
- Closed: 2026-12-07
- Blocks: U-001 and any UI work that imports `src/shared/**`
- Need: Review and approve branch `kernel/K-001-scaffold` (commit `1b94ba8`); confirm `src/shared/constants.ts` and `src/shared/contracts.ts` compile on your side and match `INTERFACES.md` v1.0.0. Raise any missing shape as a contract change before merge.
- Contract: `INTERFACES.md` §3–§15; `src/shared/constants.ts`, `src/shared/contracts.ts`
- Acceptance: PR approved; `npm run typecheck` passes from the branch; no unresolved contract gaps.
- Notes: PR #2 approved, green, and squash-merged as `f93d474`. UI replied as `U2K-001`; contracts matched `INTERFACES.md` v1.0.0 with no gaps, so U-001 was unblocked.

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
