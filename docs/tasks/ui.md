# UI Owner — Task Board

| Field | Value |
|---|---|
| Document ID | GBW-TASK-U-001 |
| Version | 1.0 |
| Status | Active |
| Date | 2026-12-05 |
| Owner | Roshaan Ahsan (UI Owner) |
| Writer | UI Owner only |
| Reader | Both owners (read-only for Kernel Owner) |
| Related | `FEATURES.md`, `ARCHITECTURE.md`, `INTERFACES.md`, `WORKFLOW.md`, `AGENTS.md` |
| Branch prefix | `ui/` |

---

## 1. How to use this file

1. Read `AGENTS.md` and the frozen contracts before opening this file.
2. Pick the first `TODO` task whose dependencies are `DONE`.
3. Change its status to `IN_PROGRESS` and record the branch name.
4. Build only against `ObserverAPI` / `KernelClient` and the mock kernel.
5. Move to `REVIEW` when the PR is open.
6. Move to `DONE` only after the PR is merged.
7. If blocked, set `BLOCKED` and record the outbox request ID.
8. Never edit `docs/tasks/kernel.md`.

### Status values

| Status | Meaning |
|---|---|
| `TODO` | Ready when dependencies are done. |
| `IN_PROGRESS` | Claimed; branch exists. |
| `REVIEW` | PR open. |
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
| M0 Foundation | U-001, U-002, U-003 | Shell renders; runtime drives a mock kernel; contracts compile. |
| M1 Desktop | U-004, U-005, U-006 | Boot, windows, taskbar, launcher work with the mock. |
| M2 Apps | U-007, U-008, U-009, U-010, U-011 | Five apps render and call the mock client. |
| M3 X-Ray | U-012, U-013, U-014, U-015, U-016 | All panels render live snapshot data. |
| M4 Interaction | U-017, U-018, U-019 | Deadlock graph, controls, chaos, lifecycle wired. |
| M5 Integration | U-020, U-021, U-022 | Responsive, accessible, tested, real kernel integrated. |
| M6 Release | U-023 | Hosted demo passes the script; polish complete. |

---

## 3. Master task table

| ID | Task | Priority | Depends on | Size | Status | Branch |
|---|---|---|---|---|---|---|
| U-001 | App shell, layout, design tokens | P0 | K-001 | M | DONE | ui/U-001-shell |
| U-002 | Runtime provider, clock driver, hooks | P0 | U-001 | L | DONE | ui/U-002-runtime |
| U-003 | Mock kernel and fixtures | P0 | U-002 | M | DONE | ui/U-003-mock |
| U-004 | Boot screen and desktop shell | P0 | U-002 | M | DONE | ui/U-004-desktop |
| U-005 | Window manager | P0 | U-004 | L | DONE | ui/U-005-window-manager |
| U-006 | Taskbar, launcher, reset | P0 | U-005 | M | DONE | ui/U-006-taskbar-launcher |
| U-007 | Terminal app | P0 | U-005, U-003 | L | DONE | ui/U-007-terminal |
| U-008 | Notepad app | P0 | U-005, U-003 | M | DONE | ui/U-008-notepad |
| U-009 | Calculator app | P0 | U-005 | M | DONE | ui/U-009-calculator |
| U-010 | File Explorer app | P0 | U-008, U-003 | L | DONE | ui/U-010-file-explorer |
| U-011 | Task Manager app | P0 | U-005, U-003 | M | DONE | ui/U-011-task-manager |
| U-012 | X-Ray shell, mode badge, stats header | P0 | U-002 | M | DONE | ui/U-012-xray-shell |
| U-013 | CPU timeline | P0 | U-012 | M | DONE | ui/U-013-cpu-timeline |
| U-014 | Memory bar and swap panel | P0 | U-012 | M | DONE | ui/U-014-memory-swap |
| U-015 | Process state board | P0 | U-012 | M | DONE | ui/U-015-process-states |
| U-016 | Kernel log | P0 | U-012 | M | DONE | ui/U-016-kernel-log |
| U-017 | Deadlock graph | P0 | U-012 | L | DONE | ui/U-017-deadlock-graph |
| U-018 | Time controls, policy selectors, chaos buttons | P0 | U-012, U-003 | L | DONE | ui/U-018-controls |
| U-019 | App-to-process lifecycle and terminated overlay | P0 | U-005, U-007–U-011 | M | DONE | ui/U-019-app-lifecycle |
| U-020 | Responsive layout and accessibility | P1 | U-006, U-012 | M | DONE | ui/U-020-responsive-a11y |
| U-021 | UI tests and visual polish | P1 | U-019 | L | DONE | ui/U-021-tests-polish |
| U-022 | Real kernel integration | P0 | K-021, U-019 | L | REVIEW | chore/complete-v1 |
| U-023 | Deployment, demo polish, release | P0 | U-022, K-021 | M | REVIEW | chore/complete-v1 |

**Total:** 23 tasks. P0 count: 21. U-020, U-021, U-023 are required for release quality even where marked P1.

---

## 4. Task details

### U-001 — App shell, layout, design tokens

- **Priority:** P0
- **Depends on:** K-001
- **Size:** M
- **Feature IDs:** F-002, F-006

**Goal:** A stable application shell with the desktop/X-Ray split and a token-based dark theme.

**Scope:**

- `src/App.tsx` layout: desktop region left, X-Ray region right.
- `src/styles/tokens.css`: colours, spacing, typography, radii, shadows, z-index scale, PID palette hooks.
- `src/styles/global.css`: reset, focus-visible, reduced-motion support.
- `src/ui/components/`: Button, IconButton, Select, Badge, Tooltip, Panel.
- Placeholder desktop and X-Ray panels.
- Error boundary around the app.
- No state management library; React context only.

**Acceptance criteria:**

- [x] Layout fills the viewport with no page scroll on desktop.
- [x] Tokens are the only source of colours and spacing.
- [x] Components render with keyboard focus visible.
- [x] Error boundary shows a recoverable message, not a blank screen.
- [x] `npm run build` passes.

**Files:** `src/App.tsx`, `src/main.tsx`, `src/ui/components/**`, `src/styles/**`.

---

### U-002 — Runtime provider, clock driver, hooks

- **Priority:** P0
- **Depends on:** U-001
- **Size:** L
- **Feature IDs:** F-030, F-077, F-096

**Goal:** One runtime that owns the kernel, the clock, pause/step/speed, and the React subscription model.

**Scope:**

- `src/runtime/clock-driver.ts`: `setTimeout` chain, pause, resume, step, speed clamp, `tickInProgress` guard.
- `src/runtime/runtime-controller.ts`: wires kernel + driver + observer + client.
- `src/runtime/kernel-provider.tsx`: creates the runtime once (StrictMode safe), state and action contexts.
- `src/runtime/use-kernel.ts`: `useSnapshot`, `useKernelActions`, `useEvents`, `useProcess(pid)`.
- `useSyncExternalStore` for snapshots; event hook tracks `lastSeq`.
- Mock/real selection via `VITE_USE_MOCK_KERNEL`.

**Acceptance criteria:**

- [x] StrictMode does not create two kernels or two timers.
- [x] Pause stops ticks; step advances exactly one and only while paused.
- [x] Speed changes delay only.
- [x] Unmount cleans up timers and subscriptions.
- [x] Action-only components do not re-render on every tick (split contexts).

**Files:** `src/runtime/**`, `tests/ui/runtime.test.tsx`.

---

### U-003 — Mock kernel and fixtures

- **Priority:** P0
- **Depends on:** U-002
- **Size:** M
- **Feature IDs:** F-096, F-097

**Goal:** A contract-compliant fake kernel so the UI can be built before the real kernel exists.

**Scope:**

- `src/mocks/mock-kernel.ts`: implements `ObserverAPI` and `KernelClient`.
- Deterministic scripted states: boot, 5 apps, memory pressure, deadlock, recovery.
- `src/mocks/scenarios.ts`: canned snapshots and event sequences.
- Emits the same event names/payloads as `INTERFACES.md`.
- Control actions mutate the mock deterministically.

**Acceptance criteria:**

- [x] Mock satisfies the shared interfaces at compile time.
- [x] Mock and fixtures import only `src/shared/**`.
- [x] Scenario data includes every panel's needs: timeline, frames, states, graph, log, stats.
- [x] The same contract test suite can run against the mock.
- [x] Mock is excluded from production when the flag is off.

**Files:** `src/mocks/**`, `tests/contract/mock.test.ts`.

---

### U-004 — Boot screen and desktop shell

- **Priority:** P0
- **Depends on:** U-002
- **Size:** M
- **Feature IDs:** F-001, F-002

**Goal:** A short boot sequence and a desktop that feels like a small OS.

**Scope:**

- `BootScreen.tsx`: 1–2 s animation, skip on click/key, boot log lines, reduced-motion variant.
- `Desktop.tsx`: wallpaper/grid, desktop icons optional, X-Ray region.
- Boot state transitions: booting → desktop.
- Reset returns to boot.
- No fake kernel data in the boot log; use real `kernel:booted` data where possible.

**Acceptance criteria:**

- [x] Boot completes or can be skipped.
- [x] Desktop appears with taskbar and X-Ray.
- [x] Reduced-motion users see a static boot, not a long animation.
- [x] Reload starts clean.
- [x] No layout shift when the X-Ray appears.

**Files:** `src/ui/desktop/BootScreen.tsx`, `src/ui/desktop/Desktop.tsx`.

---

### U-005 — Window manager

- **Priority:** P0
- **Depends on:** U-004
- **Size:** L
- **Feature IDs:** F-003, F-025

**Goal:** Movable, focusable, stackable windows with minimise, maximise, and close.

**Scope:**

- `window-state.ts`: reducer for open/focus/move/resize/minimise/maximise/close.
- `WindowManager.tsx`: renders windows, owns z-index and focus.
- `Window.tsx`: title bar, controls, drag via pointer events + transforms, resize handles optional.
- Close confirmation; close calls `client.closeApp(pid)`.
- Terminated overlay when the kernel reports `DONE`.
- Keyboard: Escape closes menus, focus trap optional.

**Acceptance criteria:**

- [x] Drag is smooth and does not re-render the whole desktop per pointer move.
- [x] Focused window is raised and visibly outlined.
- [x] Minimise hides but keeps the process; restore works from the taskbar.
- [x] Maximise fills the desktop region and restores previous geometry.
- [x] Close confirms and terminates the process.
- [x] Windows stay within reachable bounds.

**Files:** `src/ui/windows/**`, `tests/ui/window-manager.test.tsx`.

**Implementation notes:** The window reducer and layer are runtime-agnostic. `WindowManagerProvider` accepts an optional `onCloseProcess(window)` hook; returning `false` keeps the window open. U-019 wires that hook to `client.closeApp(pid)` and the kernel event stream. `WindowTaskList` is the minimal taskbar switcher needed for minimise/restore; U-006 extends the taskbar with the launcher, live tick, and full reset. Drag and resize previews stay local to `Window` and commit one geometry update on pointer up.

---

### U-006 — Taskbar, launcher, reset

- **Priority:** P0
- **Depends on:** U-005
- **Size:** M
- **Feature IDs:** F-004, F-005, F-007

**Goal:** The shell controls that make the desktop usable.

**Scope:**

- Taskbar: launcher button, one button per open window, tick display, X-Ray toggle, reset.
- App launcher: five apps, spawn via `client.spawnApp`, focus existing window if already open.
- Reset with confirmation; returns to boot.
- Running/terminated/minimised visual states.
- Keyboard navigation for the launcher.

**Acceptance criteria:**

- [x] Clicking a taskbar button focuses or restores its window.
- [x] Launching an open app focuses it instead of duplicating.
- [x] Reset clears windows and returns to boot.
- [x] Tick display updates from the snapshot.
- [x] Launcher is keyboard operable and labelled.

**Files:** `src/ui/desktop/Taskbar.tsx`, `src/ui/desktop/AppLauncher.tsx`.

---

### U-007 — Terminal app

- **Priority:** P0
- **Depends on:** U-005, U-003
- **Size:** L
- **Feature IDs:** F-020, F-066

**Goal:** A working terminal over the syscall layer.

**Scope:**

- Prompt, input line, scrollback, command history.
- Commands: `help`, `ps`, `kill <pid>`, `ls [path]`, `cat <path>`, `clear`; optional `spawn <app>`.
- Uses `client.syscall(pid, ...)`; no direct FS access.
- Formatted tables for `ps`; readable errors.
- Auto-scroll unless the user scrolled up.
- Cap scrollback (e.g. 500 lines).

**Acceptance criteria:**

- [x] `ps` shows PID, name, state, priority, memory.
- [x] `kill <pid>` validates and terminates; X-Ray updates.
- [x] `ls` and `cat` reflect the shared file system.
- [x] Unknown commands and bad PIDs produce helpful errors.
- [x] Terminal remains responsive while the kernel runs.
- [x] No `dangerouslySetInnerHTML`.

**Files:** `src/apps/terminal/**`, `tests/ui/terminal.test.tsx`.

---

### U-008 — Notepad app

- **Priority:** P0
- **Depends on:** U-005, U-003
- **Size:** M
- **Feature IDs:** F-021

**Goal:** Open, edit, and save a text file through syscalls.

**Scope:**

- Open dialog listing text files from `readdir`.
- Editor textarea with path, dirty indicator, save button, status line.
- Save via `write`; handle 64 KB limit and errors.
- Open a file passed by File Explorer (path prop).
- Loading and saving states reflect the blocked process state.

**Acceptance criteria:**

- [x] Default file is `/home/readme.txt`.
- [x] Editing marks dirty; save clears it and updates `modifiedAtTick`.
- [x] Changes are visible in File Explorer and Terminal `cat`.
- [x] Oversized content is rejected with a readable error.
- [x] Process death shows a terminated state without losing the UI shell.

**Files:** `src/apps/notepad/**`.

---

### U-009 — Calculator app

- **Priority:** P0
- **Depends on:** U-005
- **Size:** M
- **Feature IDs:** F-022

**Goal:** A working calculator that is also a live process.

**Scope:**

- Digits, decimal, `+ − × ÷`, `=`, clear, backspace.
- Keyboard input.
- Division by zero and invalid input errors.
- Display formatting without floating-point noise.

**Acceptance criteria:**

- [x] All four operations work with decimals and negatives.
- [x] Keyboard entry matches button entry.
- [x] Division by zero shows an error, not `Infinity`.
- [x] Clear resets all state.
- [x] The calculator's PCB appears and its CPU/memory update.

**Files:** `src/apps/calculator/**`.

---

### U-010 — File Explorer app

- **Priority:** P0
- **Depends on:** U-008, U-003
- **Size:** L
- **Feature IDs:** F-023

**Goal:** Browse and manage the simulated file tree.

**Scope:**

- Folder tree/sidebar and file list.
- Breadcrumb path; navigate into folders and up.
- Open text file → launch/focus Notepad with the path.
- New folder, new file, delete with confirmation.
- Refresh on `fs:*` events.
- Empty states and error states.

**Acceptance criteria:**

- [x] Seed tree renders correctly.
- [x] Navigation works with mouse and keyboard.
- [x] Creating/deleting updates Notepad and Terminal views.
- [x] Deleting a non-empty folder is blocked with a clear message.
- [x] Opening a file starts Notepad with the correct path.
- [x] No direct kernel imports.

**Files:** `src/apps/files/**`.

---

### U-011 — Task Manager app

- **Priority:** P0
- **Depends on:** U-005, U-003
- **Size:** M
- **Feature IDs:** F-024

**Goal:** A live process table with kill.

**Scope:**

- Columns: PID, name, state, priority, memory, CPU ticks, held resources.
- Sort by PID by default; click headers to sort.
- Live updates from snapshot.
- Kill with confirmation; disabled for protected/no-op cases.
- Highlight the running process.
- Empty state when no processes.

**Acceptance criteria:**

- [x] All columns populate from the snapshot.
- [x] Kill removes the process from active lists and updates X-Ray.
- [x] Sorting is stable and does not break live updates.
- [x] Waiting rows show the wait reason.
- [x] Table remains responsive with 64 processes.

**Files:** `src/apps/task-manager/**`.

---

### U-012 — X-Ray shell, mode badge, stats header

- **Priority:** P0
- **Depends on:** U-002
- **Size:** M
- **Feature IDs:** F-070, F-076, F-081

**Goal:** The frame that holds every observation panel.

**Scope:**

- `XRayPanel.tsx`: header, scrollable body, controls footer.
- `ModeBadge.tsx`: USER/KERNEL, active PID and syscall.
- Stats header: tick, CPU utilisation, running PID, page faults, swaps, deadlock status.
- Section containers with titles and empty states.
- Panel toggle and responsive drawer hook (layout in U-020).

**Acceptance criteria:**

- [x] Panel renders with a stable layout at desktop widths.
- [x] Mode badge changes only on real mode events/snapshot.
- [x] Stats derive from the snapshot, no hardcoded values.
- [x] Sections scroll without moving the header/footer.
- [x] No kernel imports.

**Files:** `src/ui/xray/XRayPanel.tsx`, `ModeBadge.tsx`, `StatsHeader.tsx`, `XRaySection.tsx`, `stats.ts`.

**Implementation notes:** `DesktopShellLayout` passes the runtime snapshot into `XRayPanel`, which owns only the observer chrome and never reads kernel internals. `ModeBadge` reads `mode` and `activeSyscall` directly from the snapshot, so blocking syscalls show the real PID and syscall name without a guessed permanent KERNEL state. `StatsHeader` derives CPU utilisation from cumulative busy/idle ticks and shows an em dash before the first tick; every other value comes from `kernel.stats`, `kernel.scheduler.currentPid`, or `kernel.deadlock`. The section column reuses the shared `Panel` and renders explicit empty states until U-013–U-017 replace them; the header, stats, and footer stay outside the scrolling body. Tests use static markup plus the mock scenario fixtures, matching the existing Node-only test strategy.

---

### U-013 — CPU timeline

- **Priority:** P0
- **Depends on:** U-012
- **Size:** M
- **Feature IDs:** F-071, F-080

**Goal:** A readable history of who used the CPU.

**Scope:**

- Render the last 120 slices as blocks; `null` = Idle.
- PID palette with a legend of active processes.
- Current tick marker; hover tooltip with tick/PID/name.
- Efficient rendering: memoised rows, CSS grid or canvas if needed.
- Handle fast speeds without layout thrash.

**Acceptance criteria:**

- [x] One block per tick, chronological, capped at 120.
- [x] Colours are stable per PID and distinct for common cases.
- [x] Idle is visually distinct and labelled.
- [x] Legend updates as processes appear/disappear.
- [x] No re-render of the whole panel on unrelated state changes.

**Files:** `src/ui/xray/CpuTimeline.tsx`, `CpuTimeline.module.css`, `src/ui/pid-color.ts`.

**Implementation notes:** `CpuTimeline` slices the snapshot to the newest `CPU_TIMELINE_LIMIT` entries and renders a fixed 30-column grid so the last 120 ticks stay visible without layout thrash. Each block is a labelled `role="img"` with tick, process name, PID, and state in its tooltip and accessible name; the block matching the snapshot tick gets an `aria-current` outline. Idle blocks use both the idle colour and a diagonal hatch, and the legend lists Idle plus the sorted PIDs still present in the visible window with their current process names. `pidColorIndex` centralises the stable `pid % 12` palette so later memory and process sections can reuse it. The component is memoised and derives its map/legend with `useMemo`; only the timelines slices, process list, and tick reach it.

---

### U-014 — Memory bar and swap panel

- **Priority:** P0
- **Depends on:** U-012
- **Size:** M
- **Feature IDs:** F-072, F-046

**Goal:** Make paging and swapping visible.

**Scope:**

- 16 frame cells coloured by owner PID, free cells neutral.
- Swap bar with used/free slots.
- Tooltip: PID, page, frame, load/access tick.
- Counters: page faults, swaps in/out, fragmentation.
- Policy label (FIFO/LRU).
- Legend and accessible text summary.

**Acceptance criteria:**

- [x] Frame count always 16 and layout stable.
- [x] Colours match the CPU timeline palette for the same PID.
- [x] Swap usage matches `swapUsedMB`.
- [x] Tooltips are keyboard accessible.
- [x] Updates on allocation, fault, swap, and OOM without flicker.

**Files:** `src/ui/xray/MemoryBar.tsx`, `MemoryBar.module.css`.

**Implementation notes:** `MemoryBar` normalises `memory.frames` into exactly `FRAME_COUNT` cells keyed by frame index, so a partial snapshot still renders 16 stable slots. Owned frames reuse `pidColor` from the CPU timeline; free frames use a neutral hatch. Each cell is focusable (`tabIndex=0`) with a full accessible label, and focus or hover mirrors the PID, page, frame, load tick, and access tick into a fixed detail line so the tooltip is never clipped by the scrolling panel. The swap meter derives its width from `swapUsedMB / swapTotalMB` and its slot text from `swapFreeSlots`; the fault/swap/fragmentation counters and FIFO/LRU badge come straight from `MemorySnapshot`. The component is memoised, keyed by frame index, and uses no transitions, so allocation and swap updates do not flicker.

---

### U-015 — Process state board

- **Priority:** P0
- **Depends on:** U-012
- **Size:** M
- **Feature IDs:** F-073

**Goal:** Show the five process states at a glance.

**Scope:**

- Five columns: New, Ready, Running, Waiting, Done.
- Chips with PID, name, priority; running highlighted.
- Waiting chips show reason (I/O, resource, child, deadlock).
- Counts per column; empty states.
- Click a chip to focus its window or show details.

**Acceptance criteria:**

- [x] Every process appears in exactly one column.
- [x] Running is visually distinct without relying on colour alone.
- [x] Wait reason is human-readable.
- [x] Counts match the column contents.
- [x] 64 processes remain readable (scroll within column).

**Files:** `src/ui/xray/ProcessStates.tsx`, `ProcessStates.module.css`, `tests/ui/process-states.test.tsx`.

**Implementation notes:** `ProcessStates` groups `snapshot.processes` into the five fixed states, sorts each lane by PID, and renders every process once; the column counts come from the same grouped arrays. Each chip shows `#PID`, priority, and the process name, with a short wait label (`sleep`, `I/O read`, `needs R1`, `child 8`, `locked`) and the full reason in its accessible name and title. The running chip adds a left accent bar, a `▶` glyph, `aria-current`, and an accented column, so it does not rely on colour alone. Chips are buttons: focus or hover updates a fixed detail line, click pins the details and calls the optional `onSelectProcess` hook, which `App` uses to restore or focus the matching window. Each lane scrolls independently at `max-height: 20rem`, keeping all five states visible with up to 64 processes. Empty states, a summary line, and short reason wrapping keep the board readable at the 23rem X-Ray width.

---

### U-016 — Kernel log

- **Priority:** P0
- **Depends on:** U-012
- **Size:** M
- **Feature IDs:** F-075, F-039

**Goal:** A readable, bounded decision trace.

**Scope:**

- Merge `kernel:log` with formatted key events (fault, swap, OOM, deadlock, syscall errors).
- `t=<tick>` prefix, level badge, source, message.
- Cap at 200 rows; virtualise or slice.
- Auto-scroll with pause-on-user-scroll and a "jump to latest" button.
- Filters by level and category.
- Deduplicate by `seq`.

**Acceptance criteria:**

- [x] No duplicate entries after re-subscribe or StrictMode.
- [x] DOM never exceeds the cap.
- [x] Auto-scroll pauses when the user scrolls up.
- [x] Filters do not lose the underlying event order.
- [x] Long messages wrap, not overflow.

**Files:** `src/ui/xray/KernelLog.tsx`, `KernelLog.module.css`, `kernel-log.ts`, `tests/ui/kernel-log.test.tsx`.

---

### U-017 — Deadlock graph

- **Priority:** P0
- **Depends on:** U-012
- **Size:** L
- **Feature IDs:** F-074, F-055

**Goal:** A clear resource allocation graph with deadlock emphasis.

**Scope:**

- SVG with fixed circular layout: processes and resources as distinct node shapes.
- Assignment edges (resource → process) and request edges (process → resource).
- Detected cycle edges red and thicker; `DEADLOCK` badge; freeze countdown.
- Hover/focus details; legend.
- Stable layout — no jitter between ticks.
- Accessible text summary of the graph.

**Acceptance criteria:**

- [x] Nodes and edges match the snapshot holders/waiters.
- [x] A detected cycle is unmistakable and also announced in text.
- [x] Graph returns to neutral after recovery.
- [x] No node overlap at the maximum expected process count.
- [x] Works at panel width down to 320 px.

**Files:** `src/ui/xray/DeadlockGraph.tsx`.

---

### U-018 — Time controls, policy selectors, chaos buttons

- **Priority:** P0
- **Depends on:** U-012, U-003
- **Size:** L
- **Feature IDs:** F-077, F-078, F-079

**Goal:** The demo control surface.

**Scope:**

- Pause/Resume, Step (disabled unless paused), speed slider 0.25×–8× with label.
- Scheduler select (RR/Priority/SJF); page replacement select (FIFO/LRU).
- Chaos buttons: Memory Leak, Fork Bomb, Force Deadlock; disabled while incompatible.
- Confirmation or toast for injected chaos; error display from `ActionResult`.
- Controls reflect snapshot state, not local guesses.

**Acceptance criteria:**

- [x] Step advances exactly one tick.
- [x] Speed label matches the actual delay.
- [x] Switching scheduler/policy updates immediately and logs.
- [x] Chaos buttons show success/failure and never crash.
- [x] Reset clears the freeze badge and scenario state.
- [x] All controls are keyboard accessible and labelled.

**Files:** `src/ui/xray/Controls.tsx`, `src/ui/xray/control-model.ts`, `src/ui/xray/Controls.module.css`.

**Implementation notes:** `control-model.ts` owns the pure formatting and guards: the speed readout reuses `delayForSpeed`, so `1x` shows 500 ms/tick and `3x` shows about 167 ms/tick, and chaos availability mirrors the mock kernel's live-scenario and R1/R2 guards. `ControlsView` is pure and reads every selected value, disabled state, and step state from the runtime snapshot; `Controls` holds only the last `ActionResult` as a dismissible status/alert. The section sits last in the X-Ray body per `ARCHITECTURE.md` 7.4 so the CPU timeline and memory panels stay above the fold, next to the kernel log and deadlock graph where chaos effects appear. The real-kernel facade still stubs `setScheduler`, `setPageReplacement`, and `injectChaos` until K-007, K-011/K-012, and K-020; the mock exercises the complete path now, and the UI shows the contract error rather than guessing success.

---

### U-019 — App-to-process lifecycle and terminated overlay

- **Priority:** P0
- **Depends on:** U-005, U-007–U-011
- **Size:** M
- **Feature IDs:** F-025

**Goal:** Windows and PCBs stay in sync in every direction.

**Scope:**

- Spawn: window created only after `spawnApp` returns a PID.
- Close: confirmation → `closeApp` → remove window on success.
- Kernel-initiated death (OOM, deadlock, terminal kill): terminated overlay with reason and close button.
- Reopen after death creates a new PID/window.
- Handle spawn failure (limit, memory) with a toast.
- Reconcile orphan windows on reset.

**Acceptance criteria:**

- [x] One window per live process.
- [x] Killing from Terminal updates the window, taskbar, and Task Manager.
- [x] Closing a window frees memory and resources.
- [x] A failed spawn shows an error and creates no window.
- [x] Reset closes all windows.
- [x] No duplicate windows after rapid clicks.

**Files:** `src/ui/windows/**`, `src/runtime/**`, `src/apps/**`.

**Implementation notes:** `launch-app.ts` owns the spawn pipeline: `spawnAndOpen` opens a window only after `spawnApp` returns a PID, and a pending-launch map rejects a second click until the first window record exists, so rapid clicks spawn one process. `window-state.ts` also focuses the existing record when `open` repeats a PID. `DesktopSession` bridges `WindowManagerProvider`'s `onCloseProcess` hook to `kernelActions.closeApp(pid)`: success closes the window and clears any error, while failure keeps it open and shows the syscall message through the taskbar alert. `useProcessLifecycle` maps `process:killed`, `process:exited`, and `kernel:reset` events onto window actions behind a sequence cursor seeded on mount; snapshot reconciliation terminates a window whose process is already `DONE` when its event has left the bounded log, so the overlay survives event eviction. Reset clears windows synchronously and again from the reset event. Covered by `tests/ui/app-lifecycle.test.ts` (reason mapping, sequence rollover, snapshot fallback, spawn arbitration) plus the duplicate-PID reducer test.

---

### U-020 — Responsive layout and accessibility

- **Priority:** P1
- **Depends on:** U-006, U-012
- **Size:** M
- **Feature IDs:** F-008, F-009

**Goal:** The demo works on a laptop and a phone, and is usable with a keyboard.

**Scope:**

- Below 1024 px: X-Ray becomes a full-height drawer with a backdrop.
- Below 640 px: windows use most of the viewport; taskbar condenses.
- No page-level horizontal scroll.
- Focus management for drawer and dialogs.
- ARIA labels for icon buttons; live regions for critical status.
- Contrast check; reduced motion.
- Touch targets at least 40 px.

**Acceptance criteria:**

- [x] 360 px, 768 px, 1024 px, and 1440 px layouts are usable.
- [x] Drawer opens/closes with keyboard and returns focus.
- [x] No horizontal page scroll at 360 px.
- [x] All interactive controls are reachable by Tab.
- [x] Status changes are announced where appropriate.
- [x] Reduced-motion preference disables non-essential animation.

**Files:** `src/ui/**`, `src/styles/**`, `src/App.tsx`.

**Implementation notes:** `use-media-query.ts` keeps the drawer decision in `App` in sync with the `1024px` CSS breakpoint and returns `false` during static rendering, so server markup never changes. Below 1024 px the drawer renders a scrim button, gets `role="dialog"`/`aria-modal="true"`, traps Tab, closes on Escape or a backdrop click, and returns focus through `use-dialog-focus.ts`; the same hook now gives the reset and close-confirm dialogs deterministic initial focus and focus return. The panel itself takes initial focus rather than its first control so the close button's tooltip does not cover the header on load. The footer's running/paused state is a `role="status"` live region; the existing mode badge, chaos results, and app errors keep their `status`/`alert` roles. Coarse-pointer rules raise every conventional control to the 40 px `--control-height-md`, including menu items, log filters, task-list buttons, the speed slider, "Jump to latest", and the memory-frame grid, which reflows from eight columns to `minmax(2.5rem, 1fr)`. The three deadlock resource nodes stay at their computed SVG size (28 px, above the 24 px WCAG 2.5.8 minimum) because they are `role="img"` inspection targets whose geometry encodes the graph; enlarging them would distort the cycle layout. Compact windows use a 12 px margin and 16 px cascade below 640 px. A token contrast audit gives 16.1:1 for text, 7.8:1 for muted text, 4.7:1 for subtle text, and 10.3:1 for the focus ring on raised surfaces, all above AA.

---

### U-021 — UI tests and visual polish

- **Priority:** P1
- **Depends on:** U-019
- **Size:** L
- **Feature IDs:** F-091, F-094

**Goal:** Confidence in the interactive surface and a demo that looks finished.

**Scope:**

- React Testing Library: window manager, taskbar, terminal, task manager, X-Ray panels, controls.
- Mock snapshots/events from U-003.
- Visual polish: spacing, typography, hover/active states, empty states, loading states.
- Toast system for errors.
- Consistent icon set (inline SVG, no icon font).
- Snapshot tests only where they add value.

**Acceptance criteria:**

- [x] Critical interactions have tests.
- [x] Tests do not depend on implementation details or timing.
- [x] No console errors in tests.
- [x] Empty/loading/error states exist for every panel.
- [x] The demo looks coherent at 100% and 125% zoom.

**Files:** `tests/ui/**`, `src/ui/**`, `src/styles/**`.

**Implementation notes:** `tests/ui/rtl-setup.ts` supplies the jsdom gaps: `matchMedia`, a 1200×800 workspace rect for every element, non-empty client rects, RTL cleanup, and a `console.error` guard that fails the test that logged. `tests/ui/rtl.tsx` renders the real `DesktopShell` against the mock runtime with clock timers that never fire, so every step is a user action. Five suites cover 28 interactions: window focus/minimise/maximise/close confirmation/failed close/one-window-per-app, launcher keyboard behaviour and reset confirmation, terminal `ps`/`kill`/history/clear, task-manager sort/filter/kill, and X-Ray pause/step/resume/speed/policies/chaos/log filters/process pinning/frame inspection. Tests assert roles, accessible names, and visible text rather than `data-*` hooks. The shared `Toast` component replaced the taskbar's one-off error block, `aria-busy` and a "Booting" footer status cover the pre-boot X-Ray state, and pressed states were added to buttons, launcher items, and window tasks. The shell was checked in headless Chrome at 1536×864 (100%) and 1366×768 at 125% zoom (1092×614 CSS pixels): the 23 rem panel, taskbar collapse, and window workspace stay coherent.

---

### U-022 — Real kernel integration

- **Priority:** P0
- **Depends on:** K-021, U-019
- **Size:** L
- **Feature IDs:** F-025, F-097

**Goal:** Replace the mock with the real kernel without changing UI components.

**Scope:**

- Switch `VITE_USE_MOCK_KERNEL=false` in development and production.
- Fix shape mismatches at the boundary, not by editing kernel internals.
- Verify every panel against real events.
- Run the contract suite against both.
- Remove demo-only assumptions from the UI.
- File requests for any missing kernel event; do not work around it.

**Acceptance criteria:**

- [ ] The full demo runs on the real kernel.
- [ ] No UI import of kernel internals.
- [ ] No hardcoded demo values remain.
- [ ] Contract tests pass for real and mock.
- [ ] Performance is smooth at 8× speed.
- [ ] Mock remains available for tests only.

**Files:** `src/runtime/**`, `src/ui/**`, `src/apps/**`.

---

### U-023 — Deployment, demo polish, release

- **Priority:** P0
- **Depends on:** U-022, K-022
- **Size:** M
- **Feature IDs:** F-093, F-098

**Goal:** A public link and a rehearsed three-minute demo.

**Scope:**

- Vite `base` for GitHub Pages; deploy workflow on `main`.
- Verify the hosted build in a clean browser profile.
- Write/refresh the demo checklist.
- Rehearse the script three times; fix visual or timing issues.
- Add a small "About / Controls" help overlay.
- Tag `v0.1.0-demo`.

**Acceptance criteria:**

- [ ] Public URL loads with no backend and no console errors.
- [ ] Boot → apps → scheduler → memory → deadlock → `ps`/`kill` → reset works.
- [ ] Works in Chrome, Edge, Firefox, and Safari (latest).
- [ ] Local production build is kept as a backup.
- [ ] Both owners can run the demo without notes.

**Files:** `.github/workflows/deploy.yml`, `vite.config.ts`, `README.md`, demo notes.

---

## 5. Cross-cutting UI rules

1. **No kernel imports.** Only `src/shared/**` and the runtime client.
2. **Snapshots are read-only.** Never mutate; derive with selectors.
3. **Window state is UI state.** Never store geometry in the PCB.
4. **One window per process.** Terminated processes get an overlay, not a silent removal.
5. **Bounded DOM.** Log 200 rows, timeline 120 blocks, terminal 500 lines.
6. **Stable colours.** Same PID = same colour in timeline, memory, graph, and chips.
7. **Accessible by default.** Labels, focus, keyboard, contrast, reduced motion.
8. **No hardcoded demo data.** Mock data lives in `src/mocks/**` and is flag-gated.
9. **No layout thrash.** Transform-based dragging, memoised panels.
10. **Errors are visible.** Toast or inline; never a silent failure.

---

## 6. Handoff checklist

Before ending a UI session:

- [ ] Task status updated.
- [ ] Branch pushed.
- [ ] PR opened with screenshots/GIF for visual changes.
- [ ] `npm run typecheck`, `lint`, `test`, `build` pass.
- [ ] Log entry appended to `docs/logs/ui.md`.
- [ ] Requests written to `docs/requests/from-ui.md`.
- [ ] Next task named explicitly.
- [ ] No uncommitted work left behind.

---

## 7. Notes for the Kernel Owner

- Do not edit this file; open a request in `docs/requests/from-kernel.md`.
- The UI consumes only `ObserverAPI` and `KernelClient`.
- Every visual panel needs a snapshot field or event; if it is missing, expect a request.
- The UI will not read kernel internals to work around a missing event.
- Keep event payloads display-ready: PIDs, names where cheap, reasons, and units.

---

**Board rule:** a screen is not done because it renders. It is done when it shows real kernel state, handles the empty/error/terminated cases, and survives the demo script.
