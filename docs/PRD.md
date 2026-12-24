# GlassBox Web OS — Product Requirements Document (PRD)

| Field | Value |
|---|---|
| Document ID | GBW-PRD-001 |
| Version | 1.0 |
| Status | Approved for build |
| Date | 2026-12-05 |
| Project name | GlassBox Web OS |
| Academic title | WebOS with X-Ray Mode — *An operating system you can watch working* |
| Repository | https://github.com/roshaanahsan/GlassBox-Web-OS |
| Repository owner | Roshaan Ahsan |
| Collaborator | Azaz Haider Naqvi |
| Role assignment | Kernel Owner / UI Owner to be confirmed at kickoff |
| Source | `WebOS_Project_Proposal.pdf` (Operating Systems semester project, BSc Computer Engineering, BZU Multan) |
| Related documents | `FEATURES.md`, `ARCHITECTURE.md`, `INTERFACES.md`, `OS_CONCEPTS.md`, `WORKFLOW.md`, `DECISIONS.md`, `tasks/`, `logs/`, `requests/`, `AGENTS.md` |

---

## 1. Executive summary

GlassBox Web OS is a browser-based simulated operating system. On the surface it is a small desktop with movable windows, a taskbar, and five apps: Terminal, Notepad, Calculator, File Explorer, and Task Manager. Underneath it runs a deterministic kernel with a simulated clock, a process manager, three CPU schedulers, a paging memory manager, a deadlock handler, a file system, and a system-call layer.

Next to the desktop is the **X-Ray panel**. It listens to kernel events and visualises what the kernel is doing: which process has the CPU, how memory is filling up, which processes are ready or waiting, when a deadlock cycle forms, and why the kernel made each decision.

The project is a teaching tool, not a real operating system. Its purpose is to make OS concepts visible, demonstrable, and explainable in a viva.

**One-line pitch:** *An operating system you can watch working.*

---

## 2. Problem statement

Operating-system concepts are usually taught as algorithms and diagrams. Students learn how a scheduler chooses a process, how a page fault is handled, and how a deadlock is detected, but they rarely see these decisions happening together in one running system.

Most student projects simulate one topic in isolation. That hides the interactions that matter: a process waiting for memory still needs CPU scheduling, a process holding a resource can create a deadlock, and a page fault can change which process runs next.

GlassBox Web OS addresses this by putting processes, scheduling, memory, deadlocks, the file system, and system calls into one small simulated kernel, and by exposing every decision in a live X-Ray panel.

---

## 3. Vision

> Open a link, use a small desktop, and watch the kernel think.

A viewer should be able to:

1. Open apps and see them become processes.
2. Watch the CPU timeline change when the scheduler changes.
3. Fill memory and watch pages swap.
4. Force a deadlock and watch the kernel detect and recover from it.
5. Pause, step, and slow down time to explain any decision.
6. Read the kernel log and connect each line to a real event.

---

## 4. Target users

| User | Need |
|---|---|
| OS student (primary) | Understand how scheduling, memory, and deadlocks interact; revise for exams; explain the project in a viva. |
| Course instructor / examiner | Open a hosted link, run the demo, ask deeper questions about the implementation. |
| Demo viewer | Understand the system in under three minutes without installing anything. |
| Developer / maintainer | A clean, testable kernel with a clear contract and a UI that can be developed independently. |

The product is **not** intended for real workloads, production use, or as a replacement for a real operating system.

---

## 5. Goals

| ID | Goal | Measure |
|---|---|---|
| G1 | Deliver a browser desktop with real simulated processes | Apps open as windows and appear in the process table and X-Ray panel. |
| G2 | Build a deterministic, tick-driven kernel | Same seed and inputs produce the same event sequence and final state. |
| G3 | Support Round Robin, Priority, and SJF scheduling with live switching | Changing the scheduler visibly changes the CPU timeline and process order. |
| G4 | Implement paging, swapping, FIFO, and LRU | Memory pressure causes page faults, swaps, and visible memory changes. |
| G5 | Detect and recover from deadlock | Forced deadlock produces a red cycle, a victim, and a recovery log. |
| G6 | Make the kernel observable | Every X-Ray value is derived from kernel events or the kernel snapshot, never hardcoded. |
| G7 | Support explanation controls | Pause, single-step, speed control, and chaos injection work during a demo. |
| G8 | Be testable and explainable | Kernel algorithms have unit tests and small, readable files suitable for viva questions. |
| G9 | Deploy as a static site | A public link runs the complete demo with no backend. |

---

## 6. Non-goals

| ID | Non-goal | Reason |
|---|---|---|
| NG1 | Boot on real hardware or run real binaries | This is a simulation; no CPU virtualisation or hardware access. |
| NG2 | Real multithreading or multiprocessing | JavaScript is single-threaded; concurrency is simulated on a tick clock. |
| NG3 | Backend, database, authentication, or multi-user support | Everything must run in the browser and deploy as a static site. |
| NG4 | Production-grade security or isolation | Apps are simulated processes, not a security sandbox. |
| NG5 | Persistent storage across reloads in the MVP | A reset must return the demo to a known state; persistence is a stretch goal. |
| NG6 | Native mobile app | The web app must be responsive, but no app-store build is required. |
| NG7 | Full Linux/Windows compatibility | Only the simulated syscall set and five built-in apps are required. |
| NG8 | A general-purpose file system | The file system is an in-memory teaching model with a small feature set. |

---

## 7. Scope

### 7.1 MVP (must ship)

- Boot animation and desktop shell.
- Movable, focusable, minimisable, maximisable, closable windows.
- Taskbar, app launcher, X-Ray toggle, reset.
- Five apps: Terminal, Notepad, Calculator, File Explorer, Task Manager.
- Every app is a simulated process with a PCB.
- Simulated clock: pause, resume, single-step, speed control.
- Process manager with five states: New, Ready, Running, Waiting, Done.
- Round Robin, Priority, and SJF schedulers, switchable while running.
- Memory: 1024 MB, 64 MB frames, paging, allocation, free, page faults, swapping, FIFO and LRU.
- Internal fragmentation metric and OOM handling.
- Resource manager and deadlock detection/recovery.
- In-memory file system used by Notepad, File Explorer, and Terminal.
- System-call layer with user/kernel mode indication.
- X-Ray panel: CPU timeline, memory bar, process states, deadlock graph, kernel log, mode badge.
- Chaos buttons: memory leak, fork bomb, forced deadlock.
- Terminal commands: `help`, `ps`, `kill <pid>`, `ls`, `cat`, `clear`.
- Reset to a clean boot.
- Unit tests for kernel algorithms and integration tests for scenarios.
- Static deployment and a three-minute demo script.

### 7.2 Stretch (only if time remains)

- Persist the file system to `localStorage`.
- More terminal commands and a simple shell scripting syntax.
- Additional apps (clock, settings, image viewer).
- Sound effects and richer animations.
- Export the kernel event log as JSON.
- Multiple deadlock recovery strategies.
- Aging for priority scheduling.
- Mobile-specific window gestures.
- Light theme.

---

## 8. User stories and acceptance criteria

### US-01 — Boot the system
As a viewer, I open the hosted link and see a boot animation followed by the desktop.

**Acceptance:** The app loads without a backend; the boot sequence completes or can be skipped; the desktop shows the taskbar and the X-Ray panel.

### US-02 — Open an app
As a user, I open an app and see it as a window and as a process.

**Acceptance:** Opening Terminal, Notepad, Calculator, File Explorer, or Task Manager creates a process with a unique PID; the process appears in the taskbar, Task Manager, process-state board, and memory bar; the CPU timeline starts showing it.

### US-03 — Manage windows
As a user, I can move, focus, minimise, maximise, and close windows.

**Acceptance:** Windows can be dragged and stacked; the focused window is on top; minimising hides it but keeps its process alive; closing asks for confirmation and terminates the process; the taskbar reflects the state.

### US-04 — Watch the CPU
As a learner, I can see which process is running over time.

**Acceptance:** The CPU timeline shows one block per tick, coloured by PID, with an Idle colour; the running process is highlighted in the process board; the timeline updates live.

### US-05 — Switch schedulers live
As a learner, I can change the scheduler while processes run.

**Acceptance:** Selecting Round Robin, Priority, or SJF changes the next scheduling decisions; the kernel emits a scheduler-change event; the timeline visibly changes; the log explains the switch.

### US-06 — Create memory pressure
As a learner, I can fill memory and watch the kernel react.

**Acceptance:** Opening apps and using the memory-leak chaos button consume frames; when memory is full, pages are swapped; page faults occur; if swap is exhausted, the OOM handler kills a victim and the log explains why.

### US-07 — Switch page replacement
As a learner, I can compare FIFO and LRU.

**Acceptance:** Changing the policy affects which page is evicted under pressure; the X-Ray memory panel and log show the victim; the choice persists until changed.

### US-08 — Force and recover from deadlock
As a demonstrator, I can create a deadlock on demand.

**Acceptance:** The chaos button creates two processes that request two resources in opposite order; the deadlock graph turns red with a visible cycle; after a short freeze the kernel kills a victim, releases resources, and resumes; the log records detection and recovery.

### US-09 — Control time
As a demonstrator, I can pause, step, and slow the system down.

**Acceptance:** Pause stops ticks; Step advances exactly one tick while paused; the speed slider changes tick cadence without changing kernel logic; the UI remains responsive.

### US-10 — Use the terminal
As a user, I can inspect and kill processes from the terminal.

**Acceptance:** `ps` prints a PID/name/state table; `kill <pid>` terminates the target and updates the X-Ray; invalid commands and invalid PIDs produce helpful errors.

### US-11 — Use Notepad and File Explorer
As a user, I can open, edit, and save text files in the simulated file system.

**Acceptance:** Notepad opens a file, saves changes, and shows save status; File Explorer shows the folder tree; opening a text file launches Notepad with that file; changes are visible in both apps.

### US-12 — Use Task Manager
As a user, I can inspect and manage processes.

**Acceptance:** Task Manager lists PID, name, state, priority, memory, CPU ticks, and held resources; it can kill a process; the list updates live.

### US-13 — Inject chaos
As a demonstrator, I can stress the system with one click.

**Acceptance:** Memory leak, fork bomb, and forced deadlock each produce a visible, logged effect; each can be recovered from; repeated clicks do not crash the app.

### US-14 — Reset the simulation
As a demonstrator, I can return to a clean state.

**Acceptance:** Reset clears processes, memory, resources, deadlocks, windows, and logs; the boot sequence runs again; the same demo can be repeated.

### US-15 — View on a smaller screen
As a viewer on a laptop or phone, I can still see the demo.

**Acceptance:** The X-Ray panel becomes a toggleable drawer on narrow screens; controls remain usable; no horizontal scrolling of the whole page is required.

### US-16 — Explain the system
As a student, I can answer viva questions about any module.

**Acceptance:** Each algorithm lives in a small file with clear comments; `OS_CONCEPTS.md` maps features to chapters and includes a viva question bank; both team members have reviewed every module.

### US-17 — Test the kernel without the UI
As a developer, I can run deterministic kernel tests.

**Acceptance:** `npm test` runs scheduler, memory, deadlock, syscall, and file-system tests without a browser; tests use fixed configurations and assert event sequences and invariants.

### US-18 — Open the hosted demo
As an instructor, I can open a public link and run the demo.

**Acceptance:** The static build is deployed; no login or backend is required; the demo works in current Chrome, Edge, Firefox, and Safari.

---

## 9. Functional requirements summary

Detailed acceptance criteria live in `FEATURES.md`. This section defines the high-level requirement groups.

| Group | Requirements |
|---|---|
| FR-1 Desktop | Boot, desktop, window manager, taskbar, app launcher, reset, responsive layout. |
| FR-2 Apps | Terminal, Notepad, Calculator, File Explorer, Task Manager, app-to-process lifecycle. |
| FR-3 Process management | PCB, five states, spawn, kill, exit, process limit, statistics. |
| FR-4 Scheduling | Round Robin, Priority, SJF, live switching, preemption, quantum, ready queue, CPU timeline. |
| FR-5 Memory | Allocation, paging, frames, page table, page faults, swapping, FIFO, LRU, fragmentation, OOM. |
| FR-6 Resources and deadlock | Single-instance resources, request/grant/release, wait-for graph, cycle detection, recovery. |
| FR-7 File system | In-memory tree, read/write, create/delete, integration with Notepad, File Explorer, Terminal. |
| FR-8 System calls | User/kernel mode, syscall dispatch, errors, file I/O latency, resource blocking. |
| FR-9 X-Ray | CPU timeline, memory bar, process states, deadlock graph, kernel log, mode badge, controls, chaos. |
| FR-10 Quality | Determinism, tests, performance, accessibility, deployment, documentation. |

---

## 10. Non-functional requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-01 | Determinism | Same config, seed, and input sequence produce the same event sequence and snapshot. |
| NFR-02 | Tick performance | A kernel tick completes in under 16 ms on a typical student laptop; UI updates stay smooth. |
| NFR-03 | Browser support | Latest Chrome, Edge, Firefox, and Safari; no browser-specific backend. |
| NFR-04 | No backend | All logic and data live in the browser; the production build is static. |
| NFR-05 | Static deployment | Deploy to GitHub Pages or an equivalent free static host. |
| NFR-06 | Responsive UI | Usable from 360 px wide to desktop; X-Ray becomes a drawer below 1024 px. |
| NFR-07 | Accessibility | Keyboard-operable controls, visible focus, ARIA labels for icon buttons, sufficient contrast. |
| NFR-08 | Type safety | TypeScript `strict`; no unexplained `any` in kernel code. |
| NFR-09 | Testability | Kernel modules are pure and testable without React; critical algorithms have unit tests. |
| NFR-10 | Explainability | Each algorithm is isolated in a small file; public functions and invariants are documented. |
| NFR-11 | Security | No secrets in the repo; no remote code execution; file content is treated as text. |
| NFR-12 | Maintainability | Kernel has no React imports; UI has no direct kernel state mutation; shared contracts are versioned. |

---

## 11. Success criteria

The project is successful when all of the following are true:

1. The three-minute demo runs end-to-end without a reload.
2. All MVP features are accepted against their acceptance criteria.
3. The CPU timeline changes visibly when the scheduler changes.
4. Memory pressure produces page faults and swaps, and OOM is explained in the log.
5. The forced deadlock turns the graph red, kills a victim, releases resources, and resumes.
6. Terminal `ps` and `kill <pid>` work and are reflected in the X-Ray.
7. Reset restores a clean, repeatable demo.
8. Kernel unit tests and scenario tests pass in CI.
9. The static site is publicly reachable.
10. Both team members can explain every module and answer viva questions from `OS_CONCEPTS.md`.

---

## 12. Demo script (about 3 minutes)

| Step | Action | Expected result |
|---|---|---|
| 1 | Open the hosted link | Boot animation, then desktop with X-Ray visible. |
| 2 | Open Terminal, Notepad, Calculator, Files, Task Manager | Five windows; five processes; memory blocks and CPU timeline update. |
| 3 | Switch Round Robin to Priority | The running process is preempted if a higher-priority process is ready; the timeline changes; the log explains the switch. |
| 4 | Open more apps or press Memory Leak | Memory fills; pages swap; page faults appear; the log names the victim of page replacement. |
| 5 | Keep memory full until OOM | The kernel kills a low-priority process, frees its frames, and logs the decision. |
| 6 | Press Force Deadlock | Two processes request R1/R2 in opposite order; the graph turns red; detection freezes the system briefly; a victim is killed; resources are released. |
| 7 | In Terminal, run `ps` then `kill <pid>` | The process disappears from the task manager, memory bar, and state board. |
| 8 | Pause, step, change speed | The clock stops, advances exactly one tick, and resumes at the chosen speed. |
| 9 | Press Reset | Clean boot; the demo can be repeated. |

**Fallback:** if a chaos scenario behaves unexpectedly, reset, use single-step, and explain the event log. The kernel log is the authoritative record.

---

## 13. Constraints and assumptions

- **Team:** two students, working in parallel with AI coding assistants (OpenCode, DeepSeek V4.1 Flash Free).
- **Timeline:** approximately two weeks; the proposal reserves days 1–4 for kernel and basic desktop, days 5–10 for X-Ray and chaos, days 11–14 for polish, testing, deployment, and viva.
- **Stack:** React + TypeScript + Vite; CSS Modules and design tokens; npm; Vitest; Playwright optional.
- **Architecture:** one simulated CPU; one running process at a time; deterministic tick-based kernel; no backend.
- **Resources:** all deadlock resources are single-instance in the MVP so cycle detection is exact.
- **File system:** in-memory only; no persistence in the MVP.
- **AI collaboration:** the two AI sessions do not share context; the repository documents are the shared memory.

---

## 14. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Scope is too large for two weeks | Core demo incomplete | Ship MVP first; stretch features only after the demo passes. |
| Kernel and UI interfaces drift | Integration fails | Freeze `INTERFACES.md` before parallel coding; contract tests; no silent interface changes. |
| Git conflicts between two AI sessions | Lost work, merge pain | Folder ownership, short branches, single-writer coordination files, small frequent PRs. |
| UI performance with many events | Lag during fork bomb | Event ring buffer, memoised selectors, virtualised log, cap process count. |
| Memory simulation is confusing | Demo fails to explain | Show frames, pages, swap, and an explicit log line for every allocation, fault, swap, and OOM. |
| Deadlock graph is visually unclear | Examiner cannot follow | Use a fixed circular layout, distinct process/resource nodes, red cycle edges, and a text summary. |
| Demo depends on one laptop | Failure on the day | Deploy static build; test in a clean browser profile; keep a local build as backup. |
| AI writes incompatible code | Rework | Read `AGENTS.md` and `INTERFACES.md` before every task; review PRs; run CI. |

---

## 15. Milestones

| Milestone | Deliverable | Exit criteria |
|---|---|---|
| M0 — Foundation | Docs, contracts, scaffold, CI, branch protection | Both owners agree on `INTERFACES.md`; `main` builds. |
| M1 — Kernel core + desktop | Clock, PCB, process manager, RR scheduler, window manager, Terminal, Task Manager | Apps open as processes; CPU timeline runs; `ps` works. |
| M2 — Scheduling complete | Priority and SJF, live switch, CPU timeline polish | Scheduler switch visibly changes order; tests pass. |
| M3 — Memory | Allocation, paging, page faults, FIFO/LRU, swapping, OOM, memory bar | Memory pressure demo works; tests pass. |
| M4 — Deadlock | Resource manager, graph, cycle detection, recovery, forced scenario | Deadlock demo works; tests pass. |
| M5 — Chaos and integration | Memory leak, fork bomb, all apps wired to real kernel | Chaos demo works; no mock events remain. |
| M6 — Polish and release | Responsive UI, accessibility, CI, deployment, viva prep | Hosted demo passes the script; both can explain every module. |

---

## 16. Open questions

| ID | Question | Owner | Needed by | Status |
|---|---|---|---|---|
| OQ-01 | Who takes the Kernel Owner role and who takes the UI Owner role? | Both | Kickoff | Resolved: Roshaan UI, Azaz Kernel (D-038) |
| OQ-02 | GitHub Pages or Vercel/Netlify for the final host? | Both | M0 | Proposed: GitHub Pages (D-028) |
| OQ-03 | Dark-only theme or dark + light toggle? | UI Owner | M1 | Resolved: day and night (D-041) |
| OQ-04 | Is `localStorage` file-system persistence worth adding after MVP? | Both | M5 | Open (P2) |
| OQ-05 | Should priority scheduling include aging in the MVP? | Kernel Owner | M2 | Proposed: no; P2 (stretch) |
| OQ-06 | Should the terminal support `spawn <app>` in addition to the required commands? | UI Owner | M2 | Open (optional) |

---

## 17. Approval

| Role | Name | Signature | Date |
|---|---|---|---|
| Repository owner | Roshaan Ahsan | ____________________ | __________ |
| Collaborator | Azaz Haider Naqvi | ____________________ | __________ |
| Kernel Owner | Azaz Haider Naqvi | ____________________ | __________ |
| UI Owner | Roshaan Ahsan | ____________________ | __________ |

**Change control:** any change to goals, MVP scope, or success criteria requires a PR to this document and approval from both owners. Interface changes follow the process in `docs/INTERFACES.md` and `docs/WORKFLOW.md`.
