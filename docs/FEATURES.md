# GlassBox Web OS — Feature Specification

| Field | Value |
|---|---|
| Document ID | GBW-FEAT-001 |
| Version | 1.0 |
| Status | Approved for build |
| Date | 2026-12-05 |
| Owner | Both owners |
| Related | `PRD.md`, `ARCHITECTURE.md`, `INTERFACES.md`, `OS_CONCEPTS.md` |
| Purpose | Define every feature, its priority, owner, dependencies, and testable acceptance criteria. |

---

## 1. How to read this document

### Priority

| Code | Meaning |
|---|---|
| **P0** | Must ship in the MVP. The demo fails without it. |
| **P1** | Should ship if the MVP is stable. Improves quality or explanation. |
| **P2** | Could ship later. Nice-to-have, not required for the viva. |

### Owner

| Code | Meaning |
|---|---|
| **K** | Kernel Owner: `src/kernel/**`, kernel tests, kernel contracts. |
| **U** | UI Owner: `src/ui/**`, `src/apps/**`, `src/styles/**`, UI tests. |
| **Both** | Requires coordinated work or review from both owners. |

### Status

`Planned` → `In progress` → `In review` → `Done` / `Blocked`.

### Definition of Done for every feature

A feature is Done only when:

1. It meets every acceptance criterion below.
2. It has tests where the behavior is testable.
3. `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` pass.
4. It emits or consumes the events defined in `INTERFACES.md`.
5. Its task file entry and session log are updated.
6. It is merged to `main` through a PR.
7. It does not add secrets, build output, or unrelated formatting changes.

---

## 2. MVP definition

The MVP is the set of all **P0** features. It must support the complete three-minute demo in `PRD.md`:

1. Boot and open apps.
2. Watch processes on the CPU timeline.
3. Switch schedulers live.
4. Create memory pressure and observe paging, swapping, and OOM.
5. Force a deadlock and watch detection and recovery.
6. Use `ps` and `kill` in the Terminal.
7. Pause, step, and slow down time.
8. Reset and repeat.

P1 features are added only after the MVP demo passes end-to-end.

---

## 3. Feature catalog

### 3.1 Desktop shell

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-001 | Boot sequence | P0 | U | F-002 | On load, a boot animation runs for 1–2 s (or until skipped); after it, the desktop is visible and the kernel is running. Reloading starts a clean boot. |
| F-002 | Desktop shell | P0 | U | F-070 | Desktop area fills the viewport; background and panel layout render without overflow; no app is open by default except the launcher. |
| F-003 | Window manager | P0 | U | F-002 | Windows can be dragged, focused, raised, minimised, maximised, and closed. Focus is visible. Closing asks for confirmation and terminates the process. Minimised windows remain in the taskbar. |
| F-004 | Taskbar | P0 | U | F-003, F-025 | Taskbar shows the launcher button, one button per open window, the current tick, the X-Ray toggle, and reset. Clicking a taskbar button focuses or restores the window. |
| F-005 | App launcher | P0 | U | F-025 | A start menu lists the five apps; clicking one spawns a process and opens its window; opening an already-running app focuses it instead of spawning a duplicate, unless duplicates are explicitly allowed. |
| F-006 | X-Ray layout and toggle | P0 | U | F-070 | X-Ray appears to the right of the desktop on wide screens; a button hides/shows it; its state persists during the session. |
| F-007 | Reset simulation | P0 | U | F-030, F-060 | Reset clears windows, processes, memory, resources, deadlocks, and logs; the kernel reboots; the demo can be repeated. |
| F-008 | Responsive layout | P1 | U | F-006 | Below 1024 px, X-Ray becomes a full-height drawer activated by the toggle; below 640 px, windows use most of the viewport and controls remain reachable. No page-level horizontal scroll. |
| F-009 | Accessibility baseline | P1 | U | F-003, F-077 | All buttons and form controls are keyboard reachable; icon buttons have `aria-label`; focus rings are visible; colour is not the only way to identify a running process or a deadlock. |

### 3.2 Applications

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-020 | Terminal app | P0 | U | F-025, F-066, F-063 | Opens as a process with a prompt and scrollback; accepts the required commands; output updates immediately; errors are readable and do not crash the app. |
| F-021 | Notepad app | P0 | U | F-025, F-061 | Opens a text file from the FS, allows editing, and saves back; shows file path and save status; saving a file is visible in File Explorer and Terminal `cat`. |
| F-022 | Calculator app | P0 | U | F-025 | Performs `+ - × ÷`, clear, decimal input, and keyboard entry; invalid input shows an error; the app remains a live process. |
| F-023 | File Explorer app | P0 | U | F-025, F-061 | Shows the folder tree and file list; navigating folders works; opening a text file opens Notepad with that path; create/delete actions update the FS and all views. |
| F-024 | Task Manager app | P0 | U | F-025, F-063 | Lists PID, name, state, priority, memory, CPU ticks, and held resources; updates live; can kill a process after confirmation; killed processes disappear from active lists. |
| F-025 | App-to-process lifecycle | P0 | Both | F-031 | Opening an app creates exactly one PCB and window; closing the window terminates the process; if the process exits or is killed, the window shows a terminated state and can be closed. Window geometry is UI state, not kernel state. |

### 3.3 Kernel, processes, and scheduling

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-030 | Simulated clock | P0 | K | F-031 | The kernel exposes a deterministically increasing `tick`; pause stops ticks; step advances exactly one tick while paused; speed changes cadence only, not kernel logic; no `setInterval` inside the kernel. |
| F-031 | Process manager and PCB | P0 | K | — | Each process has a unique PID and a complete PCB; spawn creates NEW → READY; kill moves the process to DONE and frees memory and resources; PID reuse does not occur during a session. |
| F-032 | Process states and lifecycle | P0 | K | F-031 | States are `NEW`, `READY`, `RUNNING`, `WAITING`, `DONE`; only one process is RUNNING; transitions follow the documented state machine; invalid transitions are rejected and logged. |
| F-033 | Round Robin scheduler | P0 | K | F-031 | Ready processes run FIFO for a quantum of 4 ticks; a process with remaining burst is preempted to READY and re-queued at the tail; timeline shows the rotation. |
| F-034 | Priority scheduler | P0 | K | F-031 | Lower numeric priority is higher priority (0 highest, 9 lowest); the highest-priority ready process runs; a newly ready higher-priority process preempts the current one; ties break by arrival tick, then PID. |
| F-035 | SJF scheduler | P0 | K | F-031 | Non-preemptive shortest-job-first: when the CPU is free, the ready process with the smallest current burst runs to burst completion; ties break by arrival tick, then PID. Document that this is SJF, not SRTF. |
| F-036 | Live scheduler switch | P0 | K | F-033, F-034, F-035 | Changing the scheduler while running emits `scheduler:changed`; Priority re-evaluates immediately and may preempt; RR and SJF take effect at the next scheduling point; the log explains the change. |
| F-037 | Process statistics | P1 | K | F-031 | Tracks created, completed, context switches, CPU busy/idle ticks, average wait, and average turnaround; values appear in Task Manager or the X-Ray stats header. |
| F-038 | Process limit and reaping | P0 | K | F-031 | At most 64 non-DONE processes exist; spawn beyond the limit fails with `PROCESS_LIMIT`; DONE processes remain visible for 20 ticks, then leave the active table while statistics remain. |
| F-039 | Narrative kernel log | P0 | K | F-030 | Key decisions produce human-readable `kernel:log` events: dispatch, preemption, page fault, swap, OOM, deadlock detection, recovery, syscall errors. The X-Ray log shows them with tick stamps. |

### 3.4 Memory

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-040 | Frame allocator | P0 | K | F-031 | Physical memory is 1024 MB split into 16 frames of 64 MB; allocation rounds requests up to whole frames; free frames are tracked exactly; allocation and free events carry frame indices. |
| F-041 | Paging and page tables | P0 | K | F-040 | Each process has a page table mapping virtual pages to resident frames or swap slots; a frame is owned by at most one page; invariants are tested after every tick. |
| F-042 | Page faults | P0 | K | F-041 | Accessing a swapped page raises a page fault, loads the page into a free frame or replaces a victim, updates LRU/FIFO metadata, and emits fault/swap events. |
| F-043 | FIFO page replacement | P0 | K | F-041 | When no frame is free, the resident page with the oldest load tick is chosen as victim; the victim is swapped out if swap space exists; the event names the victim. |
| F-044 | LRU page replacement | P0 | K | F-041 | When no frame is free, the resident page with the oldest last-access tick is chosen as victim; access ticks update on every simulated memory access; the event names the victim. |
| F-045 | Swapping | P0 | K | F-040, F-041 | Swap space is 2048 MB (32 slots of 64 MB); swapped-out pages free their frames and occupy a swap slot; swap-in frees the slot; the memory panel shows swap usage. |
| F-046 | Fragmentation metrics | P0 | K | F-040 | Internal fragmentation is `allocated frames × 64 MB − requested MB` summed over processes; external fragmentation is reported as 0 because paging is used; the values are visible in the memory panel/tooltip. |
| F-047 | OOM killer | P0 | K | F-040, F-045 | If a process cannot get memory after swap attempts, the kernel selects a victim (lowest priority, then largest resident memory, then highest PID), kills it, frees frames/swap/resources, and retries once; the event names the victim and reason. |
| F-048 | Memory policy switch | P0 | K | F-043, F-044 | FIFO and LRU can be selected at runtime; the switch emits an event; the next eviction uses the new policy; the choice is shown in the X-Ray controls. |
| F-049 | Simulated memory access | P0 | K | F-041 | A running process accesses one of its virtual pages every N ticks according to its workload profile; resident access updates LRU metadata; swapped access triggers a page fault. No event spam for ordinary resident accesses. |

### 3.5 Resources and deadlock

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-050 | Resource manager | P0 | K | F-031 | Resources R1 Printer, R2 Scanner, R3 Disk each have capacity 1; request/grant/release are tracked; a waiting process enters WAITING and joins the resource wait queue. |
| F-051 | Resource allocation graph | P0 | K | F-050 | The snapshot exposes holders and waiters; the UI can draw assignment edges (resource → process) and request edges (process → resource) without reading kernel internals. |
| F-052 | Deadlock detection | P0 | K | F-051 | The kernel builds a wait-for graph for resource waits and runs DFS cycle detection; a cycle emits `deadlock:detected` with the cycle and involved resources; detection runs after resource requests and at tick boundaries. |
| F-053 | Deadlock recovery | P0 | K | F-052 | After a 3-tick visual freeze, the kernel selects a victim (lowest priority, then youngest, then highest PID), kills it, releases its resources, wakes eligible waiters, clears the cycle, and emits `deadlock:recovered`. |
| F-054 | Forced deadlock scenario | P0 | K | F-050, F-052 | The chaos action spawns two processes that request R1/R2 in opposite order; the cycle forms deterministically; the scenario fails cleanly if resources are unavailable; reset clears it. |
| F-055 | Deadlock presentation | P0 | Both | F-052, F-074 | The UI shows a red cycle and a `DEADLOCK` badge during the freeze; after recovery the graph returns to normal; the log explains detection and the victim. |
| F-056 | Resource event log | P1 | K | F-050 | Request, grant, release, block, deadlock, and recovery events are emitted with PID, resource, and tick; the X-Ray log can filter them. |

### 3.6 File system and system calls

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-060 | In-memory file system | P0 | K | — | A folder tree exists in memory with seeded files; files have text content; operations are deterministic; reset restores the seed; no real disk or network access. |
| F-061 | File-system syscalls | P0 | K | F-060, F-063 | `readdir`, `stat`, `mkdir`, `unlink`, `open`, `read`, `write`, and `close` are available through the syscall layer; invalid paths/handles return documented errors. |
| F-062 | File I/O wait | P0 | K | F-061 | Read/write operations mark the process WAITING for 2 ticks to represent I/O latency; the operation result is immediate for the simulation; a completion event moves the process back to READY. |
| F-063 | Syscall layer and modes | P0 | K | F-031 | Apps call syscalls through the client; each call emits `syscall:entered`/`syscall:exited`; the mode badge shows USER vs KERNEL; invalid arguments return typed error codes and never throw into the UI. |
| F-064 | Syscall error handling | P0 | K | F-063 | Errors include `INVALID_ARGUMENT`, `NOT_FOUND`, `PROCESS_LIMIT`, `OUT_OF_MEMORY`, `RESOURCE_BUSY`, `IO_ERROR`, `NOT_IMPLEMENTED`; errors are logged and shown in the app when relevant. |
| F-065 | Seed file system | P0 | K | F-060 | The seed includes `/home/readme.txt`, `/home/notes/os-notes.txt`, `/home/notes/scheduling.txt`, and `/tmp`; Notepad and File Explorer use these paths in the demo. |
| F-066 | Terminal command set | P0 | U | F-020, F-063 | Required: `help`, `ps`, `kill <pid>`, `ls [path]`, `cat <path>`, `clear`. Optional: `spawn <app>`, `echo`, `date` (tick). Unknown commands and bad PIDs show helpful errors. |

### 3.7 X-Ray panel

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-070 | X-Ray shell | P0 | U | F-002 | Panel has a header with mode badge and tick, a scrollable body, and a controls footer; it consumes only the observer API and events, never kernel internals. |
| F-071 | CPU timeline | P0 | U | F-030, F-036 | Shows the last 120 ticks as blocks coloured by PID (or Idle); a legend maps colours to process names; the current tick is marked; updates live and remains readable during fast speeds. |
| F-072 | Memory bar and swap | P0 | U | F-040, F-045 | Shows 16 frames as blocks coloured by owner PID, plus free frames and a swap bar; tooltips show PID/page/frame; updates on allocation, free, swap, and OOM. |
| F-073 | Process state board | P0 | U | F-032 | Five columns (New, Ready, Running, Waiting, Done) show process chips; counts are visible; the running process is highlighted; Waiting chips show the wait reason (I/O, resource, sleep). |
| F-074 | Deadlock graph | P0 | U | F-051, F-052 | Draws process and resource nodes with assignment/request edges; a detected cycle turns red and shows a `DEADLOCK` badge; after recovery it returns to normal; no cycle means a neutral state. |
| F-075 | Kernel log | P0 | U | F-039 | Displays the latest 200 relevant events with `t=<tick>`, level, and message; auto-scroll can be paused; filter by level or category; no unbounded DOM growth. |
| F-076 | Mode indicator | P0 | U | F-063 | Shows `USER` or `KERNEL`; during a syscall it shows the PID and syscall name; blocking syscalls are represented by entered/exited events, not a fake permanent kernel mode. |
| F-077 | Time controls | P0 | U | F-030 | Pause/Resume, Step (enabled only while paused), and a speed slider from 0.25× to 8×; controls reflect actual kernel state; keyboard shortcuts are optional but documented. |
| F-078 | Policy selectors | P0 | U | F-036, F-048 | Dropdowns for scheduler (RR/Priority/SJF) and page replacement (FIFO/LRU); changing a value calls the observer API and updates immediately; the current value is always visible. |
| F-079 | Chaos buttons | P0 | U | F-054, F-080 | Three buttons: Memory Leak, Fork Bomb, Force Deadlock. Each injects a deterministic scenario, logs it, and can be recovered with Reset. Buttons disable while an incompatible scenario is active. |
| F-080 | Legend and tooltips | P1 | U | F-071, F-072, F-074 | Hovering a timeline block, memory frame, process chip, or graph node reveals PID/name/state/details; a legend explains colours and symbols. |
| F-081 | Stats header | P1 | U | F-037 | Shows tick, CPU utilisation, running PID, page faults, swaps, and deadlock status at a glance. |

### 3.8 Quality, testing, and deployment

| ID | Feature | Priority | Owner | Depends on | Acceptance criteria |
|---|---|---|---|---|---|
| F-090 | Deterministic kernel tests | P0 | K | F-030–F-063 | Vitest covers schedulers, page replacement, OOM, deadlock detection/recovery, syscall errors, and FS; tests assert event sequences and invariants; no wall-clock dependence. |
| F-091 | UI component tests | P1 | U | F-070–F-081 | React Testing Library covers the window manager, taskbar, terminal input, task manager, and X-Ray panels with mock snapshots/events. |
| F-092 | CI pipeline | P0 | Both | Scaffold | GitHub Actions runs `npm ci`, typecheck, lint, test, and build on every PR; `main` is protected and requires a green PR. |
| F-093 | Static deployment | P0 | Both | F-092 | The production build deploys to GitHub Pages or an equivalent static host; the public URL runs the demo without a backend. |
| F-094 | Performance guardrails | P1 | Both | F-071, F-075 | Tick processing stays under 16 ms; event history is bounded; the log is virtualised or capped; fork bomb does not freeze the UI for more than 1 s. |
| F-095 | Documentation and viva pack | P0 | Both | All docs | `OS_CONCEPTS.md` maps features to chapters and includes a question bank; both owners can explain every module. |
| F-096 | Mock kernel for parallel UI | P0 | U | `INTERFACES.md` | A mock observer/client emits contract-compliant events and snapshots so the UI can be built before the real kernel; switching to the real kernel requires no UI rewrite. |
| F-097 | Contract tests | P0 | Both | `INTERFACES.md` | Tests validate event names/payload shapes and snapshot invariants; mock and real kernel pass the same contract checks. |
| F-098 | End-to-end demo test | P2 | Both | F-093 | A Playwright test (or a scripted manual checklist) covers boot, open apps, scheduler switch, memory pressure, deadlock, `ps`, `kill`, and reset. |

---

## 4. Detailed behavior

### 4.1 Scheduling rules

- **Priority direction:** `0` is the highest priority; `9` is the lowest. This is documented in the UI and interfaces to prevent inverted comparisons.
- **Ready queue:** `READY` processes ordered by arrival tick, then PID; the scheduler may reorder its selection without mutating the queue.
- **Round Robin:** quantum = 4 ticks. When the quantum expires and the burst is not finished, the process returns to `READY` at the tail. A new process joins the tail.
- **Priority:** preemptive. A newly `READY` process with a lower numeric priority than the running process preempts it. Ties do not preempt.
- **SJF:** non-preemptive. When the CPU is free, choose the ready process with the smallest remaining burst. It runs until the burst ends or it blocks. Do not call it SRTF in the docs or UI.
- **Live switch:**
  - Switching to Priority re-evaluates immediately. If a higher-priority ready process exists, the current process is preempted with reason `scheduler-switch`.
  - Switching to RR or SJF takes effect at the next scheduling point; the current process is not forcibly preempted unless its quantum/burst ends.
  - Every switch emits `scheduler:changed`, a `kernel:log`, and updates the snapshot.
- **Burst/idle workload:** each app has a fixed CPU burst, an idle duration, a priority, a memory request, and a memory-access interval. When a burst ends, the process enters `WAITING` for its idle duration (simulated I/O), then returns to `READY` with a fresh burst. This keeps the scheduler visibly active without executing real app code.
- **Default profiles** (documented in `INTERFACES.md` and `ARCHITECTURE.md`):

| App | Priority | Burst ticks | Idle ticks | Memory MB | Access every |
|---|---:|---:|---:|---:|---:|
| Task Manager | 1 | 3 | 6 | 96 | 3 |
| Calculator | 2 | 3 | 5 | 64 | 3 |
| Terminal | 3 | 4 | 3 | 96 | 2 |
| Notepad | 4 | 6 | 4 | 128 | 2 |
| File Explorer | 5 | 5 | 3 | 128 | 2 |
| Deadlock A | 6 | 2 | 1 | 64 | 2 |
| Deadlock B | 7 | 2 | 1 | 64 | 2 |
| Fork-bomb child | 8 | 1 | 2 | 32 | 4 |
| Memory leak | 9 | 2 | 1 | 64 + growth | 2 |

### 4.2 Memory rules

- **Physical memory:** 1024 MB, 16 frames × 64 MB.
- **Swap:** 2048 MB, 32 slots × 64 MB.
- **Allocation:** request MB is rounded up to whole frames; each frame belongs to exactly one process page.
- **Internal fragmentation:** allocated MB minus requested MB, summed across processes. External fragmentation is reported as 0 because paging is used.
- **Page access:** a running process accesses page `(pid + accessCounter) % pageCount` every N ticks. Resident access updates LRU metadata. Swapped access raises a page fault.
- **Free frame:** load the page, mark it resident, emit allocation/swap-in as appropriate.
- **No free frame:** choose a victim using the active policy, swap it out if swap has space, load the faulting page, emit events. If swap is full, go to OOM.
- **FIFO:** victim = resident page with the oldest `loadTick`.
- **LRU:** victim = resident page with the oldest `lastAccessTick`.
- **OOM:** choose a victim by lowest priority, then largest resident memory, then highest PID. Kill it, free frames/swap/resources, retry the allocation once. Emit `memory:oom` and `process:killed` with reason `oom`.
- **Memory leak scenario:** spawn a low-priority process that allocates an additional 32 MB every 5 ticks, up to the process limit; it appears in the process table and can be killed.
- **Reset:** all frames, swap slots, page tables, and counters return to the initial state.

### 4.3 Deadlock rules

- **Resources:** R1 Printer, R2 Scanner, R3 Disk; each capacity is 1. Single-instance resources make wait-for cycle detection exact.
- **Request:** if free, grant immediately; if held, the process enters `WAITING` and joins the FIFO wait queue.
- **Release:** free the resource, wake the first waiter (grant and move it to `READY`), emit events.
- **Wait-for graph:** edge from a waiting process to the holder of the resource it waits for. DFS with white/grey/black colouring detects a cycle and returns the cycle path.
- **Detection:** after every resource request and at the end of a tick when any resource wait exists.
- **Freeze:** on detection, set `deadlock.detected = true`, record the cycle, and pause process execution for 3 ticks so the UI can show the red cycle. The clock and UI remain responsive.
- **Recovery:** choose the victim (lowest priority, then youngest, then highest PID), kill it, release all held resources, wake eligible waiters, clear the cycle, and resume. Emit detection and recovery events plus narrative logs.
- **Forced scenario:** spawn Deadlock A (priority 6) and Deadlock B (priority 7), ensure R1/R2 are free, then have A request R1 and B request R2, followed by A requesting R2 and B requesting R1. The exact schedule is deterministic.
- **Failure:** if resources are unavailable, the chaos action logs a warning, spawns nothing, and does not corrupt state.

### 4.4 Chaos scenarios

| Button | Behavior | Expected X-Ray result |
|---|---|---|
| Memory Leak | Spawns a low-priority `memory-leak` process that grows by 32 MB every 5 ticks. | Memory bar fills; pages swap; page faults appear; if pressure continues, OOM kills a process. |
| Fork Bomb | Spawns a `fork-bomb` parent that creates 2 children every 2 ticks until the 64-process limit; children have short bursts. | Process count and Ready column grow; CPU timeline becomes dense; spawns fail cleanly at the limit. |
| Force Deadlock | Spawns Deadlock A and B and drives the opposite-order R1/R2 requests. | Deadlock graph turns red; freeze badge appears; victim is killed; graph clears. |

All chaos actions are deterministic and idempotent-guarded: pressing an already-active scenario does not duplicate it; Reset clears everything.

### 4.5 Terminal commands

| Command | Behavior | Example output |
|---|---|---|
| `help` | Lists commands. | `ps, kill <pid>, ls [path], cat <path>, clear` |
| `ps` | Lists active processes. | `PID  NAME       STATE   PRI  MEM` |
| `kill <pid>` | Kills a process after validating it exists and is not this terminal. | `killed 4 (notepad)` |
| `ls [path]` | Lists a directory (default `/home`). | `notes/  readme.txt` |
| `cat <path>` | Prints a text file through a read syscall. | File contents. |
| `clear` | Clears terminal scrollback. | Empty prompt. |
| `spawn <app>` | Starts a supported app and opens its window. | `spawned notepad as pid 12` |

Errors: unknown command, missing argument, path not found, PID not found, the terminal's own PID.

### 4.6 File system seed

```text
/
├── home/
│   ├── readme.txt
│   └── notes/
│       ├── os-notes.txt
│       └── scheduling.txt
├── apps/
└── tmp/
```

- `/home/readme.txt` is the default Notepad file.
- `/home/notes/os-notes.txt` contains a short OS summary.
- `/home/notes/scheduling.txt` contains scheduler notes for the demo.
- Files are text only, max 64 KB each.
- File I/O takes 2 ticks for read/write, during which the process is `WAITING`.
- No persistence across reloads in the MVP.

### 4.7 X-Ray data rules

- The X-Ray panel uses only `ObserverAPI`: `getSnapshot()`, `getEvents()`, `subscribe()`, and control methods. It must not import kernel modules or mutate process state directly.
- CPU timeline: last 120 entries from `snapshot.cpuTimeline`; block colour = PID palette; `null` = Idle.
- Memory bar: `snapshot.memory.frames`; colour by `ownerPid`; free = neutral; swap bar from `swapUsedMB`.
- Process board: group `snapshot.processes` by `state`; `WAITING` chips show `waitingFor`.
- Deadlock graph: nodes from `snapshot.processes` and `snapshot.resources`; edges from holders/waiters; cycle from `snapshot.deadlock.cycle`.
- Kernel log: merge `kernel:log` events with formatted key events; cap the DOM at 200 rows; preserve auto-scroll unless the user scrolls up.
- Mode badge: `snapshot.mode` and `snapshot.activeSyscall`; if the syscall completes within a tick, the log still records the entry/exit.

### 4.8 Window and process mapping

- A window is a **view** of a process, not the process itself.
- Window state (`x`, `y`, `width`, `height`, `zIndex`, `minimised`, `maximised`) lives in the UI.
- Process state (`pid`, `state`, `memory`, `resources`, `cpuTicks`) lives in the kernel.
- Opening an app: UI calls `client.spawnApp(kind)`; kernel creates the PCB; UI creates the window using the returned PID.
- Closing a window: UI asks for confirmation, calls `client.kill(pid)`, removes the window after the kernel confirms.
- If the kernel kills a process (OOM, deadlock, terminal `kill`), the UI shows a terminated overlay and a close button; it does not silently vanish.
- Reopening an app after its process is DONE creates a new PID.

---

## 5. Traceability to PRD goals

| PRD goal | Supporting features |
|---|---|
| G1 Browser desktop with real processes | F-002, F-003, F-020–F-025 |
| G2 Deterministic kernel | F-030, F-031, F-090, F-097 |
| G3 Three schedulers + live switch | F-033–F-036, F-078 |
| G4 Paging, swapping, FIFO, LRU | F-040–F-048, F-072 |
| G5 Deadlock detection and recovery | F-050–F-055, F-074 |
| G6 Observable kernel | F-070–F-081, F-097 |
| G7 Explanation controls | F-077, F-079, F-080 |
| G8 Testable and explainable | F-090, F-091, F-095, F-097 |
| G9 Static deployment | F-092, F-093, F-098 |

---

## 6. Stretch features (not in MVP)

| Feature | Priority | Notes |
|---|---|---|
| Persist FS to `localStorage` | P2 | Must not break reset; version the saved schema. |
| Aging in priority scheduling | P2 | Increases priority of long-waiting processes; needs tests. |
| Belady's anomaly demo | P2 | Compare FIFO vs LRU on a reference string; nice viva extra. |
| Deadlock avoidance (Banker's algorithm) | P2 | Add as a comparison mode; requires multi-instance resources. |
| Multi-instance resources | P2 | Requires a more general deadlock detection algorithm. |
| Export event log as JSON | P2 | Useful for reports and debugging. |
| Additional apps (clock, settings, image viewer) | P2 | Must remain real processes. |
| Sound and richer animation | P2 | Respect reduced-motion preference. |
| Light theme | P2 | Design tokens already support it. |
| Mobile window gestures | P2 | Do not compromise desktop usability. |

---

## 7. Feature acceptance checklist

Use this checklist on every feature PR:

- [ ] Feature ID and acceptance criteria are referenced in the PR.
- [ ] The feature is implemented in the owner’s folders only.
- [ ] No shared interface changed without a contract PR.
- [ ] Unit/component tests added or updated.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` pass.
- [ ] The feature is visible in the X-Ray where applicable.
- [ ] The kernel log explains the behavior in one clear sentence.
- [ ] The task file and session log are updated.
- [ ] The PR is reviewed by the other owner.
- [ ] The demo script still passes.

**Change control:** adding or removing a P0 feature requires updating `PRD.md` and this document, with approval from both owners.
