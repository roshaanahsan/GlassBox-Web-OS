# GlassBox Web OS — System Architecture

| Field | Value |
|---|---|
| Document ID | GBW-ARCH-001 |
| Version | 1.0 |
| Status | Approved for build |
| Date | 2026-12-05 |
| Owner | Both owners |
| Related | `PRD.md`, `FEATURES.md`, `INTERFACES.md`, `OS_CONCEPTS.md`, `DECISIONS.md` |
| Purpose | Define the system structure, module boundaries, data flow, and implementation rules. |

---

## 1. Architectural goals

| ID | Goal | Consequence |
|---|---|---|
| A1 | The kernel must be testable without a browser | Kernel is pure TypeScript: no React, no DOM, no `setInterval`, no `Date.now`. |
| A2 | The X-Ray panel must show real kernel decisions | UI consumes kernel events and snapshots only; no hardcoded demo values. |
| A3 | Two people and two AIs must build in parallel | Clear folder ownership, frozen contracts, mockable interfaces, small modules. |
| A4 | The simulation must be deterministic | Fixed workload profiles, seeded randomness if needed, tick-driven execution. |
| A5 | The demo must stay responsive | Bounded event history, capped process count, memoised UI, no unbounded DOM. |
| A6 | The system must be explainable in a viva | One algorithm per small file; explicit state machine; documented invariants. |
| A7 | The app must run as a static site | No backend, no runtime secrets, relative/static assets, GitHub Pages compatible. |

---

## 2. System context

```text
┌──────────────────────────────────────────────────────────────────────┐
│                            Browser tab                              │
│                                                                      │
│  ┌─────────────────────────────┐   ┌──────────────────────────────┐ │
│  │ Desktop + Apps (React)      │   │ X-Ray Panel (React)          │ │
│  │                             │   │                              │ │
│  │ Terminal  Notepad  Calc     │   │ CPU timeline  Memory bar     │ │
│  │ Files     Task Manager      │   │ State board   Deadlock graph │ │
│  │                             │   │ Kernel log    Controls       │ │
│  └──────────────┬──────────────┘   └──────────────┬───────────────┘ │
│                 │ KernelClient                    │ ObserverAPI      │
│                 ▼                                 ▼                  │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │                    Runtime / KernelProvider                    │  │
│  │        clock driver · pause/step/speed · subscriptions         │  │
│  └──────────────────────────────┬─────────────────────────────────┘  │
│                                 │ tick / snapshot / events           │
│                                 ▼                                    │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │                    GlassBox Kernel (pure TS)                   │  │
│  │                                                                │  │
│  │  Clock → Process Manager → Scheduler                           │  │
│  │          Memory Manager → Resource Manager → Deadlock           │  │
│  │          File System → Syscall Layer → Event Bus → Stats       │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  Static assets only. No backend, database, or network at runtime.    │
└──────────────────────────────────────────────────────────────────────┘
```

The browser is the only runtime. There is no server-side component, no database, and no authentication. The production build is a static bundle. The optional Windows app (D-046) shows that same bundle in a fullscreen Electron window and adds only a power-off call.

---

## 3. Design principles

1. **Kernel first, visuals second.** The kernel is the source of truth; the UI observes it.
2. **One writer per state.** Only the kernel mutates kernel state; only the UI mutates window state.
3. **Events describe what happened; snapshots describe what is.** The X-Ray uses both.
4. **Contracts before code.** `INTERFACES.md` is frozen before parallel implementation.
5. **Small modules, small files.** Each algorithm should be readable in one sitting.
6. **Deterministic by default.** No hidden time or randomness in kernel logic.
7. **Simplicity over realism.** This is a teaching model, not a production OS.
8. **No shared mutable coordination files.** Each AI owns its task file, log, and outbox.
9. **Every visual must be traceable.** If the X-Ray shows it, the kernel emitted it.
10. **The demo is the acceptance test.** If the three-minute script fails, the feature is not done.

---

## 4. Layers and dependency rules

```text
┌──────────────────────────────────────────────┐
│  Apps + Desktop UI                           │  React, CSS Modules
├──────────────────────────────────────────────┤
│  X-Ray UI                                    │  React, SVG, CSS
├──────────────────────────────────────────────┤
│  Runtime (KernelProvider, ClockDriver)       │  React + browser APIs
├──────────────────────────────────────────────┤
│  Shared contracts (types, constants, events) │  Pure TypeScript
├──────────────────────────────────────────────┤
│  Kernel (process, scheduler, memory, ...)    │  Pure TypeScript
└──────────────────────────────────────────────┘
```

### 4.1 Allowed imports

| From | May import | Must not import |
|---|---|---|
| `src/kernel/**` | `src/shared/**`, other kernel modules | React, DOM, UI, apps, runtime |
| `src/shared/**` | Nothing from kernel/ui/runtime | Any implementation module |
| `src/runtime/**` | `src/kernel/**` (facade only), `src/shared/**`, React | `src/ui` internals, `src/apps` internals |
| `src/ui/**` | `src/shared/**`, `src/runtime` hooks, `src/ui` internals | kernel internals, direct process mutation |
| `src/apps/**` | `src/shared/**`, `src/runtime` client hook, UI primitives | kernel internals |
| `src/mocks/**` | `src/shared/**` | kernel internals (except contract types) |

### 4.2 Enforcement

- ESLint `no-restricted-imports` rules for kernel → React/UI and UI → kernel internals.
- Code review checks the dependency table.
- A kernel test imports only `src/kernel` and `src/shared`, never React.

---

## 5. Folder structure

```text
src/
├── kernel/
│   ├── kernel.ts                 # facade/orchestrator
│   ├── config.ts                 # defaults and validation
│   ├── clock.ts                  # tick counter, pause-free time logic
│   ├── events/
│   │   ├── event-bus.ts          # emit, subscribe, ring buffer
│   │   ├── event-types.ts        # re-export shared event contracts
│   │   └── logger.ts             # narrative kernel log helper
│   ├── process/
│   │   ├── pcb.ts                # PCB creation and helpers
│   │   ├── process-manager.ts    # table, states, spawn, kill, tick execution
│   │   └── workload.ts           # default app profiles and burst/idle logic
│   ├── scheduler/
│   │   ├── scheduler.ts          # Scheduler interface
│   │   ├── round-robin.ts
│   │   ├── priority.ts
│   │   ├── sjf.ts
│   │   └── index.ts              # factory
│   ├── memory/
│   │   ├── memory-manager.ts     # frames, page tables, allocation
│   │   ├── page-replacement.ts   # policy interface
│   │   ├── fifo.ts
│   │   ├── lru.ts
│   │   └── oom.ts                # victim selection helper
│   ├── resources/
│   │   ├── resource-manager.ts   # holders, waiters, request/release
│   │   ├── wait-for-graph.ts     # graph construction
│   │   └── deadlock.ts           # DFS cycle detection and recovery
│   ├── fs/
│   │   ├── file-system.ts        # tree, paths, handles
│   │   ├── path.ts               # normalize/resolve
│   │   └── seed.ts               # initial files
│   ├── syscall/
│   │   ├── dispatch.ts           # name → handler, validation, mode events
│   │   ├── handlers.ts           # spawn/exit/kill/alloc/fs/resource
│   │   └── errors.ts             # typed error codes
│   ├── stats/
│   │   └── stats.ts              # counters and averages
│   └── types.ts                  # internal kernel types (not public contracts)
├── shared/
│   ├── contracts.ts              # public types, events, snapshots, APIs
│   ├── constants.ts              # memory, ticks, limits, defaults
│   └── palette.ts                # PID colour palette (UI-safe)
├── runtime/
│   ├── kernel-provider.tsx       # React provider and context
│   ├── clock-driver.ts           # setTimeout loop, pause/step/speed
│   ├── use-kernel.ts             # snapshot/event hooks
│   └── runtime-controller.ts     # wires kernel + driver + observer API
├── ui/
│   ├── desktop/
│   │   ├── Desktop.tsx
│   │   ├── BootScreen.tsx
│   │   ├── MenuBar.tsx           # focus, CPU, tick, system buttons
│   │   ├── Dock.tsx              # launcher and the five apps
│   │   ├── Guide.tsx             # demo tour and shortcuts
│   │   └── AppLauncher.tsx
│   ├── windows/
│   │   ├── WindowManager.tsx
│   │   ├── Window.tsx
│   │   └── window-state.ts
│   ├── xray/
│   │   ├── XRayPanel.tsx
│   │   ├── CpuTimeline.tsx
│   │   ├── MemoryBar.tsx
│   │   ├── ProcessStates.tsx
│   │   ├── DeadlockGraph.tsx
│   │   ├── KernelLog.tsx
│   │   ├── ModeBadge.tsx
│   │   └── Controls.tsx
│   ├── artwork/                  # icons, logo, wallpaper
│   ├── theme/                    # day and night
│   ├── components/               # buttons, select, tooltip, badge
│   └── hooks/
├── styles/
│   ├── tokens.css
│   └── global.css
├── apps/
│   ├── terminal/
│   ├── notepad/
│   ├── calculator/
│   ├── files/
│   └── task-manager/
├── mocks/
│   ├── mock-kernel.ts            # contract-compliant fake
│   └── scenarios.ts              # canned snapshots/events
├── App.tsx
└── main.tsx
tests/
├── kernel/
│   ├── scheduler.test.ts
│   ├── memory.test.ts
│   ├── deadlock.test.ts
│   ├── syscall.test.ts
│   └── fs.test.ts
├── integration/
│   ├── scenarios.test.ts
│   ├── chaos.test.ts
│   ├── invariants.test.ts
│   └── performance.test.ts
├── contract/
│   ├── contract.test.ts
│   └── mock.test.ts
└── ui/
    ├── window-manager.test.tsx
    ├── terminal.test.tsx
    └── xray.test.tsx
```

### 5.1 Ownership

| Path | Owner | Rule |
|---|---|---|
| `src/kernel/**` | Kernel Owner | Only kernel owner edits. |
| `src/shared/**` | Both (frozen) | Contract changes only via a dedicated PR; both review. |
| `src/runtime/**` | UI Owner | Uses the kernel facade; no kernel internals. |
| `src/ui/**`, `src/apps/**`, `src/styles/**` | UI Owner | Only UI owner edits. |
| `src/mocks/**` | UI Owner | Must follow `INTERFACES.md`. |
| `tests/kernel/**` | Kernel Owner | — |
| `tests/ui/**` | UI Owner | — |
| Root config, CI, `package.json` | Both; one build owner | Changes announced before merge. |

---

## 6. Kernel architecture

### 6.1 Kernel facade

`src/kernel/kernel.ts` is the only public entry point. It wires the modules and exposes:

```ts
createKernel(config?: Partial<KernelConfig>): Kernel
```

The facade owns:

- boot/reset,
- the tick sequence,
- module wiring,
- snapshot construction,
- event emission,
- host actions (`spawnApp`, `kill`, `syscall`, `setScheduler`, `setPageReplacement`, `injectChaos`).

Internal modules receive narrow interfaces, not the whole kernel, to avoid circular dependencies.

### 6.2 Simulated clock and tick lifecycle

The kernel has no timer. The runtime calls `kernel.tick()` at the selected cadence. This keeps the kernel deterministic and makes single-step trivial.

**Tick sequence (exact order):**

1. **Guard:** if not booted, return.
2. **Advance time:** `tick += 1`.
3. **Resolve completions:** sleep, file-I/O, and resource waits whose `wakeAtTick <= tick` move `WAITING → READY`; reset their burst and quantum counters.
4. **Deadlock freeze:** if `freezeUntilTick > tick`, skip execution, record an idle CPU slot, emit the tick summary, and return. If `freezeUntilTick === tick`, run recovery first.
5. **Scheduler evaluation:**
   - If the current process is `RUNNING` and its Round-Robin quantum is exhausted, preempt it with reason `quantum`.
   - If the scheduler says the current process should be preempted (Priority), preempt it.
   - If no process is `RUNNING`, pick the next `READY` process and dispatch it.
6. **Execute one tick of the running process:**
   - increment `cpuTicks`, `quantumUsed`;
   - decrement `remainingTicks`;
   - perform a simulated memory access every N ticks;
   - if the burst ends, move to `WAITING` for the idle duration;
   - if a kill/exit was requested, finalize the process.
7. **Post-tick subsystems:** handle page faults/evictions caused by the access, process resource requests, and resolve OOM if memory could not be satisfied.
8. **Deadlock check:** if any resource wait exists, build the wait-for graph and detect a cycle.
9. **Stats and timeline:** update counters and append `{ tick, pid | null }` to the CPU timeline.
10. **Publish:** build a new snapshot, emit `kernel:tick` with a summary, and notify subscribers.

**Important:** a process killed during steps 6–8 becomes `DONE`; it must not run again in the same tick. If the running process dies, the CPU is recorded as used by that PID for the tick, then the next tick selects a new process.

### 6.3 Clock driver (runtime, not kernel)

`src/runtime/clock-driver.ts` owns wall-clock cadence:

- `TICK_MS_AT_1X = 500` (2 ticks per second at 1×).
- Speed range `0.25×–8×`; delay = `500 / speed`.
- `setTimeout` chain, not `setInterval`, so speed changes and pause are clean.
- `pause()` clears the timer.
- `step()` calls `kernel.tick()` once and is enabled only while paused.
- `resume()` restarts the chain.
- The driver must never run two ticks concurrently; JavaScript’s single thread plus a `tickInProgress` guard is sufficient.
- React StrictMode must not create two kernels or two drivers; create the runtime singleton outside render or guard initialization in a ref.

Pause/speed affect **when** ticks happen, not the kernel state transition logic.

### 6.4 Process manager

The process manager owns:

- `Map<pid, PCB>`,
- the ready queue,
- the current PID,
- PID allocation,
- state transitions,
- spawn/kill/exit,
- per-tick workload execution.

**State machine:**

```text
NEW ──admit──▶ READY ──dispatch──▶ RUNNING ──burst end──▶ WAITING
                 ▲                    │                      │
                 │                    ├──preempt/quantum─────┘
                 │                    ├──yield───────────────┘
                 │                    └──exit───────────────▶ DONE
                 └────────wake────────┘
READY/WAITING ──kill──▶ DONE
```

Rules:

- Exactly one process is `RUNNING` or none.
- A process in `DONE` has no frames, swap slots, open files, or held resources.
- PID is never reused during a session.
- `spawn` validates the process limit and memory before creating the PCB.
- `kill` is idempotent for already-DONE processes.
- Every transition goes through one helper that emits `process:state-changed`.

**Workload model:** apps are simulated processes, not real JavaScript programs. Each app has a fixed profile (priority, burst, idle, memory, access interval). While RUNNING it consumes its burst; when the burst ends it enters `WAITING` for the idle duration (simulated I/O), then returns `READY` with a fresh burst. User actions add syscalls but do not execute arbitrary app code inside the kernel.

**DONE retention:** done processes stay in the snapshot for 20 ticks for the X-Ray, then leave the active table; aggregate stats remain.

### 6.5 Scheduler subsystem

The scheduler uses the Strategy pattern. The kernel owns the ready queue and quantum counter; the scheduler only answers two questions:

1. Which ready process should run next?
2. Should the current process be preempted?

| Algorithm | Selection | Preemption |
|---|---|---|
| Round Robin | First ready process (FIFO) | After 4-tick quantum |
| Priority | Lowest numeric priority; ties by arrival, then PID | If a ready process has higher priority than the current one |
| SJF | Smallest remaining burst; ties by arrival, then PID | None (non-preemptive) |

Live switching:

- `setScheduler(algorithm)` validates and emits `scheduler:changed`.
- Priority: immediately re-evaluate; preempt if needed.
- RR/SJF: take effect at the next scheduling point.
- The scheduler object is stateless except for optional bookkeeping; the kernel’s queue remains the single source of truth.

### 6.6 Memory subsystem

**Constants:** 1024 MB total, 64 MB frames (16), 2048 MB swap (32 slots).

Data:

- `Frame[]`: owner PID, virtual page, `loadTick`, `lastAccessTick`.
- `SwapSlot[]`: owner PID, virtual page.
- Per-process page table: virtual page → resident frame or swap slot.
- Counters: page faults, swaps in/out, OOM kills.

Operations:

- `allocate(pid, mb)`: pages = ceil(mb / 64); take free frames; if none, evict via policy; if swap full, return `NO_MEMORY` for OOM handling.
- `access(pid, page)`: resident → update LRU; swapped → page fault → load into a free frame or evict a victim; not allocated → syscall error.
- `free(pid)`: release frames and swap slots.
- `selectVictim(policy)`: FIFO = oldest `loadTick`; LRU = oldest `lastAccessTick`.

**OOM orchestration:** the memory manager does not kill processes itself. It returns a failure result; the kernel asks the process manager for a victim (lowest priority, largest resident memory, highest PID), kills it, frees its memory/resources, and retries once. This avoids a memory ↔ process ↔ resource dependency cycle.

**Fragmentation:** internal = allocated MB − requested MB; external = 0 because paging is used. Document this explicitly in the UI tooltip.

### 6.7 Resource and deadlock subsystem

- Resources: R1 Printer, R2 Scanner, R3 Disk; capacity 1 each.
- `request(pid, resourceId)`: free → grant; held → WAITING + wait queue.
- `release(pid, resourceId)`: free; wake first waiter; grant.
- Deadlock detection builds a wait-for graph from waiting processes and resource holders.
- DFS with white/grey/black colouring returns the first cycle path.
- On detection: set `detected`, `cycle`, `detectedAtTick`; freeze process execution for 3 ticks; after the freeze, choose a victim and kill it.
- Recovery releases the victim’s resources, wakes eligible waiters, clears the cycle, and resumes.
- Single-instance resources make cycle detection exact; multi-instance resources are out of MVP scope.

### 6.8 File system

- In-memory tree with directories and text files.
- Path normalization and validation (`/`, no `..` escapes).
- Open-file handles per process; handles are closed on process death.
- Read/write are immediate for data, but the process enters `WAITING` for 2 ticks to model I/O latency.
- Seed data is created on boot/reset.
- No persistence, no binary files, max 64 KB per file.
- File-system data is not counted against simulated RAM (documented simplification).

### 6.9 Syscall layer

- Every app operation goes through `syscall(pid, name, args)`.
- Dispatch validates the process, state, and arguments.
- Emits `syscall:entered` and `syscall:exited` with mode transitions.
- Expected failures return `{ ok: false, error }`; they never throw into React.
- Blocking operations move the process to `WAITING` and return a `blocked` result; completion events wake it.
- The host shell is outside the simulated process table; launching an app uses `KernelClient.spawnApp`, not an app syscall.

### 6.10 Event bus and snapshot

**Event bus:**

- Monotonic `seq`, current `tick`, event type, payload.
- Ring buffer of 1000 events.
- Synchronous notification to subscribers.
- `getEvents(limit)` returns the most recent events in emission order.
- Event names and payloads are defined in `INTERFACES.md`; no module invents its own event shape.

**Snapshot:**

- A complete, read-only view of kernel state for the UI.
- Built once per tick (and after host actions that change state).
- Cached and replaced only when state changes, so React’s `useSyncExternalStore` sees stable references.
- Includes processes, scheduler, memory, resources, deadlock, filesystem summary, stats, mode, active syscall, and the last 120 CPU timeline entries.

**Invariant:** if the UI can display a value, it must exist in the snapshot or be derivable from events. No hidden kernel reads.

### 6.11 Statistics

Tracked per kernel:

- processes created/completed,
- context switches,
- CPU busy/idle ticks,
- page faults, swaps in/out,
- OOM kills,
- deadlocks detected/recovered,
- average wait and turnaround.

Stats update during the tick and appear in the snapshot. Averages use completed processes only; live values are labelled as such.

---

## 7. UI architecture

### 7.1 Runtime provider

`KernelProvider` creates one runtime controller:

```text
RuntimeController
├── kernel (facade)
├── clockDriver
├── observerApi  (snapshot + events + controls)
└── client       (host actions + syscalls)
```

- The kernel is created once; StrictMode must not duplicate it.
- `useSyncExternalStore` subscribes to snapshot updates.
- A separate event hook subscribes to the event stream for the log; it tracks `lastSeq` to avoid duplicates.
- Contexts are split into **state** and **actions** so action-only components do not re-render on every tick.

### 7.2 Desktop and window manager

- `WindowManager` owns window records: id, app kind, PID, title, geometry, z-index, minimized/maximized.
- Window geometry is UI state; it is not stored in the PCB.
- Drag uses pointer events with CSS transforms; no layout thrash per move.
- Focus raises z-index; close confirms, calls `client.kill(pid)`, and removes the window after confirmation.
- If the kernel terminates a process, the window shows a terminated overlay with a close button.

### 7.3 Apps

- Each app receives its `pid` and the `client` via context.
- Terminal, Notepad, File Explorer, and Task Manager use syscalls.
- Calculator is mostly local UI but still has a live PCB and workload.
- Apps never import kernel modules.
- App-local state (terminal scrollback, notepad draft) is UI state; saved file content lives in the FS.

### 7.4 X-Ray

- Pure presentation components receive snapshot slices and events as props.
- `XRayPanel` composes: mode badge, CPU timeline, memory bar, process states, deadlock graph, kernel log, controls.
- Heavy lists are memoised; the log is capped at 200 rows.
- The deadlock graph uses SVG with a fixed circular layout to avoid layout jitter.
- The panel never mutates kernel state; controls call the observer API.

### 7.5 Mock kernel

`src/mocks/mock-kernel.ts` implements the same observer/client contracts with scripted snapshots and events. It exists so the UI can be built before the real kernel is ready.

- Enabled with `VITE_USE_MOCK_KERNEL=true` during UI development.
- Must pass the same contract tests as the real kernel.
- Removed from the production path once integration is complete (the flag stays for tests).

---

## 8. Key data flows

### 8.1 Opening an app

```text
Launcher click
  → client.spawnApp("notepad")
  → kernel validates process limit + memory
  → creates PCB, allocates frames, NEW → READY
  → returns pid
  → UI creates window with pid
  → snapshot + process:created event
  → taskbar, memory bar, process board update
```

### 8.2 Switching the scheduler

```text
Dropdown change
  → observer.setScheduler("PRIORITY")
  → kernel validates, emits scheduler:changed + kernel:log
  → priority scheduler re-evaluates current process
  → possible preemption event
  → next tick dispatch changes
  → CPU timeline shows the new pattern
```

### 8.3 Page fault and swap

```text
Running process reaches its memory-access interval
  → memory.access(pid, page)
  → page is SWAPPED
  → choose victim (FIFO/LRU)
  → swap out victim, swap in faulting page
  → events: page-fault, page-swapped-out, page-swapped-in
  → snapshot memory frames change
  → memory bar + kernel log update
```

### 8.4 Forced deadlock

```text
Chaos button
  → kernel spawns Deadlock A/B with resource scripts
  → A holds R1, B holds R2
  → A waits for R2, B waits for R1
  → wait-for graph has a cycle
  → deadlock:detected, freeze 3 ticks
  → UI shows red cycle + DEADLOCK badge
  → victim killed, resources released
  → deadlock:recovered, resume
```

### 8.5 Terminal `ps` / `kill`

```text
Terminal command
  → syscall(pid, "listProcesses") or syscall(pid, "kill", { pid })
  → kernel validates and mutates
  → result returned to terminal
  → events update task manager, memory bar, process board
  → a killed app window shows a terminated overlay
```

### 8.6 Pause / step

```text
Pause → clockDriver.pause(); snapshot.paused = true
Step  → clockDriver.step(); kernel.tick() once; snapshot updates
Resume→ clockDriver.resume(); timeout chain continues
Speed → clockDriver.setSpeed(x); next delay = 500 / x
```

---

## 9. State ownership

| State | Owner | Notes |
|---|---|---|
| Tick, processes, PCB fields | Kernel | UI reads snapshot only. |
| Ready queue, current PID | Kernel | Scheduler selects; kernel dispatches. |
| Memory frames, page tables, swap | Kernel | UI reads snapshot. |
| Resources, wait queues, deadlock | Kernel | UI draws graph from snapshot. |
| File-system tree and handles | Kernel | Apps use syscalls. |
| Event log, statistics | Kernel | UI filters/formats. |
| Paused, speed | Runtime | Not kernel logic. |
| Window geometry, focus, z-index | UI | Not in PCB. |
| Terminal scrollback, notepad draft | UI | Saved content goes to FS. |
| X-Ray visibility, log filter, scroll | UI | Local preferences. |

---

## 10. Determinism and time

- No `Date.now()`, `performance.now()`, or `Math.random()` inside `src/kernel/**`.
- Time is the integer `tick`.
- If randomness is required, use a seeded PRNG stored in the kernel config; never the global `Math.random`.
- Workload profiles are fixed; page selection is deterministic: `(pid + accessCounter) % pageCount`.
- Iteration over maps must be sorted by PID or insertion order, never object-key order.
- Host pause/speed changes only when ticks happen; state transitions are identical.
- Tests call `kernel.tick()` directly and assert exact event sequences.

---

## 11. Error handling

| Layer | Strategy |
|---|---|
| Kernel expected errors | Typed `SyscallResult` with error codes; no exceptions for user errors. |
| Kernel invariants | Development-time assertions; throw in dev/test, log in production. |
| Syscall dispatch | Validate PID, state, arguments; return `INVALID_ARGUMENT`, `NOT_FOUND`, `PROCESS_LIMIT`, `OUT_OF_MEMORY`, `RESOURCE_BUSY`, `IO_ERROR`, `NOT_IMPLEMENTED`. |
| UI | Error boundary around the app; toast/inline errors; never crash the desktop. |
| Apps | Show command/file errors in the app; keep the process alive. |
| OOM/deadlock | Normal kernel flows, not crashes; always log the reason. |

---

## 12. Performance

- Max 64 live processes; max 1000 events; CPU timeline 120; log DOM 200 rows.
- Snapshot construction is O(processes + frames + resources); at 2–16 ticks/s this is small.
- Use memoised selectors and `React.memo` for X-Ray rows/cards.
- Avoid per-tick deep clones of the file-system tree; expose a summary and load file content on demand.
- Window dragging uses transforms and `requestAnimationFrame`, not React state per pointer move where possible.
- Fork bomb is capped; no unbounded arrays.
- If profiling shows snapshot cost, split contexts by slice (processes, memory, log) without changing contracts.

---

## 13. Security and safety

- No backend, no secrets, no API keys in the repo.
- No `eval`, `new Function`, or remote script loading.
- File content is rendered as text; never `dangerouslySetInnerHTML` for user files.
- Path normalization prevents `..` escapes in the simulated FS.
- Dependencies are pinned by lockfile and reviewed before adding.
- This is a teaching simulation, not a security boundary; document that apps are not truly isolated.

---

## 14. Testing strategy

| Level | What | Tool |
|---|---|---|
| Unit | Scheduler selection, preemption, quantum, SJF order | Vitest |
| Unit | Allocation, fragmentation, FIFO/LRU victim, page faults, OOM | Vitest |
| Unit | Wait-for graph, cycle detection, victim choice, recovery | Vitest |
| Unit | Syscall validation, errors, FS paths/handles | Vitest |
| Integration | 100-tick scenarios, invariants, event sequence | Vitest |
| Contract | Mock and real kernel expose identical event/snapshot shapes | Vitest |
| UI | Window manager, terminal, task manager, X-Ray panels | React Testing Library |
| E2E (P2) | Full demo script | Playwright |

**Core invariants for tests:**

- At most one `RUNNING` process.
- A frame has at most one owner page.
- Every resident page points to a frame owned by the same process.
- No duplicate PIDs in the ready queue.
- `DONE` processes hold no frames, swap slots, or resources.
- Tick and event sequence numbers are monotonic.
- A deadlock cycle contains only waiting processes and held resources.

---

## 15. Build and deployment

- **Build:** Vite + React + TypeScript.
- **Package manager:** npm with committed `package-lock.json`.
- **Node:** 20 LTS in CI.
- **Scripts:** `dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `test:coverage`.
- **GitHub Pages:** `base: '/GlassBox-Web-OS/'`; build output `dist/`; deploy workflow on `main`.
- **CI:** pull requests run install, typecheck, lint, test, build. `main` requires a green PR.
- **Runtime config:** `VITE_USE_MOCK_KERNEL` only for development/tests.
- **No backend:** the deployed site is static; no environment secrets.

---

## 16. Future extensions

- Persist the FS to `localStorage` with a schema version and reset control.
- Add a second simulated CPU or an I/O device queue.
- Add Banker’s algorithm and multi-instance resources for comparison.
- Move the kernel into a Web Worker for true UI isolation (only if profiling justifies it).
- Export event traces as JSON for reports.
- Add a light theme and reduced-motion variants.
- Add a guided tutorial overlay that walks through the demo.

---

## 17. Architecture decision summary

| Decision | Rationale |
|---|---|
| Pure TS kernel, React UI | Testability, determinism, clear ownership. |
| Tick-driven simulation | Pause/step/speed and reproducible tests. |
| Event bus + snapshot | X-Ray sees decisions; UI has a stable render model. |
| Single CPU, one RUNNING process | Matches the teaching model and keeps the timeline readable. |
| Single-instance resources | Exact cycle detection for the MVP. |
| Paging with 16 frames | Visible memory pressure without overwhelming the panel. |
| Fixed workload profiles | Deterministic demos; no real app execution. |
| Static site | Zero-install demo and simple deployment. |

**Change control:** architectural changes require a PR to this document and an entry in `DECISIONS.md`.
