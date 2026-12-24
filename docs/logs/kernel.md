# Kernel Owner — Session Log

| Field | Value |
|---|---|
| Document ID | GBW-LOG-K-001 |
| Owner | Azaz Haider Naqvi (Kernel Owner) |
| Writer | Kernel Owner only |
| Reader | Both owners |
| Format | Append-only, newest at the bottom |
| Related | `tasks/kernel.md`, `requests/from-kernel.md`, `WORKFLOW.md` |

---

## 1. Rules

- One entry per working session.
- Keep it short: what changed, what was decided, what is next.
- Do not log every command; Git history and PRs hold the detail.
- Always include the branch and commit/PR.
- Record blockers and the request ID that unblocks you.
- Never edit or delete another owner's log.
- Archive entries older than the current milestone to `docs/logs/archive/kernel-<milestone>.md` if this file exceeds ~500 lines.

### Entry template

```markdown
## YYYY-MM-DD — Session N

- Branch: kernel/K-00x-short-name
- Done: ...
- Decisions: ...
- Tests: ...
- Commit/PR: ...
- Requests handled: ...
- Requests opened: ...
- Blockers: ...
- Next: ...
```

---

## 2. Entries

### 2026-12-05 — Session 0 — Repository baseline

- **Branch:** `main`
- **Done:** Documentation baseline created: PRD, feature specification, architecture, interface contracts, OS concepts/viva guide, workflow, AI rules, decision log, and both task boards. Repository initialised and pushed; collaborator access confirmed.
- **Decisions:** Kernel is pure TypeScript and tick-driven; UI observes snapshots and events; contracts frozen at v1.0.0; single-instance resources; 16 frames of 64 MB; dark theme first.
- **Tests:** None yet — no application code.
- **Commit/PR:** Documentation commits on `main` (no feature PR yet).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** Role assignment (Kernel vs UI) still to be confirmed by the two owners.
- **Next:** Kernel Owner confirms role, reviews `INTERFACES.md`, and starts **K-001 — Shared scaffold and contracts**.

### 2026-12-05 — Role assignment

- **Branch:** `main`
- **Done:** Roles confirmed by both owners. **Azaz Haider Naqvi is Kernel Owner**; **Roshaan Ahsan is UI Owner and Repository Owner**. Recorded in `DECISIONS.md` D-038, `README.md`, and `WORKFLOW.md`.
- **Decisions:** Shared scaffold and CI remain Build Owner work for M0 (Kernel Owner), with UI Owner review.
- **Commit/PR:** Documentation commit on `main`.
- **Blockers:** none.
- **Next:** Start **K-001 — Shared scaffold and contracts** on `kernel/K-001-scaffold`; announce the shared PR in `docs/requests/from-kernel.md`.

---

### 2026-12-05 — Session 0 — UI baseline

- **Branch:** `main`
- **Done:** UI task board created with 23 tasks mapped to milestones. Runtime, mock-kernel, desktop, apps, X-Ray, integration, and release work sequenced. Interface contracts reviewed against the planned panels.
- **Decisions:** UI builds against a contract-compliant mock kernel from day one; no kernel imports; window geometry is UI state; dark theme first.
- **Tests:** None yet — no application code.
- **Commit/PR:** Documentation commits on `main`.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** Role assignment still to be confirmed; mock kernel depends on K-001 contracts.
- **Next:** UI Owner confirms role, reviews `INTERFACES.md`, and starts **U-001 — App shell, layout, design tokens** once K-001 lands.

### 2026-12-06 — Session 1 — K-001 shared scaffold

- **Branch:** `kernel/K-001-scaffold`
- **Done:** Initialised npm + Vite + React + TypeScript + Vitest + ESLint (flat) + Prettier. Added `src/shared/constants.ts` (§3) and `src/shared/contracts.ts` (§4–§15, including `DEFAULT_WORKLOAD_PROFILES` and `DEFAULT_KERNEL_CONFIG`), strict `tsconfig.json`, minimal `index.html`, `src/main.tsx`, `src/App.tsx`, placeholder `tests/contract/contract.test.ts`, and GitHub Actions CI.
- **Decisions:** Kept `src/shared` limited to the frozen contract; contract tests assert the constants, workload profiles, event union, and the no-React-import rule. Deferred the optional `@kernel`/`@shared`/`@ui` path aliases until both owners agree. The local PowerShell npm shim is blocked by execution policy, so checks ran through `npm.cmd`; CI is unaffected. `no-empty-object-type` is relaxed only for `contracts.ts` because §12 intentionally uses `{}`.
- **Tests:** `npm ci`; `npm run typecheck`; `npm run lint`; `npm test` (8 contract tests); `npm run build` — all pass locally. CI on PR #2 also passes (run `47662526530`).
- **Commit/PR:** `1b94ba8` / [#2](https://github.com/roshaanahsan/GlassBox-Web-OS/pull/2)
- **Requests handled:** None.
- **Requests opened:** `K2U-001` — review the shared scaffold and contracts.
- **Blockers:** Waiting on UI Owner review and CI on the PR.
- **Next:** After K-001 merges, start **K-002 — Event bus, config, kernel facade skeleton** on `kernel/K-002-event-bus`.

### 2026-12-06 — K-001 merged

- **Branch:** `docs/K-001-done`
- **Done:** K-001 merged to `main` as `f93d474` (PR #2). Task board marks K-001 `DONE` and ticks the UI review box.
- **Tests:** CI on PR #2 passed; this follow-up changes docs only.
- **Commit/PR:** Docs-only follow-up on `docs/K-001-done`.
- **Requests handled:** None; `K2U-001` stays `OPEN` until a reply appears in `from-ui.md`.
- **Blockers:** none.
- **Next:** start **K-002 — Event bus, config, kernel facade skeleton** on `kernel/K-002-event-bus`.

### 2026-12-07 — K2U-001 closed

- **Branch:** `docs/K2U-001-done`
- **Done:** Read `U2K-001` in `from-ui.md`; contracts matched `INTERFACES.md` v1.0.0 with no gaps. `K2U-001` marked `DONE` and moved to closed requests.
- **Tests:** None — docs only.
- **Commit/PR:** Docs-only follow-up on `docs/K2U-001-done`.
- **Requests handled:** `K2U-001`.
- **Blockers:** none.
- **Next:** start **K-002 — Event bus, config, kernel facade skeleton** on `kernel/K-002-event-bus`.

## 2026-12-07 — Session 2 — K-002 event bus and facade

- **Branch:** `kernel/K-002-event-bus`
- **Done:** `createConfig` with §15 validation; typed event bus with monotonic `seq` and a bounded ring buffer; narrative logger helper; `createKernel` facade with `boot()`/`reset()`, cached skeleton snapshot, snapshot and event subscriptions, and placeholder actions returning `NOT_IMPLEMENTED`. 33 kernel tests across config, event bus, and facade.
- **Decisions:** Events and payloads are frozen on emit; `reset()` clears history but keeps `seq` monotonic; the skeleton snapshot already has `FRAME_COUNT` empty frames and R1–R3 so later invariants hold from boot; pause/step/speed and scheduler/policy actions remain explicit no-ops until their tasks.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (44 passing), and `npm run build` pass locally.
- **Commit/PR:** `418d13e` / [#7](https://github.com/roshaanahsan/GlassBox-Web-OS/pull/7)
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None; waiting for UI review.
- **Next:** After K-002 merges, start **K-003 — Tick lifecycle and boot/reset** on `kernel/K-003-tick`.

### 2026-12-07 — K-002 merged

- **Branch:** `docs/K-002-done`
- **Done:** K-002 merged to `main` as `aa1fe01` (PR #7); the task board marks it `DONE`. No code changed in this follow-up.
- **Tests:** CI on PR #7 passed; this follow-up is docs only.
- **Commit/PR:** Docs-only follow-up on `docs/K-002-done`.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Start **K-003 — Tick lifecycle and boot/reset** on `kernel/K-003-tick`.

## 2026-12-07 — Session 3 — K-003 tick lifecycle

- **Branch:** `kernel/K-003-tick`
- **Done:** `src/kernel/clock.ts` (booted flag, integer tick, guarded `advance()`, reset to tick 0 while booted); `createKernel()` now exposes `tick()`; `TICK_PHASES` drives the §6.2 order (resolve completions → freeze check → scheduler → execute → post-tick → deadlock check → stats/timeline → publish); frozen ticks record an idle slice and still publish; `kernel:tick` is the last event and reports `eventCount`; `reset()` clears stats/timeline/PID/freeze state and emits `kernel:reset` then `kernel:booted`; 11 tests in `tests/kernel/tick.test.ts`.
- **Decisions:** `eventCount` counts the events emitted before the summary, so an idle tick reports `0` and the summary never counts itself. The snapshot is rebuilt after the summary so `lastEventSeq` equals its `seq`, while `subscribe` still fires only once the snapshot is ready. Pause/speed/step remain runtime-owned (§6.3) and are explicit facade no-ops. The phase bodies are empty seams for K-004–K-017.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (74 passing), and `npm run build` pass locally.
- **Commit/PR:** `8ae6231` / [#10](https://github.com/roshaanahsan/GlassBox-Web-OS/pull/10)
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None; waiting for UI review.
- **Next:** After K-003 merges, start **K-004 — PCB, process manager, spawn/kill/states** on `kernel/K-004-process-manager`.

### 2026-12-07 — K-003 merged

- **Branch:** `kernel/K-003-tick`
- **Done:** K-003 merged to `main` as `8ae6231` (PR #10) after syncing `main` into the branch (`a13c831`) and confirming the kernel/docs diff against `07ca3f2` was empty. The squash commit supersedes `ecec741`; the task board now marks K-003 `DONE`.
- **Tests:** CI on PR #10 passed; this follow-up is docs only.
- **Commit/PR:** Docs-only close-out folded into `kernel/K-004-process-manager`.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Start **K-004 — PCB, process manager, spawn/kill/states** on `kernel/K-004-process-manager`.

### 2026-12-08 — Session 4 — K-004 process manager

- **Branch:** `kernel/K-004-process-manager`
- **Done:** Added `src/kernel/process/pcb.ts` (PCB factory with workload defaults, priority clamping, immutable snapshot/summary clones) and `src/kernel/process/process-manager.ts` (`Map<Pid, PCB>`, monotonic PIDs, ready queue, current PID, five-state transition helper, spawn/kill/exit, DONE reaping, free-hook seam). Wired the facade: `spawnApp`, `closeApp`, the process syscalls (`spawn`, `exit`, `kill`, `yield`, `getpid`, `gettime`, `listProcesses`), snapshot process/queue state, and DONE reaping in tick step 3. Facade mutations now refresh the snapshot only when the action emitted events.
- **Decisions:** The process limit counts live (non-DONE) processes, so a retained DONE row never blocks a new spawn. `kill` maps `oom`/`deadlock` to matching exit reasons and stays idempotent for DONE. DONE rows retire after `DONE_RETENTION_TICKS` measured from `finishedAtTick`. The CPU owner is captured before execution so a process killed in a later phase still gets credit for the tick (§6.2). PIDs restart at reset because that ends the simulated session. K-019 will replace the incremental syscall dispatcher with the validated syscall layer.
- **Tests:** `tests/kernel/process-manager.test.ts` (28 tests) covers spawn defaults/PID monotonicity, limit, transitions, kill/exit/idempotency, CPU clearing, DONE retention, free hooks, reset, and facade wiring. Full local suite 130 tests; typecheck, lint, and build pass. Updated the stale skeleton test in `tests/kernel/kernel.test.ts` now that `spawnApp` is implemented.
- **Commit/PR:** `0dd1161` / [#13](https://github.com/roshaanahsan/GlassBox-Web-OS/pull/13)
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** After K-004 merges, start **K-005 — Workload profiles and per-tick execution** on `kernel/K-005-workload`.

### 2026-12-08 — K-004 merged

- **Branch:** `kernel/K-004-process-manager`
- **Done:** K-004 merged to `main` as `e5a76d7` (PR #13, squash) after Roshaan synced `main` into the branch and re-ran CI. CI green with 136 tests; no contract changes or review blockers; remote branch deleted. K-004 is now `DONE`.
- **Tests:** CI on PR #13 passed; this follow-up is docs only.
- **Commit/PR:** Docs-only close-out folded into `kernel/K-005-workload`.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Start **K-005 — Workload profiles and per-tick execution** on `kernel/K-005-workload`.

### 2026-12-08 — Session 5 — K-005 workload execution

- **Branch:** `kernel/K-005-workload`
- **Done:** Added `src/kernel/process/workload.ts` (profile lookup, override resolution, priority clamping moved out of the PCB). The PCB now stores `idleTicks`, `memoryAccessEveryTicks`, and `accessCounter`. The process manager gained `accrueWaitTicks`, `wakeCompleted`, `executeCurrent`, and the `onMemoryAccess` hook. Facade tick step 3 now accrues wait time and wakes I/O sleeps; step 6 executes the RUNNING process, and CPU attribution comes from the PID that actually ran (Roshaan's integration note: `executeCurrent` re-checks the RUNNING state and clears a stale current PID instead of running a WAITING/DONE process).
- **Decisions:** `waitTicks` counts READY as well as WAITING because both are non-running time (matches the mock kernel and F-037). Waking resets `remainingTicks` to `burstTicks` and `quantumUsed` to 0; `accessCounter` persists across bursts so the memory cadence is continuous. The memory hook receives `virtualPage = (pid + accessIndex) % ceil(memoryMB / frameSizeMB)`, so K-011 only has to map the page. `DEFAULT_WORKLOAD_PROFILES` stays in the shared contract and is re-exported from `workload.ts`, so the UI and mock keep reading one table.
- **Tests:** `tests/kernel/workload.test.ts` (13 tests) covers the exact profile table, overrides and clamping, burst → wait → wake for all five apps, a second burst, `waitTicks` accounting, no execution while WAITING/DONE, the memory-hook interval, and facade wiring. Full local suite 165 tests; typecheck, lint, and build pass.
- **Commit/PR:** `252643d` / [#15](https://github.com/roshaanahsan/GlassBox-Web-OS/pull/15)
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** After K-005 merges, start **K-006 — Round Robin scheduler and dispatch** on `kernel/K-006-round-robin`.

### 2026-12-10 — K-005 merged

- **Branch:** `kernel/K-005-workload`
- **Done:** K-005 merged to `main` as `14d3109` (PR #15, squash) after Roshaan approved it and I merged `main` (the X-Ray stack, `b1d2c54`) into the branch so the strict up-to-date rule was satisfied. CI green with 238 tests on the merged head; no contract changes; remote branch deleted. K-005 is now `DONE`.
- **Tests:** CI on PR #15 passed after the merge; this close-out is docs only and rides with K-006.
- **Commit/PR:** Docs-only close-out folded into `kernel/K-006-round-robin`.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Start **K-006 — Round Robin scheduler and dispatch** on `kernel/K-006-round-robin`.

### 2026-12-10 — Session 6 — K-006 round robin

- **Branch:** `kernel/K-006-round-robin`
- **Done:** Added `src/kernel/scheduler/scheduler.ts` (re-exports the shared `Scheduler` contract and projects a PCB into `SchedulableProcess`), `round-robin.ts` (FIFO `pickNext`, `shouldPreempt` always false, stateless `reset`), and `index.ts` (factory keyed on `SchedulerAlgorithm`). The process manager gained `schedulables()`, which projects the ready queue in FIFO order and skips stale entries. Facade tick step 5 now preempts on `quantumUsed >= quantumTicks`, re-queues at the tail, dispatches the queue head, resets `quantumUsed`, counts `contextSwitches`, and emits `process:dispatched` / `process:preempted` plus a `scheduler` narrative log line on each decision.
- **Decisions:** The kernel owns the ready queue and quantum counter; the strategy only answers "who next" and "should the current one stop", exactly as ARCHITECTURE §6.4 splits it. Preemption followed by dispatch happens inside one step-5 pass, so a quantum boundary still runs exactly one process in that tick. `quantumUsed` resets on dispatch (and is zeroed on preemption) so a READY row never shows a spent quantum. `createScheduler` throws for `PRIORITY`/`SJF` instead of silently running Round Robin under the wrong name; `setScheduler` and `scheduler:changed` stay for K-007, which also restores the `PRIORITY` snapshot assertion in `tests/kernel/kernel.test.ts`.
- **Tests:** `tests/kernel/scheduler.test.ts` (15 tests) covers the factory guard, FIFO pick, three-process rotation at ticks 1/5/9/13, a configured quantum of 2, preemption reason plus `quantum-expired` state change, tail re-queue order `[3, 1]`, no duplicate queue entries over 40 ticks, idle slices, a sleeping process staying off the CPU until its wake tick, context-switch counting, no `scheduler:changed`, and reset. Updated the K-005 facade test that asserted a READY process never runs, now that step 5 dispatches it. Full suite 273 tests; typecheck, lint, and build pass.
- **Commit/PR:** `c3c3206` (feature) + `f31653c` (docs) / [#27](https://github.com/roshaanahsan/GlassBox-Web-OS/pull/27); review requested from UI.
- **Requests handled:** None.
- **Requests opened:** None; every event and payload used is already in `INTERFACES.md` v1.0.0.
- **Blockers:** None.
- **Next:** After K-006 merges, start **K-007 — Priority scheduler, preemption, live switch** on `kernel/K-007-priority-scheduler`.

### 2026-12-12 — Session 7 — K-006 merged and UI review sweep

- **Branch:** `docs/kernel-K-006-closeout` (docs only).
- **Done:** K-006 merged to `main` as `428fab6` (PR #27, squash) after Roshaan reviewed it and synced the branch with `main`. That same day I reviewed and merged the UI stack one PR at a time: #28 U-009 closeout → `fdadfae`, #29 U-018 simulation controls → `afb56bc`, #30 U-020 responsive drawer → `62938d1`. Each branch was synced with `main` during review (merge commit, no force-push), conflicts were resolved in the UI docs only, and CI was green on every merged head. `main` now carries 315 tests.
- **Decisions:** Merged strictly in order so each squash did not invalidate the next PR's approval; every UI PR was re-run locally (typecheck, lint, tests, build) before approval, not just trusted from CI. Reviewed U-018 against the contract: the controls read every value from `RuntimeSnapshot`, Step is disabled unless paused, chaos guards mirror the host rules, and `ActionResult` errors are surfaced in a `role="alert"` instead of being swallowed. Noted that `setScheduler`/`setPageReplacement` are still silent `void` stubs (only `injectChaos` returns `NOT_IMPLEMENTED`); the UI docs wording will be corrected by UI. K-006's `createScheduler` guard still throws for `PRIORITY`/`SJF`, which K-007 replaces.
- **Tests:** Docs only in this branch. Last code gate on `main` (`62938d1`): typecheck, lint, 315 tests, build all pass.
- **Commit/PR:** PR pending (docs only): K-006 → DONE, this log, and replies K2U-002..K2U-004.
- **Requests handled:** U2K-002 (review #28/#29/#30), U2K-003 (U-010/U-011 approach — recommended rebuilding later, human decides), U2K-004 (kernel board sync).
- **Requests opened:** K2U-002, K2U-003, K2U-004 in `docs/requests/from-kernel.md`.
- **Blockers:** This docs PR needs one UI review. No technical blocker for K-007.
- **Next:** Start **K-007 — Priority scheduler, preemption, live switch** on `kernel/K-007-priority-scheduler`; restore the `PRIORITY` snapshot assertion and wire `setScheduler` + `scheduler:changed`.

### 2026-12-12 — Session 8 — K-007 priority scheduler and live switch

- **Branch:** `kernel/K-007-priority-scheduler`, stacked on `docs/kernel-K-006-closeout` (PR #31) because Roshaan was busy and the closeout still needs one review; retargets to `main` after #31 merges.
- **Done:** Added `src/kernel/scheduler/priority.ts` (lowest numeric priority wins, ties by `arrivalTick` then `pid`; `shouldPreempt` true only for a strictly higher-priority ready process). The factory now builds `PRIORITY` instead of throwing; only `SJF` still throws until K-008. The facade keeps a swappable `scheduler`, applies the Round Robin quantum only while RR is active, and implements `setScheduler`: same-algorithm is a no-op, a real switch emits `scheduler:changed` + a `kernel:log` line, a switch to Priority re-evaluates immediately and preempts with reason `scheduler-switch`, and a switch to an unimplemented policy logs a warning and is ignored rather than throwing into the UI. `reset()` restores `defaultScheduler`. Restored the `PRIORITY` snapshot assertion in `tests/kernel/kernel.test.ts` and removed the K-006 throw expectation for `PRIORITY` in `tests/kernel/scheduler.test.ts`.
- **Decisions:** Priority is not time-sliced: the quantum applies only to RR, so a priority process runs until it blocks, finishes, or is outranked. A new higher-priority arrival preempts at step 5 of the next tick, giving one whole tick of execution to the new process; the switch itself preempts but does not dispatch, matching ARCHITECTURE §8.2 ("possible preemption event → next tick dispatch changes") and the mock kernel. Switching away from Priority zeroes nothing and forces nothing; RR first applies at the next scheduling point. The `createScheduler` throw is caught only in `setScheduler` (user input, `void` return) — a misconfigured `defaultScheduler` still fails loudly at construction.
- **Tests:** `tests/kernel/scheduler-priority.test.ts` (19 tests): strategy ordering and tie-breaks, non-READY filtering, strict-preemption rule, factory construction, most-important-first dispatch, preemption on arrival with claimed CPU slices, no preemption on a tie, no quantum slicing under Priority, documented starvation, `scheduler:changed` payload + log, immediate re-evaluation on switch, no preemption when Priority finds nothing more important, no forced preemption switching away, RR applying at the next point, SJF switch ignored with a warning, same-algorithm no-op, and reset restoring the configured policy. Full suite 335 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #31).
- **Requests handled:** U2K-004 (board sync, in #31).
- **Requests opened:** None.
- **Blockers:** #31 and this stacked PR both need one UI review.
- **Next:** After K-007 merges, start **K-008 — SJF scheduler** on `kernel/K-008-sjf`; then K-009 statistics.

### 2026-12-12 — Session 9 — K-008 SJF scheduler

- **Branch:** `kernel/K-008-sjf`, stacked on `kernel/K-007-priority-scheduler` (PR #32), which is itself stacked on #31. Retargets to `main` as the earlier PRs merge.
- **Done:** Added `src/kernel/scheduler/sjf.ts`: smallest `remainingTicks` wins, ties break by `arrivalTick` then `pid`, non-`READY` rows are ignored, and `shouldPreempt` always returns `false`. The factory now builds `SJF`; all three contract algorithms construct, so the "unimplemented policy" warning path in `setScheduler` is dormant but kept for future algorithms. The facade needed no new branch: K-007's quantum guard already applies slicing only to `ROUND_ROBIN`, so SJF is non-preemptive. Restored the `SJF` configured-policy assertion in `tests/kernel/kernel.test.ts`, replaced the K-008 factory-throw expectation with a build assertion, and moved the now-obsolete "SJF switch is ignored" test out of `scheduler-priority.test.ts`.
- **Decisions:** This is short-job-first, not shortest-remaining-time-first. `pickNext` sees the remaining burst because the kernel re-asks only when the CPU is free; there is no re-evaluation inside a burst, and a shorter job that arrives mid-burst waits for the next scheduling point. That is the behaviour FEATURES F-035 asks for, and it keeps the strategy a pure, stateless `pickNext`/`shouldPreempt` pair like RR and Priority. Switching to SJF follows the same rule as RR: `scheduler:changed` + log, no forced preemption, new policy applied at the next scheduling point.
- **Tests:** `tests/kernel/scheduler-sjf.test.ts` (13 tests): smallest remaining first, remaining-vs-original distinction, deterministic tie-breaks, non-`READY` filtering, never preempts, empty queue, factory construction, shortest-ready dispatch independent of spawn order, no preemption when a shorter job arrives, no quantum slicing, RR-vs-SJF dispatch order on the same workload, switch emits `scheduler:changed` without preemption, and reset restoring the configured policy. Kernel suite 132 tests; full suite 347 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #32).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31, #32, and this stacked PR each need one UI review; merge in order.
- **Next:** After K-008 merges, start **K-009 — Stats, CPU timeline, narrative log** on `kernel/K-009-stats`.

### 2026-12-12 — Session 10 — K-009 statistics, CPU timeline, narrative log

- **Branch:** `kernel/K-009-stats`, stacked on `kernel/K-008-sjf` (PR #33), which is stacked on #32 and #31. Retargets to `main` as the earlier PRs merge.
- **Done:** Added `src/kernel/stats/stats.ts` as the single owner of `KernelStatsSnapshot` and the CPU timeline. Event-derivable counters subscribe to the bus (`process:created`, `process:dispatched`, `process:killed` with `killedBy: "oom"`, `memory:page-fault`, page swap out/in, `deadlock:detected`, `deadlock:recovered`), so later memory/OOM/deadlock tasks raise them by emitting their contract events. The facade records one CPU slice per tick and completion averages through a `processManager.onFree` hook that reads the PCB's `waitTicks` and finished/arrival ticks. Timeline stays capped at `config.cpuTimelineLimit` (120). Added narrative `kernel:log` lines for burst completion and wake-up in the process manager; dispatch, preemption, kill, and scheduler-switch lines already existed. Removed the facade's inline zero-stats object, timeline array, and dispatch counter increment.
- **Decisions:** Statistics are pull-based for the snapshot and push-based for events: the recorder never reads subsystem state, and subsystems never know stats exist. Completion is recorded from the free hook rather than `process:exited` because the exit event does not carry `waitTicks`, and the hook also covers killed, OOM, and deadlock terminations the same way the mock kernel counts them. `processesCompleted` therefore counts every termination, matching mock parity. `reset()` zeroes counters, sums, and timeline. Timeline push is capped on insert so a long run cannot grow the array, and ticks stay strictly increasing because exactly one slice is appended per unfrozen tick.
- **Tests:** `tests/kernel/stats.test.ts` (12 tests): created/dispatch counts from events, failed spawns ignored, busy+idle equals the clock, zero/non-NaN averages before completion, wait/turnaround accumulation across two completions, survival across DONE reaping, timeline cap and strict tick increase, busy/idle PID slices, one log line per dispatch/preemption, burst-complete and wake-up lines, subsystem event counters, and reset. Kernel suite 144 tests; full suite 359 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #33).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31, #32, #33, and this stacked PR each need one UI review; merge in order.
- **Next:** After K-009 merges, start **K-010 — Frame allocator, paging, page tables** on `kernel/K-010-paging`.

### 2026-12-12 — Session 11 — K-010 frame allocator, paging, page tables

- **Branch:** `kernel/K-010-paging`, stacked on `kernel/K-009-stats` (PR #34), which is stacked on #33, #32, and #31. Retargets to `main` as the earlier PRs merge.
- **Done:** Added `src/kernel/memory/memory-manager.ts`: 16 frames of 64 MB, one page table per process, ascending-frame allocation that rounds MB up to pages, trusty `free(pid)`, `pageStats`, `snapshot`, `invariants`, and `reset`. `memory:allocated` carries requested/allocated MB, frame indices, and per-allocation internal fragmentation; `memory:freed` carries freed MB and frame indices; both also emit narrative `kernel:log` lines. The process manager gained optional `allocateMemory` and `pageStats` dependencies, so a spawn reserves frames before the PCB is visible (a failed reservation returns `OUT_OF_MEMORY` and creates no process) and `ProcessSnapshot.residentPages`/`swappedPages` are projected from the page table. The kernel creates memory before the process manager, frees frames through `processManager.onFree`, and builds the snapshot memory block from `memory.snapshot()`. Removed the facade's placeholder frame builders and zeroed memory object.
- **Decisions:** K-010 deliberately does not evict: when the free frames cannot satisfy a request it returns `OUT_OF_MEMORY` without mutating anything, leaving victim selection and page faults to K-011 and swapping to K-013. Allocation is all-or-nothing and frames are chosen in index order so tests and replays are deterministic. A duplicate `allocate` for the same PID is rejected rather than treated as a grow; growth belongs to the `alloc` syscall path in K-019. Internal fragmentation is summed per process and clamped at zero, external stays 0 because paging has no external holes. `invariants()` is the reusable checker future memory tasks and K-021 integration tests will call after every fault/eviction.
- **Tests:** `tests/kernel/memory.test.ts` (15 tests): initial totals, rounding and internal fragmentation, per-process frame separation and page counts, free event/indices, full-memory `OUT_OF_MEMORY`, no partial allocation, invalid/duplicate requests, aggregate fragmentation, zero-MB allocation, reset; plus kernel wiring for spawn allocation, close-time free, spawn failure once frames run out and recovery after a close, reset freeing all frames, and snapshot consistency. Kernel suite 159 tests; full suite 374 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #34).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31, #32, #33, #34, and this stacked PR each need one UI review; merge in order.
- **Next:** After K-010 merges, start **K-011 — Memory access, page faults, FIFO** on `kernel/K-011-page-faults`.

### 2026-12-13 — Session 12 — K-011 page faults, FIFO eviction

- **Branch:** `kernel/K-011-page-faults`, stacked on `kernel/K-010-paging` (PR #35), which is stacked on #34 → #33 → #32 → #31. Retargets to `main` as the earlier PRs merge.
- **Done:** Added `src/kernel/memory/page-replacement.ts` (the contract's `PageReplacementPolicyImpl`, a pure victim chooser) and `src/kernel/memory/fifo.ts` (oldest `loadTick`, ties by frame index, ignores free frames). `memory-manager.ts` gained `access(pid, page)`: resident hits update page/frame `lastAccessTick` silently; invalid process/page returns `INVALID_ARGUMENT`; non-resident pages load into the lowest free frame or evict another process's FIFO victim, increment `pageFaults` once, emit `memory:page-fault` with the frame and optional `evicted` triple, and log a narrative line. Allocation now follows ARCHITECTURE §6.6 and evicts via FIFO when free frames run out, failing only when the request exceeds the 16 frames. The kernel forwards the process manager's existing interval hook to `memory.access`; the process manager already computed `(pid + accessIndex) % pageCount` from each profile.
- **Decisions:** K-011 evicts without a swap area, so a victim becomes `SWAPPED` with `swapSlot: null` and reloads on demand; contents are simulated, and K-013 fills in slots and tightens the invariant. Faulting processes never evict their own pages (mock parity, avoids instant self-thrash), and ties prefer the lower frame index so one allocation's pages evict in order. Allocation-time eviction changes K-010's "full memory fails" behaviour to mock/architecture behaviour; over-capacity requests still fail without partial state. Only FIFO exists until K-012, so the manager calls `fifoPolicy` directly and the live policy lookup lands with LRU.
- **Tests:** `tests/kernel/page-fault.test.ts` (10 tests): silent resident hit metadata, invalid accesses, FIFO tie-break, load-time vs access-time victim, requester exclusion, free-frame fault with event, no-free-frame fault with evicted payload, counter separation, kernel access interval, and snapshot coherence while running. `tests/kernel/memory.test.ts` updated for allocation-time eviction and over-capacity failure (17 tests). Kernel suite 171 tests; full suite 386 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #35).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#35 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-011 merges, start **K-012 — LRU and page-policy switching** on `kernel/K-012-lru`.

### 2026-12-13 — Session 13 — K-012 LRU and live page-policy switch

- **Branch:** `kernel/K-012-lru`, stacked on `kernel/K-011-page-faults` (PR #36), which is stacked on #35 → #34 → #33 → #32 → #31.
- **Done:** Added `src/kernel/memory/lru.ts` (oldest `lastAccessTick`, ties by frame index, free frames ignored) and `createPageReplacement(policy)` in `page-replacement.ts` as the exhaustive strategy map. `memory-manager.ts` now resolves the strategy on every victim selection instead of hard-coding FIFO, and gained `setPolicy(policy)`: invalid values warn and change nothing, the current policy is a no-op, otherwise it updates the live policy, emits `memory:policy-changed`, and logs the switch. The facade's `setPageReplacement` stub now delegates through `applyMutation`, so the snapshot refreshes when the event fires. `reset()` restores the configured default policy.
- **Decisions:** The policy variable is the single source of truth for the snapshot and victim selection, so no strategy object needs to be cached or invalidated on switch. Switching is inert by design — it never scans or evicts; the next allocation or fault is the first decision under the new policy, which is what the acceptance criteria require. LRU uses frame metadata (`lastAccessTick`) rather than page-table copies, keeping the frame the single source of truth; both are updated together on hits and fault loads. FIFO was left byte-for-byte apart from now being selected through the factory.
- **Tests:** `tests/kernel/lru.test.ts` (10 tests): LRU-vs-FIFO crafted sequence, frame-index tie-break, switch-without-eviction plus event/log payloads, switching back to FIFO, invalid policy rejection, same-policy no-op, reset-to-default, and kernel wiring for persistence, invalid/same-policy handling, and reset. Full suite 396 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #36).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#36 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-012 merges, start **K-013 — Swapping and swap slots** on `kernel/K-013-swap`.

### 2026-12-13 — Session 14 — K-013 swapping and swap slots

- **Branch:** `kernel/K-013-swap`, stacked on `kernel/K-012-lru` (PR #37), which is stacked on #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added the 32-slot swap area to `memory-manager.ts`. Eviction now takes the lowest free slot, marks the page `SWAPPED` with the slot and no frame, stores the slot back-reference, emits `memory:page-swapped-out` with frame/slot/policy, and increments `swapsOut`. Faults on swapped pages capture the slot, load the page, free the slot, increment `swapsIn`, and emit `memory:page-swapped-in` after the fault event. Allocation pre-checks swap capacity before evicting so a failure leaves no half-swapped state. `free(pid)` releases the process's slots; `reset()` clears them. The snapshot derives swap totals from the slot array, and `invariants()` now enforces swapped-with-slot/no-frame, resident-with-frame/no-slot, and slot↔page back-references.
- **Decisions:** Slots are a flat array scanned lowest-first, so allocation is deterministic and reuse is immediate. Eviction refuses before mutating when swap is full, which makes the exhaustion path a clean `OUT_OF_MEMORY` for K-014 to act on. Allocation checks `victimsNeeded <= freeSwapSlots` up front because a partial eviction would be expensive to roll back and would violate the no-partial-state rule. Swap-out events are emitted for allocation-time evictions too, so the X-Ray sees every page move; a fault emits swapped-out (victim) → page-fault → swapped-in (requester), matching the mock kernel. Slot metadata stores only owner PID/page; load timing is not part of the swap contract.
- **Tests:** `tests/kernel/swap.test.ts` (10 tests): swap-out event/slot, full round trip with event order and payloads, slot reuse, allocation exhaustion at 32 slots, fault exhaustion with no mutation, freeing slots with the process, policy field on the event, counter/snapshot agreement, and kernel wiring for eviction on spawn and slot release on close. Kernel suite 191 tests; full suite 406 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #37).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#37 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-013 merges, start **K-014 — OOM killer** on `kernel/K-014-oom`.

### 2026-12-13 — Session 15 — K-014 OOM killer

- **Branch:** `kernel/K-014-oom`, stacked on `kernel/K-013-swap` (PR #38), which is stacked on #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added `src/kernel/memory/oom.ts` with the pure `selectOomVictim` comparator: lowest priority (largest numeric value), then largest resident MB, then highest PID; the requester, DONE rows, and retained rows are excluded. The kernel facade gained `resolveOom(requesterPid, neededMB)`: it reads `freeMB`/`swapFreeMB` from the memory snapshot, emits `memory:oom` with the victim (or `null`), logs an error naming the victim, and kills it through `processManager.kill(pid, "oom")`, which emits `process:killed` and releases memory via the existing `onFree` hook. Spawn admission now accepts an optional `resolveOom` dependency: on `OUT_OF_MEMORY` it asks the kernel for a victim and, if one was killed, retries the same allocation for the same PID exactly once. The page-fault hook retries `memory.access` once after a successful OOM kill, with the requester excluded so it survives.
- **Decisions:** Victim selection stays a pure snapshot function in `memory/oom.ts`; the facade owns eventing and the kill so the memory manager never depends on the process manager (ARCHITECTURE §6.6's acyclic rule). The spawn path retries inside the process manager because only it knows the PID assigned to the admission attempt; a failed spawn still consumes that PID and the retry reuses it, matching the mock kernel's `handleOom`. The page-fault retry lives in the already-existing `onMemoryAccess` hook; `memory.access` emits nothing on failure, so a failed first attempt leaves no partial state and the retry emits exactly one fault. `memory:oom` is emitted before the kill so `freeMB`/`swapFreeMB` describe the failure the requester saw. Resources and files are not freed yet because their free hooks arrive in K-015/K-018; the kill path already invokes every registered hook, so no follow-up wiring is needed.
- **Tests:** `tests/kernel/oom.test.ts` (11 tests): comparator priority/footprint/PID order, requester/DONE/finished exclusion, null candidate, input immutability; kernel spawn retry success (16 frames + 32 slots full, PID 49 spawns after PID 48 dies), swap-slot release on a swapped victim, retry-failure with exactly one kill, no-victim OOM for a 17-frame request, and a page-fault OOM where PID 1 survives and PID 48 dies. Full suite 417 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #38).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#38 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-014 merges, start **K-015 — Resource manager and wait queues** on `kernel/K-015-resources`.

### 2026-12-13 — Session 16 — K-015 resource manager

- **Branch:** `kernel/K-015-resources`, stacked on `kernel/K-014-oom` (PR #39), which is stacked on #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added `src/kernel/resources/resource-manager.ts`: R1 Printer, R2 Scanner, R3 Disk at capacity 1, with grant, FIFO wait queues, release/wake, death cleanup, snapshot, lookup helpers, reset, and invariants. The manager talks to processes only through a five-method `ResourceProcessPort` (`isAlive`, `hold`, `unhold`, `block`, `wake`); the kernel implements it over PCBs and `processManager.transition`. `request` grants immediately when free, otherwise queues with `waitingFor.kind = "resource"` and moves READY/RUNNING to WAITING (`resource-blocked`), returning `outcome: "blocked"`; `release` frees and wakes the first live waiter to READY (`resource-granted`); releasing an unheld resource is an `INVALID_STATE` typed error. The kernel publishes `resources.snapshot()` instead of the hard-coded placeholders, resets the manager, and calls `releaseAll(pid)` from `onFree` so a terminating process drops every resource and wakes each queue.
- **Decisions:** The port keeps the resource ↔ process dependency acyclic (ARCHITECTURE §6.7) and lets tests drive queue logic without a scheduler; the facade stays the only place that knows both modules. The manager owns queue positions at enqueue time, matching the mock and the `WaitReason` contract; later removals of dead waiters do not renumber the survivors. Releasing an unheld resource returns a typed error as K-015 requires, even though the mock returns `{ released: false }` as success; K-019's syscall layer will surface the error. The manager remains private to the facade because resource syscalls land in K-019; only the snapshot and death hook are wired now.
- **Tests:** `tests/kernel/resources.test.ts` (10 tests): immediate grant and events, blocking with wait reason, FIFO order plus duplicate rejection, release/wake with event order, release-unheld typed error, death cleanup releasing multiple resources and waking queues, dying-waiter removal, validation of resource IDs/PIDs/duplicates with `holderOf`/`waitersOf`, reset to empty tables, and the kernel snapshot/reset wiring. Full suite 427 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #39).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#39 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-015 merges, start **K-016 — Wait-for graph, deadlock detection, freeze** on `kernel/K-016-deadlock`.

### 2026-12-14 — Session 17 — K-016 deadlock detection

- **Branch:** `kernel/K-016-deadlock`, stacked on `kernel/K-015-resources` (PR #40), which is stacked on #39 → #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added `src/kernel/resources/wait-for-graph.ts` (`buildWaitForGraph`): one edge per queued waiter to the resource's live holder, a waiter → resource map, nodes sorted by PID, and resource rows read in ID order. Added `src/kernel/resources/deadlock.ts` (`findDeadlock`): pure white/grey/black DFS over the sorted nodes that returns the first cycle plus the resources the cycle waits on. The facade now holds a full `DeadlockState` (`detected`, `cycle`, `resources`, `detectedAtTick`, `freezeUntilTick`, `victimPid`, `recoveredAtTick`) and publishes it in the snapshot instead of the hard-coded placeholder. `detectDeadlock()` runs at tick end and immediately after a successful `requestResource`, records the cycle, emits `deadlock:detected`, and logs an error; the freeze phase skips scheduling, execution, and post-tick work for `tick < freezeUntilTick`, records idle CPU slices, and still publishes `kernel:tick` with `runningPid: null`. The recovery tick is the third frozen tick and calls the K-017 seam. `requestResource` and `releaseResource` now dispatch through `executeSyscall` (ahead of K-019's validated layer) so a deadlock can form and be detected through the public client.
- **Decisions:** Edges come from the live resource table, not the `holderPid` captured when a process blocked, so a handoff after release cannot leave a stale edge. DFS starts from the lowest PID and follows one edge per node, making the reported cycle stable. Detection is idempotent while `detected` is set; K-017 owns the victim, resource release, waiter wake, and clearing the state. The tick equal to `freezeUntilTick` stays idle (matching the mock's three frozen ticks) and calls recovery, which is a no-op until K-017. Wiring the two resource syscalls in K-016 is the smallest change that makes "detection after resource requests" real and testable; K-019 will replace the incremental switch with the validated syscall layer.
- **Tests:** `tests/kernel/deadlock.test.ts` (14 tests): graph construction with live holders, free-resource waiters, empty graph, two- and three-process cycles, self-wait, holder-not-waiting false positive guard, acyclic prefix plus later cycle, insertion-order determinism, kernel detection at the closing request with exact payload/snapshot/stats, a blocked waiter whose holder is not waiting, three idle freeze ticks with unchanged CPU time/timeline/dispatch count, determinism across identical runs, and reset. Full suite 441 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #40).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#40 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-016 merges, start **K-017 — Deadlock recovery and forced scenario** on `kernel/K-017-recovery`.

### 2026-12-14 — Session 18 — K-017 deadlock recovery

- **Branch:** `kernel/K-017-recovery`, stacked on `kernel/K-016-deadlock` (PR #41), which is stacked on #40 → #39 → #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added `selectDeadlockVictim(cycle, processes)` to `deadlock.ts` (lowest priority → largest numeric, then youngest arrival → largest `arrivalTick`, then highest PID; DONE rows ignored). Implemented `recoverFromDeadlock()`: at the tick equal to `freezeUntilTick` it captures the victim's held resources, kills it with `killedBy: "deadlock"`, lets the existing `onFree` hooks free memory and `releaseAll` free resources/wake waiters, then clears the cycle, records `victimPid`/`recoveredAtTick`, emits `deadlock:recovered`, and logs. Implemented `injectChaos("force-deadlock")`: guards active scenarios (`INVALID_STATE`) and busy R1/R2 (`RESOURCE_BUSY`) before spawning, spawns `deadlock-a`/`deadlock-b`, emits `chaos:injected`, and records a four-step script. `advanceDeadlockScenario()` runs in the post-tick phase and issues each request only when its process is RUNNING, producing A→R1, B→R2, A→R2, B→R1 under any scheduler; the closing request detects the cycle. Reset clears the pending script.
- **Decisions:** The script waits for RUNNING instead of mutating holder/wait tables, so every transition and event goes through the real resource and process managers and the READY→WAITING rule in the state machine is respected. The mock forms the graph instantly, but its immediate method needs a READY→WAITING transition that ARCHITECTURE forbids; the tick-scripted version matches FEATURES.md's "exact schedule is deterministic" without a contract change. Recovery uses the process manager's kill so memory, resources, open handles (K-018), and stats run through the same free path as every other death. The recovery tick stays idle (it is the third frozen tick) and the survivor is dispatched on the following tick. The scenario emits `chaos:injected` when the two processes are spawned rather than after the cycle closes, so the event exists even if the user resets mid-scenario; the script aborts with a warning if a participant dies first. Re-injection after recovery usually returns `RESOURCE_BUSY` because the survivor holds R1/R2; reset restores a clean injectable state.
- **Tests:** `tests/kernel/deadlock-recovery.test.ts` (14 tests): victim order by priority/arrival/PID, DONE and out-of-cycle exclusion, null victim, recovery exactly at `freezeUntilTick` with the recovered event and stats, survivor wake and next-tick dispatch, priority-driven victim, multi-resource release, the full forced scenario with exact tick/payload values, determinism across two runs, duplicate-injection rejection, `RESOURCE_BUSY` with no spawn, and re-injection after reset. Full suite 455 tests; typecheck, lint, and build pass.
- **Commit/PR:** PR pending (stacked on #41).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#41 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-017 merges, start **K-018 — In-memory file system and seed** on `kernel/K-018-filesystem`.

### 2026-12-14 — Session 19 — K-018 in-memory file system

- **Branch:** `kernel/K-018-filesystem`, stacked on `kernel/K-017-recovery` (PR #42), which is stacked on #41 → #40 → #39 → #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added `src/kernel/fs/path.ts` (`normalizePath`, `parentPath`, `baseName`), `src/kernel/fs/seed.ts` (the documented tree and demo file text), and `src/kernel/fs/file-system.ts` (the in-memory tree, per-process handle table, `fs:*` events, snapshot, reset, invariants). The facade now creates the file system, publishes `filesystem.snapshot()` in the kernel snapshot, closes handles from the process `onFree` hook, and resets the module on `reset()`. Added `tests/kernel/fs.test.ts` (13 tests).
- **Decisions:** The file system never imports the process manager; a one-method `FileProcessPort.adjustOpenFileCount` mirrors handle counts into the PCB, exactly like the resource manager's port, which keeps the dependency graph acyclic. `normalizePath("")` returns `/` to match the mock, while relative paths and any `..` segment return `null` and become `INVALID_ARGUMENT`. `open` with mode `w` truncates like `fopen`; `rw` appends from the current body length because reads are handled by slicing and there is no seek in the contract. `mkdir` on an existing path and `unlink` on a non-empty directory return `IO_ERROR`; write beyond `MAX_FILE_SIZE_BYTES` also returns `IO_ERROR` and leaves the file untouched. Only mutations emit `fs:*` events (reads are silent), and file contents are deliberately excluded from the snapshot tree to keep it metadata-only. Read/write latency and the syscall layer stay in K-019.
- **Tests:** `tests/kernel/fs.test.ts` (13 tests): path normalization and traversal rejection, `parentPath`/`baseName`, the exact seed tree and directory listings, create/read/write/close with events, truncate vs append, the 64 KB limit, invalid paths/directories/missing files, non-empty directory deletion, per-process handle ownership, death cleanup, reset restoring the seed and dropping handles, invariants, and the kernel's published/reset tree. Full suite 468 tests; typecheck, lint, and build pass.
- **Commit/PR:** `179a5b3` / #43.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#43 each need one UI review; merge in order.
- **Next:** After K-018 merges, start **K-019 — Syscall layer and file-system syscalls** on `kernel/K-019-syscalls`.

### 2026-12-14 — Session 20 — K-019 syscall layer

- **Branch:** `kernel/K-019-syscalls`, stacked on `kernel/K-018-filesystem` (PR #43), which is stacked on #42 → #41 → #40 → #39 → #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added `src/kernel/syscall/errors.ts` (result constructors plus integer/number guards), `src/kernel/syscall/handlers.ts` (all 22 contract syscalls with argument, state, and permission checks), and `src/kernel/syscall/dispatch.ts` (caller validation, `syscall:entered`/`exited`, `kernel:mode-changed`, `activeSyscall`, `try/finally` USER restore). The facade now delegates `syscall()` to the layer, publishes its mode and active syscall in the snapshot, and resets them. Added `memory.grow`/`memory.shrink` with a shared frame-reservation helper, extended `wakeCompleted` to resolve child waits, and replaced the old `executeSyscall`/`notImplemented` with the layer. Added `tests/kernel/syscall.test.ts` (16 tests) and updated the process-manager sleep test.
- **Decisions:** Dispatch rejects a missing or DONE caller with `NOT_FOUND` before any mode event, so the UI never sees a phantom kernel entry. `mode: KERNEL` and `activeSyscall` live for exactly the handler interval; a `finally` restores USER even if a handler throws, and `reset()` clears both. Blocking is allowed only from `RUNNING` because the state machine forbids `READY → WAITING`: `sleep`, `read`, `write`, `wait`, `yield`, and `requestResource` require RUNNING, while process-lifecycle, memory, and non-blocking FS calls accept any live caller. Read/write perform the data operation immediately and then park for `FILE_IO_LATENCY_TICKS` (2 ticks), matching the task spec and the mock; both verify the caller is RUNNING before touching the file system so a refused write leaves content and offset unchanged. `sleep` uses `tick + ticks`; `wait` parks on `kind: "child"` and wakes when the child is DONE or gone. `alloc`/`free` reserve or release whole frames with the same eviction and swap pre-checks as `allocate`, update `pcb.memoryRequestedMB`, and emit `memory:allocated`/`memory:freed`; a failed allocation leaves the request unchanged. Resource requests still notify the facade so deadlock detection runs at the request that closes a cycle.
- **Tests:** `tests/kernel/syscall.test.ts` (16 tests): handler-interval mode/active sequencing with exact event order, unknown PID (warning only, no mode events), error logging on a state failure, unknown syscall name, `getpid`/`gettime`/`listProcesses` (DONE rows filtered), spawn parent/argument checks, invalid exit/kill, alloc/free including OUT_OF_MEMORY and frame accounting, child wait blocking and wake, full open/write/read/close with two-tick blocking, `readdir`/`stat`/`mkdir`/`unlink` and typed FS errors, INVALID_STATE for blocking I/O from a READY caller, READY-write leaving file content untouched, and resource grant/block/wake plus a READY-caller rejection. Full suite 484 tests; typecheck, lint, and build pass.
- **Commit/PR:** `fb0d482` / #55 (stacked on #43).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#43 and this stacked PR each need one UI review; merge in order.
- **Next:** After K-019 merges, continue with the next TODO kernel task in `docs/tasks/kernel.md`.

### 2026-12-15 — Session 21 — K-020 chaos scenarios

- **Branch:** `kernel/K-020-chaos`, stacked on `kernel/K-019-syscalls` (PR #55), which is stacked on #43 → #42 → #41 → #40 → #39 → #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Implemented `injectChaos` for `memory-leak` and `fork-bomb` in `src/kernel/kernel.ts` (boot guard, duplicate-process guard, spawn, `chaos:injected` event, `warn` log, and K-017 delegation for `force-deadlock`). Added `advanceMemoryLeakScenario()` and `advanceForkBombScenario()` to the post-tick phase: one fires per interval via `tick % intervalTicks`, memory-leak grows by 32 MB through `memory.grow` with OOM resolution and one retry, and fork-bomb spawns two children per interval until the process limit with clean typed-failure logging. Added `tests/integration/chaos.test.ts` (7 tests) and updated `tests/kernel/kernel.test.ts` for the boot guard.
- **Decisions:** Scenario activity is derived from live processes in the process table (kind + non-DONE), so there is no extra chaos state to drift or forget; `reset()` clears processes and memory, and the next injection starts cleanly. Both periodic effects run in the post-tick phase before the K-017 script, gated on global tick modulo matching the mock. Memory-leak growth reuses `memory.grow` and the existing `resolveOom` path (`neededMB = frameSizeMB` as the frame-level request, matching the mock's `handleOom`), keeps `pcb.memoryRequestedMB` in sync on success, and logs `error` on failure; fork-bomb stops a round on the first typed spawn failure and logs `warn` without throwing. `injectChaos` returns `INVALID_STATE` before boot to match the mock (replacing the old `NOT_IMPLEMENTED` expectation).
- **Tests:** `tests/integration/chaos.test.ts` (7 tests): pre-boot rejection with no events, memory-leak 30-tick growth and duplicate guard, swap/OOM under memory pressure with victim kill and retry, fork-bomb 30-tick spawning and duplicate guard, stop at the 64-process limit with clean warning and repeat ticks, delegated force-deadlock recovery within 30 ticks, and reset clearing all effects before re-injection. Full suite 491 tests; typecheck, lint, and build pass.
- **Commit/PR:** `bd94daf` / #57 (stacked on #55).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** #31–#43, #55, and this stacked PR each need one UI review; merge in order.
- **Next:** After K-020 merges, start **K-021 — Integration, invariants, contract tests** on `kernel/K-021-integration`.

### 2026-12-15 — Session 22 — K-021 integration, invariants, contract tests

- **Branch:** `kernel/K-021-integration`, stacked on `kernel/K-020-chaos` (PR #57), which is stacked on #55 → #43 → #42 → #41 → #40 → #39 → #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Created `tests/contract/invariants.ts` (executable §16 kernel and observer checks, tick/lastEventSeq monotonic monitor, explicit transitional fixture-drift option) and `tests/contract/observer-suite.ts` (reusable observer contract suite parameterized by clock-control owner). Refactored `tests/contract/mock.test.ts` onto the shared helpers and expanded `tests/contract/contract.test.ts` to run the same suite against the real kernel (`clockControls: "runtime"`) and the mock (`clockControls: "kernel"`), plus shared-shape checks (booted snapshot, defined payloads, chronological history, listener isolation, reset equivalence). Added `tests/integration/invariants.test.ts` (6 tests), `tests/integration/scenarios.test.ts` (full journey), `tests/integration/determinism.test.ts` (two identical 200-tick sessions), and `tests/integration/event-coverage.test.ts` (all 31 `KernelEventType` values emitted, with exhaustiveness type assertion).
- **Decisions:** Real-kernel `pause()/resume()/step()/setSpeed()` are documented no-ops here because pause/step/speed live in the runtime/clock-driver overlay (`src/runtime/runtime-controller.ts`); the suite asserts that no-op behavior and snapshot stability on the real kernel while the mock implements the controls directly. The contract map has 31 event types (not 30) and all are covered by real-kernel emissions. Two canned UI-owned mock fixtures (`src/mocks/scenarios.ts`: `memory-pressure` PID 6 and `recovery` DONE PID 6) drift from strict page accounting; the checker stays strict for live kernels and all scenarios, and `allowMockFixturePageDrift` is used only when asserting those canned fixtures. Opened K2U-005 for UI to fix the fixture data. Invariant checks batch violations into one assertion per snapshot to keep per-tick loops fast.
- **Tests:** Full suite 517 tests across 42 files, including 32 contract tests, 21 mock tests, 6 invariant tests, 1 end-to-end scenario, 1 determinism test, and 1 event-coverage test. No wall-clock timers or sleeps in any new test. typecheck, lint, test, and build pass.
- **Commit/PR:** `f3314d4` / #58 (stacked on #57).
- **Requests handled:** None.
- **Requests opened:** K2U-005 (P2 — mock scenario fixture page-accounting drift).
- **Blockers:** #31–#43, #55, #57, and this stacked PR each need one UI review; merge in order.
- **Next:** After K-021 merges, start **K-022 — Performance, bounds, final kernel polish** on `kernel/K-022-polish`.

### 2026-12-16 — Session 23 — K-022 performance, bounds, final polish

- **Branch:** `kernel/K-022-polish`, stacked on `kernel/K-021-integration` (PR #58), which is stacked on #57 → #55 → #43 → #42 → #41 → #40 → #39 → #38 → #37 → #36 → #35 → #34 → #33 → #32 → #31.
- **Done:** Added `tests/integration/performance.test.ts` (2 tests): a 1000-tick fork-bomb benchmark on a saturated 64-process kernel asserting average and p95 tick time stay under the 16 ms PRD NFR-02 / F-094 budget while checking process, CPU timeline (120), and event history (1000) caps plus `lastEventSeq` continuity; and a 200-tick spawn/kill churn session (`doneRetentionTicks: 5`) proving DONE rows are reaped, memory returns to 16 free frames, and process/event/timeline structures stay bounded. Trimmed hot paths: `processManager.livePidsOfKind()` / `hasLiveKind()` replace `snapshots()` scans in chaos growth/spawn/injection; `memory.freeCounts()` replaces the full memory snapshot in `resolveOom`; `resources.hasWaiters()` short-circuits deadlock detection on ticks with no resource waiters; `processManager.snapshots()`/`summaries()` no longer re-sort because PID allocation is monotonic and Map order is preserved. Cleaned task-history comments across the façade and subsystem headers so each algorithm file has a concept-first header. Added `src/kernel/README.md` mapping critical algorithms to source/tests, bounded structures, and the benchmark threshold. Opened K2U-006 to hand Roshaan the full review/merge order for the finished kernel stack.
- **Decisions:** The benchmark is a performance guardrail only: it measures elapsed time with `performance.now()` inside the test, uses a deliberately generous 16 ms average/p95 budget for CI-class hardware, and does not introduce any wall-clock read into `src/kernel/**` (still verified by `tests/kernel/tick.test.ts`). Bounds are enforced by the existing constants (`EVENT_HISTORY_LIMIT=1000`, `CPU_TIMELINE_LIMIT=120`, `MAX_PROCESSES=64`, `DONE_RETENTION_TICKS=20`, 16 frames / 32 swap slots) rather than new config; the churn test overrides only `doneRetentionTicks` to observe reaping within 205 ticks. Hot-path helpers are additive internal APIs, not contract changes. Snapshot construction remains O(processes + frames + resources); no `any`, TODO/FIXME, or dead code remains in `src/kernel/**`. With 22/22 kernel tasks implemented, the board has no remaining TODO kernel task; work now is review/merge of the stack.
- **Tests:** Full suite 519 tests across 43 files (2 new performance tests). `npm run typecheck`, `npm run lint`, `npm test -- --run`, and `npm run build` all pass. Prettier run on changed/new TS files only.
- **Commit/PR:** `de744ba` / #59 (stacked on #58).
- **Requests handled:** U2K-006 (replied as K2U-007 — acknowledged #32 conflict, reported 22/22 kernel progress, and committed to rebase/sync the stack in the next kernel branch; kept K-021/K-022 review unblocked).
- **Requests opened:** K2U-006 (P1 — kernel stack review/merge order) and K2U-007 (P0 — progress/unblock reply to U2K-006).
- **Blockers:** #31–#43, #55, #57, #58, and this stacked PR each need one UI review from Roshaan plus a write-access approval; merge one at a time in order.
- **Next:** No next kernel task (kernel board 22/22 implemented). Land the stack in order — #31 (K-006 closeout) through #43 (K-018 file system), #55 (K-019 syscall layer), #57 (K-020 chaos), #58 (K-021 integration), then #59 (K-022 polish).

---

## 2026-12-25 — Completion session (kernel)

- **Branch:** `chore/complete-v1`
- **Owner note:** Roshaan now maintains both sides (D-040).
- **Done:** Brought K-013 to K-022 together on one branch on top of `main` (`d84ea52`).
- **Fixed:** `read`/`write` failed unless the caller was RUNNING (D-043). A process OOM-killed during its own page fault kept executing that tick. A lone memory leak stalled at 16 frames (D-045).
- **Tests:** Regression tests for each fix; removed the mock fixture tolerance from the shared invariant checker (K2U-005).
- **Contract:** unchanged, v1.0.0.
- **Next:** Merge the pull request to `main`, set Pages to "GitHub Actions", run the demo on the live URL, then tag `v0.1.0-demo`.

---

## 3. Current state

| Item | Value |
|---|---|
| Current milestone | M6 — Release; all 45 tasks implemented on `chore/complete-v1`, awaiting merge |
| Kernel task in progress | None — K-013–K-022 in review on `chore/complete-v1` |
| Last merged kernel PR | #37 — K-012 (`d84ea52`) |
| Next kernel task | None |
| Open kernel requests | None |
| Known blockers | None |

Update this table at the end of every session.

---

## 4. Handoff notes

Leave the next session a single clear sentence:

> Next: merge `chore/complete-v1` to `main`, enable GitHub Pages, rehearse the demo on the live URL, and tag `v0.1.0-demo`.

If you are mid-task, say exactly where you stopped and what remains.
