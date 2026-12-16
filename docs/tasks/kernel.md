# Kernel Owner — Task Board

| Field | Value |
|---|---|
| Document ID | GBW-TASK-K-001 |
| Version | 1.0 |
| Status | Active |
| Date | 2026-12-05 |
| Owner | Azaz Haider Naqvi (Kernel Owner) |
| Writer | Kernel Owner only |
| Reader | Both owners (read-only for UI Owner) |
| Related | `FEATURES.md`, `ARCHITECTURE.md`, `INTERFACES.md`, `WORKFLOW.md`, `AGENTS.md` |
| Branch prefix | `kernel/` |

---

## 1. How to use this file

1. Read `AGENTS.md` and the frozen contracts before opening this file.
2. Pick the first `TODO` task whose dependencies are `DONE`.
3. Change its status to `IN_PROGRESS` and record the branch name.
4. Do the work on that branch only.
5. Move to `REVIEW` when the PR is open.
6. Move to `DONE` only after the PR is merged.
7. If blocked, set `BLOCKED` and record the outbox request ID.
8. Never edit `docs/tasks/ui.md`.

### Status values

| Status | Meaning |
|---|---|
| `TODO` | Ready to be claimed when dependencies are done. |
| `IN_PROGRESS` | Claimed; branch exists. |
| `REVIEW` | PR open, waiting for review/CI. |
| `DONE` | Merged to `main`. |
| `BLOCKED` | Cannot proceed; request ID recorded. |
| `PARKED` | Deliberately deferred; reason recorded. |

### Size guide

| Size | Expected effort |
|---|---|
| S | Under half a session |
| M | About one session |
| L | One to two sessions; split if possible |

---

## 2. Milestone map

| Milestone | Tasks | Exit criteria |
|---|---|---|
| M0 Foundation | K-001, K-002, K-003 | Shared contracts compile; kernel boots; event bus and tick loop work; CI green. |
| M1 Process core | K-004, K-005, K-006, K-009 | Apps can be spawned as processes; RR schedules them; timeline/log/stats update. |
| M2 Scheduling | K-007, K-008 | Priority and SJF work; live switching verified. |
| M3 Memory | K-010, K-011, K-012, K-013, K-014 | Paging, faults, FIFO/LRU, swapping, OOM all tested. |
| M4 Deadlock | K-015, K-016, K-017 | Resource manager, detection, recovery, forced scenario tested. |
| M5 Integration | K-018, K-019, K-020, K-021 | FS + syscalls + chaos wired; scenario tests pass. |
| M6 Release | K-022 | Invariants, performance, contract checks, final polish. |

---

## 3. Master task table

| ID | Task | Priority | Depends on | Size | Status | Branch |
|---|---|---|---|---|---|---|
| K-001 | Shared scaffold and contracts | P0 | — | M | DONE | kernel/K-001-scaffold |
| K-002 | Event bus, config, kernel facade skeleton | P0 | K-001 | M | DONE | kernel/K-002-event-bus |
| K-003 | Tick lifecycle and boot/reset | P0 | K-002 | M | DONE | kernel/K-003-tick |
| K-004 | PCB, process manager, spawn/kill/states | P0 | K-003 | L | DONE | kernel/K-004-process-manager |
| K-005 | Workload profiles and per-tick execution | P0 | K-004 | M | DONE | kernel/K-005-workload |
| K-006 | Round Robin scheduler and dispatch | P0 | K-005 | M | DONE | kernel/K-006-round-robin |
| K-007 | Priority scheduler, preemption, live switch | P0 | K-006 | M | REVIEW | kernel/K-007-priority-scheduler |
| K-008 | SJF scheduler | P0 | K-006 | S | REVIEW | kernel/K-008-sjf |
| K-009 | Stats, CPU timeline, narrative log | P0 | K-006 | M | REVIEW | kernel/K-009-stats |
| K-010 | Frame allocator, paging, page tables | P0 | K-004 | L | REVIEW | kernel/K-010-paging |
| K-011 | Memory access, page faults, FIFO | P0 | K-010 | L | REVIEW | kernel/K-011-page-faults |
| K-012 | LRU and page-policy switching | P0 | K-011 | S | REVIEW | kernel/K-012-lru |
| K-013 | Swapping and swap slots | P0 | K-011 | M | REVIEW | kernel/K-013-swap |
| K-014 | OOM killer | P0 | K-013 | M | REVIEW | kernel/K-014-oom |
| K-015 | Resource manager and wait queues | P0 | K-004 | M | REVIEW | kernel/K-015-resources |
| K-016 | Wait-for graph, deadlock detection, freeze | P0 | K-015 | L | REVIEW | kernel/K-016-deadlock |
| K-017 | Deadlock recovery and forced scenario | P0 | K-016 | M | REVIEW | kernel/K-017-recovery |
| K-018 | In-memory file system and seed | P0 | K-004 | L | REVIEW | kernel/K-018-filesystem |
| K-019 | Syscall layer and file-system syscalls | P0 | K-018 | L | REVIEW | kernel/K-019-syscalls |
| K-020 | Chaos scenarios and scenario wiring | P0 | K-014, K-017, K-019 | M | REVIEW | kernel/K-020-chaos |
| K-021 | Integration, invariants, contract tests | P0 | K-020 | L | REVIEW | kernel/K-021-integration |
| K-022 | Performance, bounds, final kernel polish | P1 | K-021 | M | REVIEW | kernel/K-022-polish |

**Total:** 22 tasks. P0 count: 21. Do not start K-022 before the demo passes.

---

## 4. Task details

### K-001 — Shared scaffold and contracts

- **Priority:** P0
- **Depends on:** none
- **Size:** M
- **Owner:** Kernel Owner as Build Owner; UI Owner reviews the shared files.
- **Feature IDs:** F-030, F-090, F-092, F-097

**Goal:** Create the repository scaffold and the single source of truth for types/constants so both sides can compile.

**Scope:**

- Initialise npm, Vite, React, TypeScript, Vitest, ESLint, Prettier.
- `src/shared/constants.ts` with every constant from `INTERFACES.md` §3.
- `src/shared/contracts.ts` with every type from §4–§15.
- `tsconfig` strict mode, path aliases if agreed (`@kernel`, `@shared`, `@ui`).
- `npm run typecheck`, `lint`, `test`, `build` scripts.
- Placeholder `tests/contract/contract.test.ts`.
- GitHub Actions workflow for install, typecheck, lint, test, build.
- `index.html`, minimal `src/main.tsx`, `src/App.tsx` placeholder.

**Out of scope:** kernel logic, UI components, CI deployment.

**Acceptance criteria:**

- [x] `npm ci && npm run typecheck && npm run lint && npm test && npm run build` passes locally.
- [x] CI passes on the PR.
- [x] `src/shared/contracts.ts` matches `INTERFACES.md` exactly (names, fields, unions).
- [x] No React import in `src/shared/**`.
- [x] `strict: true`, no implicit `any`.
- [x] UI Owner has reviewed and approved.

**Files:** root config, `src/shared/**`, `src/main.tsx`, `src/App.tsx`, `.github/workflows/ci.yml`, `tests/contract/**`.

**Notes:** This is a shared PR. Announce it in `docs/requests/from-kernel.md` before merging. Do not start kernel logic until the UI Owner confirms the contracts compile on their side.

---

### K-002 — Event bus, config, kernel facade skeleton

- **Priority:** P0
- **Depends on:** K-001
- **Size:** M
- **Feature IDs:** F-030, F-039, F-097

**Goal:** Build the event bus, validated configuration, and the `createKernel()` facade with boot state and subscription plumbing.

**Scope:**

- `src/kernel/config.ts`: `createConfig(overrides)` with validation from `INTERFACES.md` §15.
- `src/kernel/events/event-bus.ts`: monotonic `seq`, ring buffer of `EVENT_HISTORY_LIMIT`, `emit`, `getEvents(limit)`, `subscribe`.
- `src/kernel/events/logger.ts`: `log(level, source, message)` helper that emits `kernel:log`.
- `src/kernel/kernel.ts`: `createKernel()` returns a facade with `boot()`, `reset()`, `getSnapshot()`, `getEvents()`, `subscribe()`, and placeholder action methods returning `NOT_IMPLEMENTED`.
- Emit `kernel:booted` and `kernel:reset`.
- Unit tests for ring-buffer bounds, seq monotonicity, unsubscribe, and config validation.

**Acceptance criteria:**

- [x] Event history never exceeds the limit; `getEvents(limit)` returns the newest events in chronological order (oldest-to-newest within the returned slice).
- [x] `seq` increases by 1 per event.
- [x] Unsubscribing one listener does not affect others.
- [x] Invalid config throws at creation with a clear message.
- [x] Snapshot is stable between changes (`getSnapshot() === getSnapshot()`).
- [x] Tests pass with no wall-clock usage.

**Files:** `src/kernel/config.ts`, `src/kernel/events/**`, `src/kernel/kernel.ts`, `tests/kernel/event-bus.test.ts`, `tests/kernel/config.test.ts`.

---

### K-003 — Tick lifecycle and boot/reset

- **Priority:** P0
- **Depends on:** K-002
- **Size:** M
- **Feature IDs:** F-030, F-007

**Goal:** Implement the exact tick sequence from `ARCHITECTURE.md` §6.2, initially with process execution stubbed.

**Scope:**

- `src/kernel/clock.ts`: integer tick, booted flag.
- `tick()` guards, increments tick, runs ordered hooks, publishes snapshot and `kernel:tick`.
- Hook skeleton: completions, freeze check, scheduler, execute, post-tick, deadlock check, stats/timeline, publish.
- `reset()` restores initial state and emits `kernel:reset` then `kernel:booted`.
- CPU timeline placeholder with `null` for idle.
- Test: 10 ticks produce 10 `kernel:tick` events with increasing tick numbers.

**Acceptance criteria:**

- [x] `tick()` before boot is a no-op.
- [x] Tick order matches the documented sequence.
- [x] `kernel:tick` is the last event of the tick and reports the event count.
- [x] Reset produces a snapshot identical to a fresh boot except `seq`.
- [x] No timers, `Date.now`, or `Math.random`.

**Files:** `src/kernel/clock.ts`, `src/kernel/kernel.ts`, `tests/kernel/tick.test.ts`.

---

### K-004 — PCB, process manager, spawn/kill/states

- **Priority:** P0
- **Depends on:** K-003
- **Size:** L
- **Feature IDs:** F-031, F-032, F-038

**Goal:** A complete process table with the five-state lifecycle and typed spawn/kill results.

**Scope:**

- `src/kernel/process/pcb.ts`: PCB creation with every field in `ProcessSnapshot`.
- `src/kernel/process/process-manager.ts`: `Map<Pid, PCB>`, PID allocation (never reused), ready queue, current PID, spawn, kill, exit, state transition helper.
- `process:created`, `process:state-changed`, `process:killed`, `process:exited` events.
- Process limit (`MAX_PROCESSES`), duplicate kill safety, DONE retention timestamp.
- Free hooks for memory/resources/files are called but may be no-ops until later tasks.
- Unit tests for transitions, limit, PID monotonicity, kill idempotency.

**Acceptance criteria:**

- [x] Spawn: `NEW → READY`, unique PID, appears in snapshot.
- [x] Kill: allowed from `READY`, `RUNNING`, `WAITING`; `DONE` is idempotent.
- [x] At most one `RUNNING`; invalid transitions are rejected and logged.
- [x] Process limit returns `PROCESS_LIMIT`.
- [x] DONE processes remain in snapshot for 20 ticks, then leave.
- [x] No process can run after `DONE` in the same tick.

**Files:** `src/kernel/process/**`, `tests/kernel/process-manager.test.ts`.

---

### K-005 — Workload profiles and per-tick execution

- **Priority:** P0
- **Depends on:** K-004
- **Size:** M
- **Feature IDs:** F-025, F-031, F-049

**Goal:** Running a process consumes its burst, blocks for idle ticks, then wakes with a fresh burst — deterministically.

**Scope:**

- `src/kernel/process/workload.ts`: `DEFAULT_WORKLOAD_PROFILES` exactly as `INTERFACES.md` §5.1; lookup and override helpers.
- Execution step: increment `cpuTicks`, decrement `remainingTicks`, increment `quantumUsed`.
- Burst end → `WAITING` with `waitingFor.kind = "io"` (sleep), `wakeAtTick = tick + idleTicks`.
- Wake → `READY`, reset burst and quantum.
- Memory-access counter per process; call the memory hook every N ticks (no-op until K-011).
- Tests: burst → wait → wake sequence for each app profile.

**Acceptance criteria:**

- [x] Each profile's values match the contract table.
- [x] A process consumes exactly `burstTicks` CPU ticks before waiting.
- [x] Wake happens exactly at `wakeAtTick`.
- [x] `waitTicks` accumulates while `WAITING`.
- [x] No process executes while `WAITING` or `DONE`.

**Files:** `src/kernel/process/workload.ts`, `src/kernel/process/process-manager.ts`, `tests/kernel/workload.test.ts`.

---

### K-006 — Round Robin scheduler and dispatch

- **Priority:** P0
- **Depends on:** K-005
- **Size:** M
- **Feature IDs:** F-033, F-036, F-071

**Goal:** Implement the `Scheduler` interface, Round Robin, dispatch, and quantum preemption.

**Scope:**

- `src/kernel/scheduler/scheduler.ts`: interface from `INTERFACES.md` §6.
- `src/kernel/scheduler/round-robin.ts`: FIFO pick, no preemption opinion.
- `src/kernel/scheduler/index.ts`: factory.
- Dispatch: choose next ready, `READY → RUNNING`, emit `process:dispatched`.
- Quantum expiry: `RUNNING → READY`, re-queue at tail, emit `process:preempted` reason `quantum`.
- Context-switch counting hook.
- CPU timeline entry per tick.
- Tests: 3 processes rotate every 4 ticks; queue order is stable; no duplicate queue entries.

**Acceptance criteria:**

- [x] Exactly one process dispatches per tick when work is ready.
- [x] Quantum is 4 ticks by default and configurable.
- [x] Preempted process is re-queued at the tail exactly once.
- [x] Idle ticks record `pid: null`.
- [x] `scheduler:changed` exists but is only exercised in K-007.

**Files:** `src/kernel/scheduler/**`, `src/kernel/process/process-manager.ts`, `tests/kernel/scheduler.test.ts`.

**Implementation notes:** `createScheduler` builds the strategy from `defaultScheduler` and throws for `PRIORITY`/`SJF` until K-007/K-008, so a misconfigured kernel fails loudly instead of running Round Robin under another name. Step 5 preempts when `quantumUsed >= quantumTicks` (`process:preempted` reason `quantum`, `process:state-changed` reason `quantum-expired`), then dispatches the queue head in the same phase and resets `quantumUsed` so a READY row never shows a spent quantum. `processManager.schedulables()` projects the ready queue in FIFO order, so the strategy never sees PCB state it may not read. Each dispatch increments `stats.contextSwitches` and emits `process:dispatched` with the algorithm and quantum.

---

### K-007 — Priority scheduler, preemption, live switch

- **Priority:** P0
- **Depends on:** K-006
- **Size:** M
- **Feature IDs:** F-034, F-036, F-078

**Goal:** Preemptive priority scheduling and correct live switching semantics.

**Scope:**

- `src/kernel/scheduler/priority.ts`: lowest numeric priority wins; ties by arrival tick, then PID.
- `shouldPreempt`: true only for a strictly higher-priority ready process.
- `setScheduler()`: validate, emit `scheduler:changed`, log, re-evaluate immediately on switch to Priority.
- RR/SJF switch takes effect at the next scheduling point.
- Tests: preemption on arrival, no preemption on tie, switch scenarios, starvation case documented.

**Acceptance criteria:**

- [x] Lower number = higher priority everywhere.
- [x] Newly ready higher-priority process preempts at the next scheduling point.
- [x] Switching to Priority immediately preempts if required, with reason `scheduler-switch`.
- [x] Switching away from Priority does not force a preemption.
- [x] Event and log explain the switch.

**Files:** `src/kernel/scheduler/priority.ts`, `src/kernel/scheduler/index.ts`, `src/kernel/kernel.ts`, `tests/kernel/scheduler-priority.test.ts`.

**Implementation notes:** `priority.ts` picks the lowest numeric priority and breaks ties by `arrivalTick` then `pid`, so selection never depends on queue order. `shouldPreempt` answers true only for a ready process that strictly outranks the running one, so an equal priority keeps the incumbent in place. The facade only applies the Round Robin quantum when the active algorithm is `ROUND_ROBIN`; Priority runs until the process blocks, finishes, or is outranked, and SJF will be non-preemptive for free in K-008. `setScheduler` swaps the strategy, emits `scheduler:changed`, logs the transition, and on a switch to Priority re-evaluates immediately and preempts with reason `scheduler-switch` (no dispatch until the next tick). Switching to RR does not preempt; the new policy applies at the next scheduling point. A switch to a policy that has not landed yet (SJF before K-008) is logged at `warn` and ignored rather than thrown into the caller, because `ObserverAPI.setScheduler` returns `void`. `reset()` restores `defaultScheduler`, not the live choice. Priority starvation is documented and tested: a stream of higher-priority work keeps a lower-priority process at `cpuTicks = 0` while it stays `READY`.

---

### K-008 — SJF scheduler

- **Priority:** P0
- **Depends on:** K-006
- **Size:** S
- **Feature IDs:** F-035

**Goal:** Non-preemptive shortest-job-first.

**Scope:**

- `src/kernel/scheduler/sjf.ts`: smallest `remainingTicks`; ties by arrival, then PID; `shouldPreempt` always false.
- Tests: shortest first, tie-break, non-preemption, comparison with RR on the same workload.

**Acceptance criteria:**

- [x] Selection uses remaining burst, not original burst.
- [x] No preemption while a process is running.
- [x] Ties are deterministic.
- [x] Documented as SJF, not SRTF, in code comments and UI labels.

**Files:** `src/kernel/scheduler/sjf.ts`, `src/kernel/scheduler/index.ts`, `tests/kernel/scheduler-sjf.test.ts`.

**Implementation notes:** `sjf.ts` picks the smallest `remainingTicks` and breaks ties by `arrivalTick` then `pid`, so selection is deterministic and never depends on spawn or queue order. `shouldPreempt` always returns `false`; the facade already asks `pickNext` only when the CPU is free, so SJF is non-preemptive without a special case. The facade needed no change beyond the factory: the quantum guard already limits slicing to `ROUND_ROBIN` (K-007), so an SJF process runs until it blocks or finishes. The strategy doc, factory comment, and tests call this SJF, not SRTF: there is no re-evaluation during a running burst, and a shorter arrival waits for the next scheduling point. `setScheduler("SJF")` emits `scheduler:changed` and applies at the next scheduling point without forcing a preemption, and `reset()` restores `defaultScheduler`. The requested RR comparison lives in `scheduler-sjf.test.ts`: the same two jobs dispatch in opposite order under Round Robin and SJF.

---

### K-009 — Stats, CPU timeline, narrative log

- **Priority:** P0
- **Depends on:** K-006
- **Size:** M
- **Feature IDs:** F-037, F-039, F-071, F-081

**Goal:** Make kernel behaviour measurable and explainable.

**Scope:**

- `src/kernel/stats/stats.ts`: all counters in `KernelStatsSnapshot`.
- Waiting/turnaround accumulation on completion; averages over completed processes.
- CPU timeline append and cap at 120.
- Narrative log lines for dispatch, preemption, burst end, wake, kill, and scheduler change.
- Snapshot wiring for stats and timeline.
- Tests: counters, averages, timeline cap, log message presence.

**Acceptance criteria:**

- [x] `cpuBusyTicks + cpuIdleTicks === tick` after boot.
- [x] Averages are 0 before any completion, never NaN.
- [x] Timeline length never exceeds 120 and ticks strictly increase.
- [x] Every dispatch/preemption has exactly one narrative log line.
- [x] Stats survive DONE reaping.

**Files:** `src/kernel/stats/stats.ts`, `src/kernel/process/process-manager.ts`, `src/kernel/kernel.ts`, `tests/kernel/stats.test.ts`.

**Implementation notes:** `stats.ts` owns every counter plus the capped timeline. Event-derivable counters subscribe to the bus (`process:created`, `process:dispatched`, `process:killed` for OOM, `memory:page-fault`, swap out/in, `deadlock:detected`, `deadlock:recovered`), so memory, OOM, and deadlock tasks raise them just by emitting their contract events and this module never reads their state. CPU slices and completion averages need values events do not carry, so the facade calls `recordCpuSlice(tick, pid)` once per tick and `recordCompletion(waitTicks, turnaroundTicks)` from the process manager's free hook; the average divides by a positive completion count, so it is 0 and never NaN before the first exit. The timeline cap comes from `config.cpuTimelineLimit` (`CPU_TIMELINE_LIMIT` = 120) and is enforced on push. Dispatch, preemption, kill, and scheduler-switch lines already existed; K-009 adds burst-complete and wake-up lines in the process manager so every CPU-lifecycle decision is narrated exactly once. Counters are independent of the process map, so reaping DONE rows does not change them. The facade's old inline `ZERO_STATS`, timeline array, and `contextSwitches` increment were removed in favour of the recorder.

---

### K-010 — Frame allocator, paging, page tables

- **Priority:** P0
- **Depends on:** K-004
- **Size:** L
- **Feature IDs:** F-040, F-041, F-046

**Goal:** Physical frames, per-process page tables, allocation, free, and fragmentation metrics.

**Scope:**

- `src/kernel/memory/memory-manager.ts`: 16 frames, page tables, allocate/free.
- Allocation rounds MB up to pages; frames tracked exactly.
- `memory:allocated`, `memory:freed` events.
- Internal fragmentation calculation; external always 0.
- Free on process death via the process manager hook.
- Invariant checker usable by tests.
- Tests: single/multi-page allocation, free, fragmentation, full memory, invariants.

**Acceptance criteria:**

- [x] `frames.length === 16` always.
- [x] A frame has at most one owner page.
- [x] Freeing a process releases all its frames.
- [x] Internal fragmentation is correct and non-negative.
- [x] Allocation failure is returned, not thrown.
- [x] Events carry frame indices.

**Files:** `src/kernel/memory/memory-manager.ts`, `src/kernel/kernel.ts`, `src/kernel/process/process-manager.ts`, `tests/kernel/memory.test.ts`.

**Implementation notes:** `memory-manager.ts` owns the 16 frames, a page table per process, and the counters exposed in `MemorySnapshot`. Allocation computes the whole requirement first (`ceil(mb / 64)` frames), rejects negative/NaN/duplicate requests with `INVALID_ARGUMENT`, and returns `OUT_OF_MEMORY` without touching frames when the request does not fit, so a failure never leaks a partial table (eviction/victim selection is K-011's job). Frames are assigned in ascending index order for determinism; each page records `loadTick`/`lastAccessTick` at allocation and the frame stores the owner back-reference. `free(pid)` clears every frame, removes the table, and emits `memory:freed` only when something was released. Internal fragmentation is summed as `pages x 64 - requestedMB`, clamped at zero; external is always 0. `invariants()` checks frame/table back-references, owner uniqueness, swap state, and fragmentation; tests call it after every mutation. The kernel creates the memory manager before the process manager so spawn reserves frames through an admission hook before the PCB becomes visible; termination frees frames through `processManager.onFree`, and snapshot projection overlays `residentPages`/`swappedPages` from the page table. Reset clears frames, tables, and counters. The facade's placeholder memory object and frame builders were removed.

---

### K-011 — Memory access, page faults, FIFO

- **Priority:** P0
- **Depends on:** K-010
- **Size:** L
- **Feature IDs:** F-042, F-043, F-049

**Goal:** Simulated page access, page faults, and FIFO victim selection.

**Scope:**

- Per-process access counter; access page `(pid + counter) % pageCount` every N ticks.
- Resident access updates `lastAccessTick`; no event spam.
- Swapped access raises a fault (swap wiring arrives in K-013; until then treat as fault with no slot).
- `src/kernel/memory/page-replacement.ts` interface; `fifo.ts` selects oldest `loadTick`.
- Fault handling: free frame → load; no free frame → evict victim via policy.
- `memory:page-fault` event with evicted details.
- Tests: fault on non-resident page, FIFO order, eviction updates tables.

**Acceptance criteria:**

- [x] Access interval per profile is respected.
- [x] Resident access updates LRU metadata but emits no event.
- [x] FIFO victim is the oldest loaded page, ties by frame index.
- [x] After eviction, victim's page table entry is non-resident (or swapped in K-013).
- [x] Invariants hold after every fault.
- [x] Page-fault counter increments once per fault.

**Files:** `src/kernel/memory/page-replacement.ts`, `src/kernel/memory/fifo.ts`, `src/kernel/memory/memory-manager.ts`, `src/kernel/kernel.ts`, `tests/kernel/page-fault.test.ts`.

**Implementation notes:** `page-replacement.ts` mirrors the contract's `PageReplacementPolicyImpl`: a strategy only chooses a victim frame from the frames handed to it, so the manager keeps ownership of mutation and events. `fifo.ts` picks the resident page with the oldest `loadTick`, scanning in index order and preferring the lower frame on equal ticks (all pages of one allocation share a tick), skips free frames, and has a no-op `reset`. `memory.access(pid, page)` updates page and frame `lastAccessTick` silently on a hit; an unknown process or out-of-range/non-integer page returns `INVALID_ARGUMENT`; a non-resident page loads into the lowest free frame or evicts a FIFO victim other than the faulting process, increments `pageFaults` once, emits `memory:page-fault` with the frame and optional `evicted` triple, and always logs a narrative line. Allocation now follows ARCHITECTURE §6.6: a request larger than physical memory returns `OUT_OF_MEMORY` up front, otherwise free frames are taken first and FIFO evicts other processes' pages until the request is satisfied. Until K-013 wires swap slots, an evicted page becomes `SWAPPED` with `swapSlot: null` and reloads on demand (contents are simulated, so nothing is lost); the invariant that a swapped page has a slot is therefore deferred to K-013. K-011 still uses FIFO directly because it is the only implemented strategy; K-012 replaces the call with a live policy lookup. The process manager already produced accesses on each profile's interval; the facade now forwards that hook to `memory.access`. The K-010 "full memory fails" tests were rewritten to cover the new eviction path.

---

### K-012 — LRU and page-policy switching

- **Priority:** P0
- **Depends on:** K-011
- **Size:** S
- **Feature IDs:** F-044, F-048

**Goal:** LRU replacement and runtime policy switching.

**Scope:**

- `src/kernel/memory/lru.ts`: oldest `lastAccessTick`; ties by frame index.
- `setPageReplacement(policy)`: validate, emit `memory:policy-changed`, log, persist in snapshot.
- Tests: LRU differs from FIFO on a crafted access sequence; switch takes effect on next eviction; invalid policy rejected.

**Acceptance criteria:**

- [x] LRU uses last access, not load time.
- [x] Switching policy does not evict anything immediately.
- [x] Snapshot `memory.policy` reflects the current value.
- [x] Event and log explain the change.
- [x] FIFO behaviour unchanged after the refactor.

**Files:** `src/kernel/memory/lru.ts`, `src/kernel/memory/page-replacement.ts`, `src/kernel/memory/memory-manager.ts`, `src/kernel/kernel.ts`, `tests/kernel/lru.test.ts`.

**Implementation notes:** `lru.ts` mirrors FIFO but scores by `lastAccessTick`, which both resident hits and fault loads refresh; scanning in index order with a strict `<` comparison makes equal ticks fall back to the lower frame index. `createPageReplacement(policy)` in `page-replacement.ts` is the exhaustive map from contract policy to strategy, and the memory manager now calls it on every victim selection, so a switch applies to the very next eviction with no cached strategy to invalidate. `memory.setPolicy` rejects anything other than `FIFO`/`LRU` with a warning and leaves state untouched, is a no-op for the current policy, and otherwise updates `policy`, emits `memory:policy-changed`, and logs the switch; the snapshot reads the same variable, so it always reports the live policy. The facade delegates through `applyMutation`, so the snapshot refreshes exactly when the event fires. Switching never scans for victims or evicts: the first decision under the new policy is the next allocation/fault. `reset()` restores the configured default. FIFO is untouched apart from the shared factory, and its existing tests still pass.

---

### K-013 — Swapping and swap slots

- **Priority:** P0
- **Depends on:** K-011
- **Size:** M
- **Feature IDs:** F-045, F-042

**Goal:** Pages move between frames and a 32-slot swap area.

**Scope:**

- Swap slot allocation/free with exact accounting.
- Eviction swaps the victim out if a slot is free; fault swaps the target page in.
- `memory:page-swapped-out`, `memory:page-swapped-in` events.
- Page table entries track `SWAPPED` + slot.
- Swap usage in snapshot; swap totals never exceed 2048 MB.
- Tests: swap out/in round trip, slot reuse, swap exhaustion path returns failure, invariants.

**Acceptance criteria:**

- [x] A swapped page has a slot and no frame.
- [x] A resident page has a frame and no slot.
- [x] Swap counters match slot math.
- [x] Freeing a process releases its swap slots.
- [x] Swap exhaustion is reported, not silently ignored.

**Files:** `src/kernel/memory/memory-manager.ts`, `tests/kernel/swap.test.ts`.

**Implementation notes:** The manager owns a 32-entry `swapSlots` array of `{ pid, virtualPage }` (or `null`). Eviction picks a victim with the live policy, then takes the lowest free slot: it writes the slot entry, marks the page `SWAPPED` with `swapSlot` and no frame, clears the frame back-reference, increments `swapsOut`, emits `memory:page-swapped-out` with the frame, slot, and policy, and logs the move. If no slot is free, the eviction is refused before any mutation, so callers get `OUT_OF_MEMORY` with no partial state. Allocation pre-checks `victimsNeeded <= freeSwapSlots` before evicting, so a request that cannot be satisfied never leaves some victims swapped out. A fault on a swapped page captures its slot, allocates/evicts a frame, clears the slot entry, sets the page resident, increments `pageFaults` and `swapsIn`, and emits `memory:page-fault` followed by `memory:page-swapped-in` with the old slot and new frame. Counter deltas are checked in tests against occupied slots (`swapsOut - swapsIn === used slots` when nothing was freed). `free(pid)` clears every slot the process owns alongside its frames and includes swapped MB in `freedMB`. The snapshot derives `swapUsedMB`/`swapFreeSlots` from the slot array, so totals can never exceed 2048 MB. Invariants now require a swapped page to have a slot/no frame, a resident page to have a frame/no slot, and every occupied slot to point back to its page-table entry.

---

### K-014 — OOM killer

- **Priority:** P0
- **Depends on:** K-013
- **Size:** M
- **Feature IDs:** F-047

**Goal:** Deterministic recovery when memory and swap cannot satisfy a request.

**Scope:**

- Victim selection: lowest priority, then largest resident MB, then highest PID.
- Kill victim via process manager; free frames, swap, resources, files; emit `memory:oom` and `process:killed` with `oom`.
- Retry allocation once; if still failing, return `OUT_OF_MEMORY`.
- Narrative log names victim and reason.
- Tests: victim order, retry success, retry failure, counters, no double kill.

**Acceptance criteria:**

- [x] Victim selection matches the documented order exactly.
- [x] OOM kill frees all victim memory and swap.
- [x] Only one retry occurs.
- [x] Requesting process survives when the retry succeeds.
- [x] Log and event include enough detail for the X-Ray.

**Files:** `src/kernel/memory/oom.ts`, `src/kernel/kernel.ts`, `src/kernel/process/process-manager.ts`, `tests/kernel/oom.test.ts`.

**Implementation notes:** `oom.ts` exports the pure `selectOomVictim(processes, { requesterPid, frameSizeMB })`. It filters out the requester, `DONE` rows, and retained (`finishedAtTick !== null`) rows, then sorts a copy by largest numeric priority (lowest importance), largest `residentPages * frameSizeMB` (swapped pages do not help), and highest PID. The kernel facade owns orchestration in `resolveOom(requesterPid, neededMB)`: it snapshots memory for `freeMB`/`swapFreeMB`, emits `memory:oom` with the victim (or `null` when nobody can be sacrificed), logs an error naming the victim, priority, and resident pages, then calls `processManager.kill(pid, "oom")`. The process manager already frees memory through its `onFree` hook and emits `process:killed` with `killedBy: "oom"`, which the stats module counts as `oomKills`. Spawn admission gained an `resolveOom` dependency: on `OUT_OF_MEMORY`, the process manager calls the hook once and, if the kernel reports a kill, retries the same allocation for the same PID exactly once; a second failure is returned unchanged. Page-fault OOM lives in the existing `onMemoryAccess` hook: a failed `memory.access` that returns `OUT_OF_MEMORY` resolves a victim and retries the access once; the requester is excluded from selection, so it survives. Resource and file cleanup are no-ops today because K-015/K-018 have not attached those free hooks yet; the kill path already invokes every registered hook, so they will be released automatically when those tasks land. Tests cover the comparator order, exclusion rules, input immutability, spawn retry success, retry failure, swap-slot release, no-victim reporting, and page-fault survival.

---

### K-015 — Resource manager and wait queues

- **Priority:** P0
- **Depends on:** K-004
- **Size:** M
- **Feature IDs:** F-050, F-056

**Goal:** Single-instance resources with request/grant/release and FIFO wait queues.

**Scope:**

- `src/kernel/resources/resource-manager.ts`: R1/R2/R3, capacity 1.
- `request`: free → grant and continue; held → `WAITING` with `waitingFor.kind = "resource"`.
- `release`: free, wake first waiter, grant, `WAITING → READY`.
- `resource:requested`, `resource:granted`, `resource:released` events.
- On process death, release all held resources and wake waiters.
- Tests: grant, block, queue order, release/wake, death cleanup.

**Acceptance criteria:**

- [x] A resource has at most one holder.
- [x] Wait queue is FIFO and has no duplicates.
- [x] A granted waiter moves to READY with reason `resource-granted`.
- [x] Releasing an unheld resource is a typed error, not a throw.
- [x] Snapshot lists holders and waiters correctly.

**Files:** `src/kernel/resources/resource-manager.ts`, `src/kernel/kernel.ts`, `tests/kernel/resources.test.ts`.

**Implementation notes:** The manager owns `ResourceState` rows for R1 Printer, R2 Scanner, and R3 Disk with capacity 1, holders, and FIFO waiters. It never imports the process manager: a `ResourceProcessPort` exposes `isAlive`, `hold`, `unhold`, `block`, and `wake`, and the kernel implements it over PCBs and `processManager.transition`. `request(pid, resourceId)` validates the resource ID, the live PID, duplicate holds, and duplicate waits, then either grants immediately (`resource:requested` + `resource:granted`, PCB `heldResources` updated) or appends the PID to the queue, sets `waitingFor` to `{ kind: "resource", resourceId, holderPid, queuePosition }`, and moves READY/RUNNING to WAITING with reason `resource-blocked`; it returns `outcome: "blocked"` with `{ granted: false, waiting: true }`. If the process cannot block, the queued PID is rolled back and no event is emitted. `release(pid, resourceId)` removes the holder, emits `resource:released`, and grants the resource to the first live waiter, which wakes to READY with reason `resource-granted` and emits `resource:granted`; dead waiters are skipped. Releasing an unheld resource returns `INVALID_STATE` without throwing or emitting. `releaseAll(pid)` is wired to the process manager's `onFree` hook: it releases every held resource (emitting `resource:released` and waking each queue) and removes the dying PID from every wait queue, so a later grant cannot resurrect it. The kernel snapshot now reads `resources.snapshot()` instead of the K-002 placeholders, and `reset()` clears the manager. The kernel facade keeps the manager private; K-019 will expose `requestResource`/`releaseResource` through the validated syscall layer. Tests use a fake port to drive grants, blocking, FIFO order, duplicate rejection, release/wake, death cleanup, validation, reset, and the kernel's published snapshot.

---

### K-016 — Wait-for graph, deadlock detection, freeze

- **Priority:** P0
- **Depends on:** K-015
- **Size:** L
- **Feature IDs:** F-051, F-052

**Goal:** Exact cycle detection for single-instance resources.

**Scope:**

- `src/kernel/resources/wait-for-graph.ts`: waiting process → holder edges; deterministic node order (PID ascending).
- `src/kernel/resources/deadlock.ts`: DFS white/grey/black, return first cycle path and resources.
- Detection after resource requests and at tick end when waits exist.
- On detection: set snapshot fields, emit `deadlock:detected`, freeze process execution for 3 ticks (clock continues), log.
- Tests: no-cycle cases, 2-cycle, 3-cycle, self-wait, deterministic cycle, freeze behaviour.

**Acceptance criteria:**

- [x] A cycle is reported with participating PIDs and resources.
- [x] No false positive when a holder is not waiting.
- [x] Freeze skips execution but still emits ticks and updates the timeline as idle.
- [x] Detection is deterministic across runs.
- [x] Invariants hold during the freeze.

**Files:** `src/kernel/resources/wait-for-graph.ts`, `src/kernel/resources/deadlock.ts`, `tests/kernel/deadlock.test.ts`.

**Implementation notes:** `wait-for-graph.ts` exports `buildWaitForGraph(ResourceSnapshot[])`, which reads the live holder of each resource in ID order and adds one edge per queued waiter (waiter → current holder) plus a waiter → resource map; nodes are returned sorted by PID. Deriving edges from the live resource table rather than the `holderPid` captured at block time keeps them correct after a release hands the resource to a new owner. `deadlock.ts` exports the pure `findDeadlock(graph)`: a white/grey/black DFS over the sorted node list that returns the first closed cycle and the resources those PIDs wait on, deduplicated in cycle order. The kernel facade holds a `DeadlockState` (`detected`, `cycle`, `resources`, `detectedAtTick`, `freezeUntilTick`, `victimPid`, `recoveredAtTick`) and publishes it in the snapshot. `detectDeadlock()` runs at the end of every tick and immediately after a successful `requestResource` syscall, so a cycle is reported at the request that closes it; while `detected` is set it does nothing. On a cycle it records the state, emits `deadlock:detected` with the cycle, resources, and `freezeUntilTick = tick + deadlockFreezeTicks`, and logs an error. The freeze-check phase skips scheduling, execution, and post-tick work while `tick < freezeUntilTick`, records an idle CPU slice, and keeps publishing `kernel:tick` with `runningPid: null`; the tick equal to `freezeUntilTick` also stays idle and calls the recovery seam. K-017 owns the victim kill and clearing the state. Because detection had to happen at resource requests, K-016 also wires `requestResource` and `releaseResource` through the existing `executeSyscall` switch; K-019 replaces that incremental dispatcher with the validated syscall layer (`syscall:entered`/`exited`, mode, active syscall). Tests cover graph construction, no-wait and free-resource cases, two- and three-process cycles, self-waits, acyclic prefixes, insertion-order determinism, kernel detection at the closing request, the no-false-positive holder case, three idle freeze ticks with the timeline and dispatch count unchanged, and reset.

---

### K-017 — Deadlock recovery and forced scenario

- **Priority:** P0
- **Depends on:** K-016
- **Size:** M
- **Feature IDs:** F-053, F-054, F-055

**Goal:** Recover from deadlock deterministically and provide the chaos scenario.

**Scope:**

- Victim: lowest priority, then youngest arrival, then highest PID.
- Kill, release resources, wake eligible waiters, clear cycle, emit `deadlock:recovered`, log.
- `injectChaos("force-deadlock")`: validate R1/R2 free, spawn A/B, schedule opposite-order requests deterministically.
- Failure path returns `RESOURCE_BUSY` without corrupting state.
- Tests: recovery order, resource release, waiter wake, scenario forms and clears a cycle, repeated injection guarded.

**Acceptance criteria:**

- [x] Recovery happens exactly at `freezeUntilTick`.
- [x] Victim matches the documented order.
- [x] All victim resources are released and waiters woken.
- [x] Cycle clears and normal scheduling resumes.
- [x] Scenario is deterministic and safe to trigger twice.

**Files:** `src/kernel/resources/deadlock.ts`, `src/kernel/kernel.ts`, `tests/kernel/deadlock-recovery.test.ts`.

**Implementation notes:** `deadlock.ts` gained `selectDeadlockVictim(cycle, processes)`: it keeps the cycle's live rows and sorts by largest numeric priority (lowest importance), then largest `arrivalTick` (youngest), then highest PID, returning the first PID or `null`. The facade's `recoverFromDeadlock()` runs on the tick equal to `freezeUntilTick`, captures the victim's `heldResources`, kills it with `processManager.kill(pid, "deadlock")`, and clears the cycle. The kill's existing `onFree` hooks free memory and call `resources.releaseAll(pid)`, which emits `resource:released`, removes the victim from every wait queue, and grants each freed resource to its first live waiter (waking it to READY and emitting `resource:granted`). The facade then records `victimPid`/`recoveredAtTick`, emits `deadlock:recovered` with the victim, released IDs, and cycle, and logs a warning; the next tick dispatches the survivor normally. `injectChaos("force-deadlock")` validates that no scenario/deadlock is active (`INVALID_STATE`) and that R1/R2 have no holder or waiter (`RESOURCE_BUSY`), spawns `deadlock-a` then `deadlock-b`, and records a four-step scenario. Each post-tick step fires only when its own process is RUNNING, so the order A→R1, B→R2, A→R2, B→R1 is identical under every scheduler: A takes R1, B takes R2, A blocks on R2, then B blocks on R1 and the request helper detects the cycle. The scenario clears itself when step three closes the cycle; a participant dying aborts it with a warning. Reset clears the pending scenario. Tests cover the victim order (priority, arrival, PID), DONE/out-of-cycle exclusion, recovery exactly at `freezeUntilTick`, survivor wake and scheduling resume, multi-resource release, the full forced scenario with exact tick/payload determinism, duplicate-injection rejection, `RESOURCE_BUSY` with no spawn, and re-injection after reset.

---

### K-018 — In-memory file system and seed

- **Priority:** P0
- **Depends on:** K-004
- **Size:** L
- **Feature IDs:** F-060, F-065

**Goal:** A deterministic in-memory file tree with seeded content and path safety.

**Scope:**

- `src/kernel/fs/path.ts`: normalize, resolve, reject `..`, handle trailing slashes.
- `src/kernel/fs/file-system.ts`: tree, create/read/write/delete/list/stat, handles, max 64 KB.
- `src/kernel/fs/seed.ts`: `/home/readme.txt`, `/home/notes/os-notes.txt`, `/home/notes/scheduling.txt`, `/apps`, `/tmp`.
- Handles per process; auto-close on death.
- Snapshot summary (tree metadata, not all content).
- Tests: path normalization, traversal rejection, CRUD, size limit, seed reset, handle cleanup.

**Acceptance criteria:**

- [x] Absolute paths only; `..` rejected.
- [x] No operation escapes the simulated root.
- [x] Seed matches the documented tree.
- [x] Max file size enforced with `INVALID_ARGUMENT` or `IO_ERROR`.
- [x] Deleting a non-empty directory fails cleanly.
- [x] Reset restores the seed exactly.

**Files:** `src/kernel/fs/**`, `tests/kernel/fs.test.ts`.

**Implementation notes:** `path.ts` exports `normalizePath` (absolute only, empty and `.` segments dropped, trailing slashes ignored, any `..` rejected, `""` treated as `/` like the mock), `parentPath`, and `baseName`. `seed.ts` fixes the documented tree: `/home`, `/home/notes`, `/apps`, `/tmp`, plus `/home/readme.txt`, `/home/notes/os-notes.txt`, and `/home/notes/scheduling.txt` with the demo text. `file-system.ts` holds a `Map<path, entry>` and `Map<handle, {pid, path, mode}>`; `open` creates a missing file for `w`/`rw` when the parent directory exists, rejects `r` on a missing file, rejects directories, and truncates on `w`; `read`/`write` require a handle owned by the calling PID with the right mode; `write` enforces `MAX_FILE_SIZE_BYTES` with `IO_ERROR`; `mkdir`/`unlink`/`readdir`/`stat` validate the normalized path; `unlink` refuses the root, missing paths, and non-empty directories. Mutations emit `fs:file-created`, `fs:file-written`, `fs:directory-created`, and `fs:file-deleted`; reads are silent. The module never imports the process manager: a `FileProcessPort.adjustOpenFileCount` keeps `ProcessSnapshot.openFileCount` in step, and `closeAll(pid)` is attached to the process `onFree` hook so handles vanish on death. `reset()` closes handles through the port, reseeds, and resets the handle counter. `snapshot()` builds the metadata tree (no content) for the kernel snapshot, and `invariants()` checks root/parent links, size limits, and handle targets. The facade now publishes `filesystem.snapshot()` instead of the placeholder and resets the module. Data is not counted against simulated RAM, and read/write latency plus syscall wiring land in K-019. Tests cover path normalization and traversal rejection, the exact seed tree, directory/file creation, truncate vs append, read slicing, size limit, invalid paths/directories/missing files, non-empty directory deletion, per-process handle ownership, death cleanup, reset, events, invariants, and the kernel's published/reset tree.

---

### K-019 — Syscall layer and file-system syscalls

- **Priority:** P0
- **Depends on:** K-018
- **Size:** L
- **Feature IDs:** F-061, F-062, F-063, F-064

**Goal:** One validated entry point for every app operation.

**Scope:**

- `src/kernel/syscall/dispatch.ts`: validate PID, state, args; mode events; typed results.
- `src/kernel/syscall/handlers.ts`: spawn, exit, kill, yield, sleep, alloc, free, FS calls, resources, listProcesses, getpid, gettime, wait.
- `src/kernel/syscall/errors.ts`: error codes and helpers.
- `syscall:entered` / `syscall:exited`, `kernel:mode-changed`.
- FS read/write block for 2 ticks; completion wakes the process.
- Tests: success and error for every syscall; mode events; blocked outcome; no throw.

**Acceptance criteria:**

- [x] Unknown syscall returns `NOT_IMPLEMENTED`.
- [x] Invalid PID/state/args return typed errors.
- [x] Mode is `KERNEL` only during execution; `activeSyscall` is set and cleared.
- [x] Blocking calls return `outcome: "blocked"` and wake correctly.
- [x] `listProcesses` returns sorted summaries with no live objects.
- [x] Every expected error is logged.

**Files:** `src/kernel/syscall/**`, `src/kernel/memory/memory-manager.ts`, `src/kernel/process/process-manager.ts`, `src/kernel/kernel.ts`, `tests/kernel/syscall.test.ts`.

**Implementation notes:** `errors.ts` owns the result constructors (`ok`, `fail`, `notImplemented`) and argument guards. `handlers.ts` implements every contract syscall. Dispatch validates the caller (missing/DONE → `NOT_FOUND` without mode events), emits `syscall:entered`, flips the facade to `KERNEL` with `activeSyscall = {pid, name, startedTick}`, emits `kernel:mode-changed`, runs the handler under `try/finally` so a bug can never leave KERNEL mode, restores `USER`, and emits `syscall:exited` with `ok`/`blocked`/`error` plus the error code. Errors are logged at `warn` with `source: "syscall"`; blocking calls are logged at `info`. Per-call rules: `yield`, `sleep`, `requestResource`, `wait`, `read`, and `write` require `RUNNING`; `spawn`, `exit`, `kill`, `alloc`, `free`, and the non-blocking FS calls accept any live caller (the process state machine forbids `READY → WAITING`, so only a RUNNING process can park). `sleep` and read/write set `waitingFor.kind = "io"` with `wakeAtTick = tick + ticks` or `tick + FILE_IO_LATENCY_TICKS`, transition to `WAITING`, and return `blocked`; `wakeCompleted` now also wakes `kind: "child"` waits when the child is DONE or missing, and the existing tick-3 resolution returns the process to READY. FS calls perform the data operation immediately and then park for read/write only (the task spec), matching the mock's data timing. `read`/`write` verify the caller is RUNNING before touching the file system, so a refused write leaves file contents and the handle offset unchanged. `alloc`/`free` use new `memory.grow`/`memory.shrink` helpers that reserve or release whole frames with the same eviction and swap pre-checks as `allocate`, update the PCB request, and emit `memory:allocated`/`memory:freed`. `listProcesses` filters DONE rows and keeps PID order. The facade publishes `syscalls.mode()`/`activeSyscall()` instead of the constants and resets them. Tests cover dispatch mode/active sequencing, unknown PID (log only, no mode events), error logging, unknown names, process/memory/FS/resource/wait success and error paths, two-tick read/write blocking and wake, handle ownership, and INVALID_STATE for a READY caller. Full suite 484 tests; typecheck, lint, and build pass.

---

### K-020 — Chaos scenarios and scenario wiring

- **Priority:** P0
- **Depends on:** K-014, K-017, K-019
- **Size:** M
- **Feature IDs:** F-047, F-054, F-079, F-080

**Goal:** The three demo chaos actions, fully deterministic and recoverable.

**Scope:**

- Memory leak process: grows 32 MB every 5 ticks.
- Fork bomb: spawns 2 children every 2 ticks until the process limit; spawn failures logged cleanly.
- Forced deadlock: delegates to K-017.
- `injectChaos()` returns `ActionResult`, emits `chaos:injected`, guards duplicate active scenarios.
- Tests: each scenario's first 30 ticks, limit behaviour, no crash on repeat, reset clears all.

**Acceptance criteria:**

- [x] Each button produces a visible, logged effect.
- [x] Repeated injection does not duplicate the scenario.
- [x] Fork bomb stops cleanly at 64 processes.
- [x] Memory leak can reach swap and OOM.
- [x] Reset clears all chaos state.

**Files:** `src/kernel/kernel.ts`, `src/kernel/process/workload.ts`, `tests/integration/chaos.test.ts`.

**Implementation notes:** `injectChaos` requires a booted kernel (`INVALID_STATE` before boot, matching the mock) and runs through `applyMutation`. `memory-leak` and `fork-bomb` reject a second live process of the same kind with `INVALID_STATE`, spawn their scenario process, emit `chaos:injected` with the contract `details`, and log a `warn` on `chaos`; `force-deadlock` stays delegated to K-017. `runPostTick` now advances the memory-leak and fork-bomb scenarios before the K-017 deadlock script. Both scenarios gate on the global tick modulo `CHAOS.*.intervalTicks` so they fire exactly once per interval: each live `memory-leak` process calls `memory.grow(pid, 32)` and updates `pcb.memoryRequestedMB`, retrying once after `resolveOom` (with `neededMB = frameSizeMB`, matching the mock's frame-level OOM) and logging growth at `warn` or failure at `error`; each live `fork-bomb` parent spawns two `fork-bomb-child` processes with its `pid` as `parentPid`, logging the first typed spawn failure at `warn` and stopping that round cleanly. The scenarios have no separate mutable state beyond the scenario processes, so `reset()` clears them with the process table and memory manager. `tests/integration/chaos.test.ts` (7 tests) covers pre-boot rejection, the first 30 ticks of the leak and fork bomb, duplicate guards, swap and OOM pressure, the 64-process limit and clean spawn-failure warning, delegated force-deadlock recovery, and reset followed by re-injection. Full suite 491 tests; typecheck, lint, and build pass.

---

### K-021 — Integration, invariants, contract tests

- **Priority:** P0
- **Depends on:** K-020
- **Size:** L
- **Feature IDs:** F-090, F-097

**Goal:** Prove the kernel is deterministic, contract-compliant, and internally consistent.

**Scope:**

- `tests/integration/scenarios.test.ts`: boot → apps → scheduler switch → memory pressure → deadlock → kill → reset.
- `tests/integration/invariants.test.ts`: every invariant from `INTERFACES.md` §16 after every tick.
- `tests/contract/contract.test.ts`: real kernel against shared shapes; run the same suite against the mock.
- Determinism test: two kernels with the same config/inputs produce identical event type/seq/tick sequences.
- Event coverage test: every event type emitted at least once across the suite.
- Document any intentional deviation.

**Acceptance criteria:**

- [x] All invariants hold in all scenarios.
- [x] Determinism test passes across 200 ticks.
- [x] Every event type is exercised.
- [x] Contract suite passes against the real kernel and the mock.
- [x] No test depends on wall-clock time.
- [x] CI runs the full suite.

**Files:** `tests/integration/**`, `tests/contract/**`.

**Implementation notes:** Extracted the observer contract suite into `tests/contract/observer-suite.ts` and the executable §16 checker into `tests/contract/invariants.ts`; `tests/contract/contract.test.ts` now runs the same suite against both `createKernel()` and the mock (with shared-shape tests for booted snapshot fields, defined payloads, chronological history, listener isolation, and reset equivalence), and `tests/contract/mock.test.ts` reuses the shared helpers. Added `tests/integration/invariants.test.ts` (six scenarios checking all §16 invariants plus tick/seq monotonicity after every tick and mutation), `tests/integration/scenarios.test.ts` (full boot → five apps → live scheduler switches → swap/fault/swap-in → forced deadlock detection/freeze/recovery → kill → reap → reset journey), `tests/integration/determinism.test.ts` (two 200-tick runs with identical config/script compared event-by-event and by checkpoints), and `tests/integration/event-coverage.test.ts` (all 31 `KernelEventType` values emitted by the real kernel, with an exhaustiveness type assertion).

**Documented deviations:** (1) Real-kernel `pause()/resume()/step()/setSpeed()` are intentional no-ops because pause/step/speed are runtime/clock-driver overlay state (`src/runtime/runtime-controller.ts`); the mock implements them directly. The suite parameterizes `clockControls` and asserts no-op behavior plus an unchanged snapshot on the real kernel. (2) The real kernel has 31 event types (the contract map is authoritative), not the 30 listed in the early task notes. (3) Two canned UI-owned mock fixtures in `src/mocks/scenarios.ts` drift from strict page accounting (`memory-pressure` PID 6 reports 3 pages for 128 MB; `recovery` DONE PID 6 reports 1 resident page); the strict checker is unchanged for kernels and scenarios, and `assertKernelInvariants` accepts an explicit `allowMockFixturePageDrift` option used only when validating those canned fixtures. Tracked for UI as K2U-005 in `docs/requests/from-kernel.md`. (4) `process:preempted` with reason `"yield"` is never emitted because syscall `yield` only transitions the process to READY; the event type itself is covered via RR and PRIORITY preemption. Full suite 517 tests; typecheck, lint, and build pass.

---

### K-022 — Performance, bounds, final kernel polish

- **Priority:** P1
- **Depends on:** K-021
- **Size:** M
- **Feature IDs:** F-038, F-094

**Goal:** Keep the kernel fast and bounded under fork bomb and long sessions.

**Scope:**

- Profile a 1000-tick fork-bomb scenario.
- Cap event history, CPU timeline, DONE retention, and process count.
- Remove deep clones from hot paths; keep snapshot construction O(processes + frames + resources).
- Add a tick-time benchmark test with a generous CI threshold.
- Review every kernel file for comments, naming, and viva readability.
- Ensure no `any` without justification and no dead code.

**Acceptance criteria:**

- [x] A tick stays under 16 ms in the benchmark on CI-class hardware (or the threshold is documented).
- [x] No unbounded array or map growth.
- [x] Every algorithm file has a short header comment explaining the concept.
- [x] No TODO left in P0 paths.
- [x] Kernel coverage of critical algorithms is documented.

**Files:** `src/kernel/**`, `tests/integration/performance.test.ts`.

**Implementation notes:** Added `tests/integration/performance.test.ts` (2 tests). The benchmark boots a 4096 MB / 0 swap kernel, injects a fork bomb, and runs 1000 ticks while the 64-process cap stays saturated; it asserts average and p95 tick time stay under the 16 ms PRD NFR-02 / F-094 budget (generous CI margin, measured with `performance.now()` only inside the test) and checkpoints process, CPU timeline (120), CPU timeline tick continuity, and event history (1000) caps with `lastEventSeq` continuity. The second test runs a 200-tick spawn/kill churn session with `doneRetentionTicks: 5` and proves DONE rows are reaped, memory returns to 16 free frames, and process/event/timeline structures stay bounded. Trimmed hot paths without contract changes: `processManager.livePidsOfKind()` / `hasLiveKind()` replace full `snapshots()` scans in chaos growth, spawn, and injection; `memory.freeCounts()` replaces the full memory snapshot in `resolveOom`; `resources.hasWaiters()` short-circuits per-tick deadlock detection when no process waits; `processManager.snapshots()` / `summaries()` rely on monotonic PID insertion order instead of re-sorting. Cleaned task-history comments from the façade and subsystem headers so every algorithm file opens with a concept-first header; no `any`, TODO/FIXME, or dead code remains in `src/kernel/**`. Added `src/kernel/README.md` mapping every critical algorithm (schedulers, FIFO/LRU, paging/swap/OOM, wait-for graph/deadlock/recovery, processes/workload, event ring, stats, FS, syscalls, chaos) to its source and test files, listing bounded structures, and documenting the benchmark threshold. Full suite 519 tests across 43 files; typecheck, lint, and build pass.

---

## 5. Cross-cutting kernel rules

1. **Tick order is law.** Follow `ARCHITECTURE.md` §6.2.
2. **One state-change helper.** All transitions emit `process:state-changed`.
3. **Free everything on death.** Frames, swap, resources, file handles.
4. **No wall clock, no randomness.** Seed only if truly needed, stored in config.
5. **Deterministic iteration.** Sort by PID.
6. **Errors are data.** Expected failures return typed results.
7. **Log the why.** If a viewer would ask, the kernel log answers.
8. **No UI imports.** Not even a type from `src/ui`.
9. **Bounded structures.** Ring buffers and caps everywhere.
10. **Tests first for algorithms.** Scheduler, replacement, OOM, deadlock, syscalls.

---

## 6. Handoff checklist

Before ending a kernel session:

- [ ] Task status updated (`IN_PROGRESS` / `REVIEW` / `DONE` / `BLOCKED`).
- [ ] Branch pushed.
- [ ] PR opened with the template.
- [ ] `npm run typecheck`, `lint`, `test`, `build` pass.
- [ ] Log entry appended to `docs/logs/kernel.md`.
- [ ] Requests written to `docs/requests/from-kernel.md`.
- [ ] Next task named explicitly.
- [ ] No uncommitted work left behind.

---

## 7. Notes for the UI Owner

- Do not edit this file; open a request in `docs/requests/from-ui.md`.
- Kernel events and snapshots are the only integration surface.
- If a shape is missing, request a contract change; do not read kernel internals.
- Mock data must use the same shapes as this board's events.
- The kernel will not emit UI-specific fields; derive display values in the UI.

---

**Board rule:** a task is not done because the code exists. It is done when the contract holds, the tests pass, the PR is merged, and the log explains it.
