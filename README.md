# GlassBox Web OS

> **An operating system you can watch working.**

GlassBox Web OS is a browser-based simulated operating system built for an Operating Systems course project. It has a desktop, five real simulated processes, a deterministic kernel, and an **X-Ray panel** that shows every scheduling, memory, and deadlock decision as it happens.

**Repository:** https://github.com/roshaanahsan/GlassBox-Web-OS
**Live site:** https://roshaanahsan.github.io/GlassBox-Web-OS/ (after the first deployment from `main`)  
**Status:** All 45 planned tasks are implemented.
**Stack:** React · TypeScript · Vite · Vitest · CSS Modules · static hosting.

![Desktop with Terminal, File Explorer and Notepad open beside the X-Ray panel](docs/images/desktop.png)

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

## Screens

| Memory leak: frames full, pages moving to swap | Deadlock, night theme: the cycle in red |
|---|---|
| ![Memory panel with sixteen full frames](docs/images/memory.png) | ![Deadlock graph showing two processes waiting on each other](docs/images/deadlock-night.png) |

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

## Team

| Person | Work |
|---|---|
| Roshaan Ahsan | Repository owner; desktop, apps, X-Ray panel, runtime; integration, release, and maintenance of the whole project |
| Azaz Haider Naqvi | Kernel: processes, schedulers, memory, deadlock, file system, system calls, chaos scenarios |

---

## Repository structure

```text
src/
  kernel/     simulated kernel; pure TypeScript, no DOM, no clock
  runtime/    clock driver and React bindings
  shared/     contract types and constants used by both sides
  ui/         desktop, windows, X-Ray panel, components, artwork
  apps/       terminal, notepad, calculator, files, task-manager
  mocks/      mock kernel for UI tests
  styles/     design tokens and global styles
desktop/      Windows app wrapper (Electron)
tests/        kernel, contract, integration, and UI tests
docs/         specification, decisions, task boards, logs
```

---

## Getting started

Needs Node.js 20 or newer.

```powershell
git clone https://github.com/roshaanahsan/GlassBox-Web-OS.git
cd GlassBox-Web-OS
npm install
npm run dev
```

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm test` | All tests |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serve the production build, also the offline backup for the demo |

### Windows app

GlassBox also runs as a Windows program: fullscreen, with no browser around it, and turned off with the power button at the top right.

```powershell
npm run desktop:build
```

This writes two files to `release/`, which is not committed:

| File | Use |
|---|---|
| `GlassBox OS.exe` | Runs directly, with nothing to install |
| `GlassBox OS Setup.exe` | Installs the app with a desktop shortcut; starts faster |

The files are not code-signed, so Windows may show a SmartScreen warning the first time on another computer: choose **More info**, then **Run anyway**. `npm run desktop` opens the app without packaging it.

### Keyboard

| Key | Action |
|---|---|
| `P` | Pause or resume |
| `.` | Step one tick while paused |
| `X` | Show or hide X-Ray |
| `?` | Open the guide |

### Deployment

`.github/workflows/deploy.yml` tests, builds, and publishes every push to `main`. Once, in the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**.

---

## Demo checklist

1. Open the Windows app or the site and let it boot. The day theme reads best on a projector.
2. Open all five apps from the dock. Point at the memory frames filling in each app's colour.
3. Change the scheduler to **Priority**. Read the reason in the kernel log.
4. Press **Memory Leak** and drag **Speed** to 8×. Swap starts within seconds; the kernel kills the leak after about half a minute.
5. Set the speed back to 1× and press **Force Deadlock**. The graph turns red, freezes for three ticks, then recovers.
6. In Terminal, run `ps`, then `kill <pid>`. The window reports that its process ended.
7. Press `P`, then `.` a few times to move one tick at a time.
8. Press **Reset simulation** to start clean, or the power button to shut down.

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

## License

Not yet decided. Do not add a license without agreement from both owners.
