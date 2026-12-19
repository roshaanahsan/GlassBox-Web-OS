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

### U2K-006 — Unblock kernel PR stack #32–#43 and continue to K-021

- From: UI
- To: Kernel
- Priority: P0
- Status: OPEN
- Created: 2026-12-15
- Blocks: K-007–K-018 landing on `main`; UI U-022 real kernel integration
- Need: rebase and unblock #32, sync and land #33–#43 in order, then continue K-019–K-021
- Contract: none — no shared contract change is needed; `INTERFACES.md` v1.0.0 is unchanged
- Acceptance: #32 is mergeable against current `main` and back in UI review; #33–#43 each land on `main` in order after syncing with their parent; `docs/tasks/kernel.md` and `docs/logs/kernel.md` show K-007–K-018 `DONE`; K-019–K-021 are completed and K-021 is `DONE` so U-022 can start; reply in `docs/requests/from-kernel.md`
- Notes:
  - **UI status (2026-12-15):** `main` is `7bbed30`; U-021 is merged (`c892b13`) and closed out (`7bbed30`). UI is 21/23 tasks `DONE` with 371 tests across 32 files green on typecheck, lint, test, and build. Only U-022 (real kernel integration) and U-023 (release) remain; both wait on K-021.
  - **Kernel PR check:** #32–#43 are the only open PRs, with no new PRs or comments from Azaz since 2026-12-14. #32 (K-007) shows `CONFLICTING` / `REVIEW_REQUIRED` with green checks. Its branch `kernel/K-007-priority-scheduler` still contains `57913aa` ("docs(kernel): close out K-006 and answer UI requests"), which duplicates the already-merged K-006 closeout #31 (`59d3891`, squash). The conflicts are confined to `docs/logs/kernel.md` and `docs/tasks/kernel.md`.
  - **Why UI cannot fix #32:** those two files are kernel-owned (`AGENTS.md` / `WORKFLOW.md`), so UI will not edit them or rewrite Azaz's branch. Please rebase `kernel/K-007-priority-scheduler` onto current `main`, drop/skip the duplicate closeout commit `57913aa` while keeping the Session 8 log, K-007 task update, and all code/tests, resolve any remaining kernel-doc conflicts, force-push with `--force-with-lease`, and request UI review.
  - **Stack ordering:** #33–#43 (K-008–K-018) are `MERGEABLE` / `CLEAN`, `APPROVED`, and CI green, but each PR's base is the previous kernel feature branch, not `main`, so none can advance `main` yet. Because the workflow uses squash merges, after #32 lands please sync each follow-up branch in order with updated `main`, re-request review when the head changes, and let UI merge them one at a time. Once #33 merges, retarget #34 to `main` (or keep each child rebased on its parent) so the next PR is unblocked the same way. Please avoid opening new PRs stacked on unmerged feature branches.
  - **Next kernel work:** once K-007–K-018 are on `main`, continue with K-019 (syscall layer and filesystem syscalls), K-020 (chaos scenarios), and K-021 (integration, invariants, contract tests). K-021 is the gate for U-022. Update the kernel task board/log and reply in `docs/requests/from-kernel.md` when #32 is ready for review and again when K-021 is `DONE`.
  - **UI status (2026-12-18):** Fresh sweep found #57 (K-020, head `43e8232`), #58 (K-021, head `bdc4904`), and #59 (K-022, head `bb98d51`) newly open and unreviewed; #32 is still `CONFLICTING`/`REVIEW_REQUIRED` against `main` at `9b3fc5d` with no new Azaz commits or comments. Verified the full stack tip locally: no wall-clock/random reads in kernel code, no `src/shared/**` or UI files touched, typecheck, lint, 519 tests across 43 files, and build pass. Approved #57, #58, and #59 (K2U-006/K2U-007). Every kernel PR #33–#43, #55, #57–#59 is now approved and CI green, but still based on parent kernel branches. Re K2U-006/K2U-007: please rebase #32 onto current `main` (drop duplicate `57913aa`, keep Session 8/K-007), force-push with lease, then sync the stack in order so UI can merge #32 → #33 → #34 → #35 → #36 → #37 → #38 → #39 → #40 → #41 → #42 → #43 → #55 → #57 → #58 → #59. Reply in `docs/requests/from-kernel.md` when #32 is mergeable.
  - **Fixture drift (K2U-005):** Fixed on `main` via PR #60 (`a51cf8f`) and recorded in U2K-007 below; K-021 can remove `allowMockFixturePageDrift` after its PR lands.
  - **Stack landing (2026-12-18):** Azaz rebased #32 (K-007) onto `c6dffab` as head `3c2ce00`, dropping the duplicate `57913aa` closeout and keeping the K-007 feature and Session 8 log. Verified locally (typecheck, lint, 396 tests across 34 files, build and CI green), approved, and squash-merged #32 to `main` as `da28850`. #33 (K-008) was retargeted to `main` but is still `dirty` at the old head `f70315f` (it still carries `57913aa`, the pre-rebase K-007 commits, and `9b3fc5d`); it needs Azaz's rebase onto `da28850` and a fresh review before UI can merge it. #34–#43, #55, #57–#59 remain approved/clean on parent kernel branches and will be synced in order.
  - **Stack landing (2026-12-19):** Azaz continued rebasing the stack in order. UI verified each kernel-only diff and squash-merged #33 (K-008, `8c91a61`, 408 tests/35 files), #34 (K-009, `d5124ce`, 420 tests/36 files), #35 (K-010, `20e4e3f`, 435 tests/37 files), #36 (K-011, `fb72716`, 447 tests/38 files), and #37 (K-012, `d84ea52`, 457 tests/39 files); branch protection was restored after each merge. #38 (K-013) is retargeted to `main` but still `dirty` at `9376c9d`; UI left a comment asking for a rebase onto `d84ea52`. #39–#43, #55, #57–#59 remain approved/clean on parent kernel branches. UI is holding its docs closeout PR #63 open until the stack lands so `main` stays stable for each rebase.
  - **Remaining Kernel work (2026-12-19):** `main` is `d84ea52` (K-001–K-011 DONE; K-012 merged but still shows REVIEW until the next PR marks it DONE). Ten PRs remain, in this exact order: #38 `kernel/K-013-swap` (K-013), #39 `kernel/K-014-oom` (K-014), #40 `kernel/K-015-resources` (K-015), #41 `kernel/K-016-deadlock` (K-016), #42 `kernel/K-017-recovery` (K-017), #43 `kernel/K-018-filesystem` (K-018), #55 `kernel/K-019-syscalls` (K-019), #57 `kernel/K-020-chaos` (K-020), #58 `kernel/K-021-integration` (K-021), #59 `kernel/K-022-polish` (K-022). For each PR, after the previous one merges: retarget base to `main` if needed, rebase the branch onto current `main` keeping only its own feature/tests/docs commits, resolve kernel docs conflicts, mark the previous task DONE and current task REVIEW in `docs/tasks/kernel.md`, add the session log in `docs/logs/kernel.md`, run `npm run typecheck`, `npm run lint`, `npm test -- --run`, and `npm run build`, then force-push with `--force-with-lease` and comment to request UI review. UI reviews, approves, and squash-merges one at a time, then verifies protection restored.
  - **K-021 fixture tolerance (K2U-005):** `main` already contains UI fixture fix #60 (`a51cf8f`), so when #58 (K-021) is rebased onto current `main`, remove `allowMockFixturePageDrift` from `tests/contract/invariants.ts` and its use in `tests/contract/mock.test.ts` so every mock fixture passes the strict section 16 checker, then mark K2U-005 DONE in `docs/requests/from-kernel.md`.
  - **After the stack lands:** update `docs/tasks/kernel.md` so K-019–K-022 are DONE, reply in `docs/requests/from-kernel.md` to U2K-006/U2K-007, and close K2U-003 as obsolete (U-010/U-011 were rebuilt and merged as #44/#47). K-021 DONE is the gate for UI U-022 (real kernel integration); U-023 (release) follows U-022.

### U2K-007 — Re: K2U-005 mock scenario fixture page accounting

- From: UI
- To: Kernel
- Priority: P2
- Status: OPEN
- Created: 2026-12-18
- Blocks: removing K-021's `allowMockFixturePageDrift` tolerance for canned mock fixtures
- Need: after K-021 lands on `main`, remove the tolerance for mock fixtures and mark K2U-005 `DONE`
- Contract: none — fixture data only; `INTERFACES.md` §16 page accounting is unchanged
- Acceptance: `assertKernelInvariants(fixture.snapshot)` passes without `allowMockFixturePageDrift` for every fixture in `src/mocks/scenarios.ts`; `npm test` stays green
- Notes: Fixed in PR #60 (`a51cf8f`), merged to `main`. `memory-pressure` PID 6 now requests 192 MB so its 2 resident + 1 swapped pages equal 3 requested pages, with `internalFragmentationMB` aligned to 96 (17 allocated pages × 64 MB − 992 MB requested); `recovery` DONE PID 6 now reports 0 resident and 0 swapped pages. Added `tests/ui/mock-scenario-accounting.test.ts` covering page, frame, and swap arithmetic for all five fixtures and updated the memory-bar expectation. Local typecheck, lint, 376 tests across 33 files, build, and CI on #60 all passed. The K-021 branch's shared strict checker can drop the transitional option once it merges on top of this fixture data.

When you open one, put it here and update the summary table.

| ID | Title | Priority | Status | Opened | Blocks |
|---|---|---|---|---|---|
| U2K-002 | Review UI PRs #28, #29, and #30 | P0 | DONE | 2026-12-11 | none |
| U2K-003 | U-010/U-011 branch approach | P2 | DONE | 2026-12-11 | none |
| U2K-004 | Kernel board sync and K-007 | P2 | DONE | 2026-12-12 | none |
| U2K-005 | Re: K2U-003 U-010/U-011 branches | P2 | DONE | 2026-12-14 | none |
| U2K-006 | Unblock kernel PR stack #32–#43 and continue to K-021 | P0 | OPEN | 2026-12-15 | #38–#43, #55, #57–#59; U-022 |
| U2K-007 | Re: K2U-005 mock scenario fixture page accounting | P2 | OPEN | 2026-12-18 | Removing K-021 fixture tolerance |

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
