# GlassBox Web OS

> **An operating system you can watch working.**

GlassBox Web OS is a browser-based simulated operating system built for an Operating Systems course project. It has a desktop, five real simulated processes, a deterministic kernel, and an **X-Ray panel** that shows every scheduling, memory, and deadlock decision as it happens.

**Repository:** https://github.com/roshaanahsan/GlassBox-Web-OS
**Status:** Documentation baseline complete — implementation starts at M0.
**Stack:** React · TypeScript · Vite · Vitest · CSS Modules · static hosting.

---

## Why this exists

OS concepts are usually taught as diagrams. You memorise how Round Robin rotates, how a page fault is handled, and how a deadlock cycle is detected — but you rarely see them interact in one running system.

GlassBox Web OS puts processes, scheduling, paging, swapping, deadlocks, the file system, and system calls into one small kernel, then exposes the kernel's decisions in a live panel beside the desktop.

Open a link, open a few apps, and watch the kernel think.

---

## What you can do

| Demo action | What it shows |
|---|---|
| Open Terminal, Notepad, Calculator, Files, Task Manager | Process creation, PCBs, memory allocation |
| Watch the CPU timeline | Dispatch, quantum, context switches, idle time |
| Switch Round Robin → Priority → SJF live | Preemption, priority, scheduling policy changes |
| Press **Memory Leak** or open more apps | Memory pressure, paging, internal fragmentation |
| Watch page faults and swaps | Virtual memory, FIFO vs LRU page replacement |
| Keep memory full | OOM killer, victim selection, cleanup |
| Press **Force Deadlock** | Resource allocation graph, circular wait, detection, recovery |
| Run `ps` and `kill <pid>` | Process table, syscalls, termination |
| Pause, step, change speed | Deterministic simulated clock |
| Press **Reset** | Clean, repeatable boot |

The full three-minute script is in [`docs/PRD.md`](docs/PRD.md) §12.

---

## Screens (planned)

```text
┌───────────────────────────────────────────────┬──────────────────────────┐
│  Desktop                                      │  X-Ray                   │
│                                               │                          │
│   ┌─────────────┐   ┌─────────────┐           │  CPU timeline            │
│   │  Terminal   │   │  Notepad    │           │  ███ ██ █ ████ █         │
│   └─────────────┘   └─────────────┘           │                          │
│                                               │  Memory  █████████░░░    │
│   ┌─────────────┐   ┌─────────────┐           │  Swap    ███░░░░░░░░░    │
│   │  Files      │   │ Task Manager│           │                          │
│   └─────────────┘   └─────────────┘           │  States  ● ● ● ○ ○       │
│                                               │  Deadlock graph          │
│                                               │  Kernel log              │
├───────────────────────────────────────────────┤                          │
│  Start   Terminal  Notepad  Files   t=128     │  USER   ⏸  ▶  ⚡  Reset  │
└───────────────────────────────────────────────┴──────────────────────────┘
```

---

## Documentation map

Read in this order.

| Document | What it answers |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Why the project exists, scope, users, success criteria, demo script |
| [`docs/FEATURES.md`](docs/FEATURES.md) | Every feature with ID, priority, owner, dependencies, acceptance criteria |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers, folder structure, tick lifecycle, module responsibilities, data flows |
| [`docs/INTERFACES.md`](docs/INTERFACES.md) | **Frozen contract:** types, events, syscalls, snapshots, constants, invariants |
| [`docs/OS_CONCEPTS.md`](docs/OS_CONCEPTS.md) | Chapter mapping, simplifications, 35 viva questions and answers |
| [`docs/WORKFLOW.md`](docs/WORKFLOW.md) | Branches, PRs, sync, requests, logs, conflict handling |
| [`docs/AUTOPILOT.md`](docs/AUTOPILOT.md) | One-command `/build` workflow: sync, pick task, build, test, push, PR |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Every scope/architecture/process decision and its rationale |
| [`AGENTS.md`](AGENTS.md) | Binding rules for both AI assistants |
| [`docs/tasks/kernel.md`](docs/tasks/kernel.md) | Kernel Owner's 22 tasks, in dependency order |
| [`docs/tasks/ui.md`](docs/tasks/ui.md) | UI Owner's 23 tasks, in dependency order |
| [`docs/logs/kernel.md`](docs/logs/kernel.md) | Kernel session log |
| [`docs/logs/ui.md`](docs/logs/ui.md) | UI session log |
| [`docs/requests/from-kernel.md`](docs/requests/from-kernel.md) | Kernel → UI outbox |
| [`docs/requests/from-ui.md`](docs/requests/from-ui.md) | UI → Kernel outbox |

**The contract is law.** If code and [`docs/INTERFACES.md`](docs/INTERFACES.md) disagree, the code is wrong until a contract PR says otherwise.

---

## Team and ownership

| Role | Owns | Person |
|---|---|---|
| Repository Owner | GitHub settings, branch protection, release | Roshaan Ahsan |
| UI Owner | `src/ui/**`, `src/apps/**`, `src/runtime/**`, `src/styles/**`, `src/mocks/**`, UI tests | Roshaan Ahsan |
| Kernel Owner | `src/kernel/**`, kernel and integration tests | Azaz Haider Naqvi |

Both owners review shared contracts and each other's PRs. Role assignment is recorded in [`docs/DECISIONS.md`](docs/DECISIONS.md) (D-038).

### How we work

- One public repo, one protected `main` (protection is enabled during M0 setup).
- Short-lived branches, one task per branch, one task per AI session.
- Pull before a task, push after a task, merge small PRs frequently.
- Folder ownership prevents conflicts; shared contracts use a dedicated `contract/` PR.
- Each owner writes only their own task file, log, and outbox.
- The two AI sessions do not share context — the repository is the shared memory.
- `/build` runs the whole task loop and stops at the pull request.

Full protocol: [`docs/WORKFLOW.md`](docs/WORKFLOW.md).

---

## Repository structure

```text
.
├── AGENTS.md                  # AI rules (binding)
├── README.md
├── .opencode/
│   └── commands/
│       └── build.md           # /build autopilot command
├── scripts/
│   ├── ai-start.ps1           # safety gate + sync
│   └── ai-finish.ps1          # checks + commit + push
├── docs/
│   ├── PRD.md
│   ├── FEATURES.md
│   ├── ARCHITECTURE.md
│   ├── INTERFACES.md
│   ├── OS_CONCEPTS.md
│   ├── WORKFLOW.md
│   ├── AUTOPILOT.md
│   ├── DECISIONS.md
│   ├── tasks/
│   │   ├── kernel.md
│   │   └── ui.md
│   ├── logs/
│   │   ├── kernel.md
│   │   └── ui.md
│   └── requests/
│       ├── from-kernel.md
│       └── from-ui.md
└── (application scaffold — M0)
```

Planned application structure is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §5.

---

## Getting started

The application scaffold does not exist yet. It is the first task (K-001 / U-001).

Once M0 is merged:

```powershell
git clone https://github.com/roshaanahsan/GlassBox-Web-OS.git
cd GlassBox-Web-OS
npm install
npm run dev
```

Planned scripts:

| Command | Purpose |
|---|---|
| `npm run dev` | Vite development server |
| `npm run build` | Production static build |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint |
| `npm test` | Vitest |
| `npm run test:coverage` | Coverage report |

---

## How to drive an AI session

Type one command in OpenCode:

```text
/build
```

The AI syncs `main`, picks the next eligible task from your board, builds it, runs the checks, pushes a branch, opens a PR, updates the task file and log, and stops. It never merges.

If the role cannot be inferred from `git config user.name`, use:

```text
/build ui
/build kernel
```

The full protocol is in [`docs/AUTOPILOT.md`](docs/AUTOPILOT.md). The manual fallback is the same one-task prompt:

> You are the **Kernel Owner**. Read `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/INTERFACES.md`, and `docs/tasks/kernel.md`. Work on **K-004 only**. Branch: `kernel/K-004-process-manager`. Do not edit UI files or shared contracts. Run typecheck, lint, tests, and build. Update the task file and log, push, and open a PR.

Do the same for the UI Owner with `docs/tasks/ui.md`. The assistant must stop at the end of that task.

---

## Design principles

1. **Kernel first, visuals second.** The kernel is the source of truth.
2. **One writer per state.** Kernel state is kernel-only; window state is UI-only.
3. **Events say what happened; snapshots say what is.**
4. **Contracts before code.**
5. **Small modules, readable algorithms.**
6. **Deterministic by default.** No wall clock or randomness in the kernel.
7. **Every visual is traceable.** If the X-Ray shows it, the kernel emitted it.
8. **The demo is the acceptance test.**

---

## Non-goals

- Booting on real hardware or running real binaries.
- Real multithreading, devices, or security isolation.
- A backend, database, authentication, or multi-user support.
- Production-grade reliability. This is a teaching model.

---

## Academic context

Built as the Operating Systems semester project for BSc Computer Engineering, Bahauddin Zakariya University, Multan. The source proposal is *“WebOS with X-Ray Mode.”*

The project is a **simulation**. Its value is the real algorithms and the visibility of their decisions — not hardware fidelity. See [`docs/OS_CONCEPTS.md`](docs/OS_CONCEPTS.md) §15 for the exact distinction.

---

## Status

| Milestone | Deliverable | State |
|---|---|---|
| M0 | Docs, contracts, scaffold, CI, protection | Docs complete; scaffold next |
| M1 | Kernel core + desktop | Not started |
| M2 | Scheduling complete | Not started |
| M3 | Memory | Not started |
| M4 | Deadlock | Not started |
| M5 | Chaos and integration | Not started |
| M6 | Polish, deployment, viva | Not started |

---

## License

Not yet decided. Do not add a license without agreement from both owners.
