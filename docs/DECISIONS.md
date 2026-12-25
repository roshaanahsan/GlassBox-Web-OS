# GlassBox Web OS — Decision Log

| Field | Value |
|---|---|
| Document ID | GBW-DEC-001 |
| Version | 1.0 |
| Status | Living document |
| Date | 2026-12-05 |
| Owner | Both owners |
| Related | `PRD.md`, `ARCHITECTURE.md`, `INTERFACES.md`, `WORKFLOW.md` |
| Purpose | Record every decision that changes scope, architecture, contracts, or process — with context and consequences. |

---

## 1. How to use this document

- One entry per decision.
- Decisions are numbered `D-001`, `D-002`, … and never renumbered.
- Status: `Accepted`, `Superseded`, `Proposed`, `Rejected`.
- A superseded decision stays in the log and links to the decision that replaced it.
- Any change to scope, architecture, or a public contract requires an entry **before** merge.
- Keep entries short: context, decision, consequences.

### Template

```markdown
## D-000 — Title

- Date: YYYY-MM-DD
- Status: Accepted
- Owners: Both / Kernel / UI
- Context: why a decision was needed
- Decision: what was decided
- Consequences: what follows, including trade-offs
- References: PR, commit, document section
```

---

## 2. Product and scope decisions

### D-001 — Build a browser-based simulated OS, not a real OS

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The course project must demonstrate OS concepts within a two-week window, with two students and no backend.
- **Decision:** Build a browser-based simulation of a small OS. Do not attempt hardware boot, binary execution, real device drivers, or real privilege levels.
- **Consequences:**
  - Everything runs in the browser as a static site.
  - “Real” means the algorithms and state transitions are real; the CPU, clock, memory, and devices are simulated.
  - The viva explanation must state this distinction clearly.
- **References:** `PRD.md` §2, §6; `OS_CONCEPTS.md` §15.

### D-002 — The five required apps are the MVP surface

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The proposal requires Terminal, Notepad, Calculator, File Explorer, and Task Manager.
- **Decision:** These five apps are P0. Additional apps are P2 and only after the demo passes.
- **Consequences:** UI effort is focused on depth of integration, not app count. Every app must be a real simulated process.
- **References:** `FEATURES.md` §3.2.

### D-003 — X-Ray is an observer, never a second source of truth

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The project’s differentiator is watching the kernel work. Hardcoded visuals would undermine the viva.
- **Decision:** Every X-Ray value must come from the kernel snapshot or event bus. The panel may format and derive, but not invent.
- **Consequences:**
  - Kernel must expose enough data in the snapshot.
  - Contract tests verify shapes.
  - Any “demo-only” visual is forbidden.
- **References:** `ARCHITECTURE.md` §6.10; `INTERFACES.md` §11, §13.

### D-004 — Ship a deterministic demo first; stretch features later

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Two weeks, two people, and a viva. Scope creep is the largest risk.
- **Decision:** The MVP is the P0 set in `FEATURES.md`. P1 is added only after the three-minute demo passes end-to-end.
- **Consequences:** No stretch feature may delay the demo. Fight scope creep with the PR checklist.
- **References:** `PRD.md` §7, §14; `FEATURES.md` §2.

### D-005 — Dark theme first

- **Date:** 2026-12-05
- **Status:** Superseded by D-041
- **Owners:** UI
- **Context:** The X-Ray visual language (glowing CPU blocks, red deadlock cycle) reads best on a dark surface, and a single theme saves time.
- **Decision:** Ship dark-only in the MVP. Design tokens must still allow a light theme later.
- **Consequences:** No theme toggle in the MVP. Contrast must still meet accessibility targets.
- **References:** `PRD.md` OQ-03; `FEATURES.md` §6.

---

## 3. Architecture decisions

### D-010 — Pure TypeScript kernel with no React

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The kernel must be testable without a browser and must not depend on UI rendering.
- **Decision:** `src/kernel/**` imports only `src/shared/**` and other kernel modules. No React, DOM, timers, or wall clock.
- **Consequences:**
  - Unit tests run in Node with Vitest.
  - The UI cannot bypass the event/snapshot boundary.
  - ESLint and review enforce the rule.
- **References:** `ARCHITECTURE.md` §4, §6.1; `AGENTS.md` §7.1.

### D-011 — Tick-driven clock owned by the runtime

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Pause, step, and speed control are core demo features. `setInterval` inside the kernel would make tests non-deterministic.
- **Decision:** The kernel exposes `tick()`. The runtime’s `ClockDriver` decides when to call it using a `setTimeout` chain. Speed changes only the delay.
- **Consequences:**
  - Step is a single `tick()` call.
  - Tests call `tick()` directly.
  - Pause/speed never change kernel logic.
- **References:** `ARCHITECTURE.md` §6.2–6.3; `INTERFACES.md` §3, §14.

### D-012 — Event bus plus snapshot, not one or the other

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Events explain *what happened*; a snapshot explains *what is*. The X-Ray needs both, and React needs a stable render model.
- **Decision:** The kernel emits a typed event stream and builds a read-only snapshot once per tick. The UI subscribes to both.
- **Consequences:**
  - Event ring buffer capped at 1000.
  - Snapshot cached between changes.
  - No hidden kernel reads from the UI.
- **References:** `ARCHITECTURE.md` §6.10; `INTERFACES.md` §11–13.

### D-013 — Single CPU, one running process

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The teaching model and the CPU timeline are clearest with one CPU. Multicore would complicate scheduling and rendering.
- **Decision:** Simulate exactly one CPU. At most one process is `RUNNING`.
- **Consequences:** The timeline has one block per tick. Invariant tests enforce the single-runner rule. Multicore is a future extension.
- **References:** `ARCHITECTURE.md` §6.4; `INTERFACES.md` §16.

### D-014 — Fixed workload profiles instead of executing app code in the kernel

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The kernel must not run arbitrary app JavaScript, and the demo must be deterministic.
- **Decision:** Each app kind has a fixed profile: priority, burst ticks, idle ticks, memory MB, memory-access interval. While running, the kernel advances the profile; user actions add syscalls.
- **Consequences:**
  - Deterministic scheduling and memory pressure.
  - Apps are not “really computing”; their windows remain interactive because the UI runs separately.
  - Profiles live in `INTERFACES.md`.
- **References:** `INTERFACES.md` §5.1; `ARCHITECTURE.md` §6.4.

### D-015 — Strategy pattern for schedulers

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Kernel
- **Context:** Three schedulers must be switchable at runtime without rewriting the process manager.
- **Decision:** A `Scheduler` interface with `pickNext`, `shouldPreempt`, and `reset`. The kernel owns the ready queue and quantum accounting; the scheduler only answers selection questions.
- **Consequences:**
  - Each algorithm is a small file.
  - Live switching is a swap of the strategy object plus an event.
  - Scheduler unit tests are trivial to write.
- **References:** `ARCHITECTURE.md` §6.5; `INTERFACES.md` §6.

### D-016 — Round Robin quantum of 4 ticks

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Kernel
- **Context:** The quantum must be long enough to see on the timeline and short enough to demonstrate rotation within a demo.
- **Decision:** `DEFAULT_QUANTUM_TICKS = 4`. It is configurable through `KernelConfig`.
- **Consequences:** At 1× speed, a full quantum takes about 2 seconds. The timeline shows clear rotation.
- **References:** `INTERFACES.md` §3, §6.

### D-017 — Priority direction: 0 is highest

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Priority comparisons are a classic source of inverted bugs and mismatched UI labels.
- **Decision:** `0` is the highest priority, `9` is the lowest. Every comparison uses “lower number wins”.
- **Consequences:** UI must label the direction. Tests must cover ties and preemption.
- **References:** `FEATURES.md` §4.1; `INTERFACES.md` §2, §5.

### D-018 — SJF is non-preemptive; do not call it SRTF

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Kernel
- **Context:** The proposal asks for SJF. Mixing SJF and SRTF would confuse the viva.
- **Decision:** Implement non-preemptive SJF. The running process continues until its burst ends or it blocks.
- **Consequences:** Document the distinction in the UI and viva guide. SRTF is a possible extension.
- **References:** `FEATURES.md` §4.1; `OS_CONCEPTS.md` Q9.

### D-019 — Paging with 16 frames of 64 MB

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Memory pressure must be visible quickly, and the frame grid must fit the X-Ray panel.
- **Decision:** `MEMORY_TOTAL_MB = 1024`, `FRAME_SIZE_MB = 64`, `FRAME_COUNT = 16`.
- **Consequences:**
  - Opening a few apps fills memory.
  - The memory bar is a readable 16-cell grid.
  - Allocation rounds up to whole frames, producing visible internal fragmentation.
- **References:** `INTERFACES.md` §3, §7.

### D-020 — Swap area of 32 slots

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Kernel
- **Context:** Swapping must be observable before OOM, but the demo must still be able to reach OOM.
- **Decision:** `SWAP_TOTAL_MB = 2048`, 32 slots of 64 MB.
- **Consequences:** The system survives moderate pressure and reaches OOM under sustained leaks. Swap usage is shown in the memory panel.
- **References:** `INTERFACES.md` §3, §7; `FEATURES.md` §4.2.

### D-021 — Global FIFO/LRU page replacement

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Kernel
- **Context:** The proposal requires both algorithms and a visible comparison.
- **Decision:** Page replacement is global across all frames, selected at runtime. FIFO uses `loadTick`; LRU uses `lastAccessTick`.
- **Consequences:** The victim may belong to another process, which is realistic and visible in the log. Per-process replacement is not modeled.
- **References:** `FEATURES.md` §3.4; `ARCHITECTURE.md` §6.6.

### D-022 — OOM kills a process, selected by policy

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** When memory and swap are exhausted, the kernel must recover deterministically and explainably.
- **Decision:** Victim order: lowest priority, then largest resident memory, then highest PID. Kill, free frames/swap/resources, retry the allocation once.
- **Consequences:** The memory manager does not kill processes itself; the kernel orchestrates. The log names the victim and reason.
- **References:** `FEATURES.md` §4.2; `ARCHITECTURE.md` §6.6.

### D-023 — Single-instance resources for exact deadlock detection

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Kernel
- **Context:** Multi-instance resources require a more general detection algorithm and complicate the graph.
- **Decision:** R1 Printer, R2 Scanner, R3 Disk, each capacity 1.
- **Consequences:** A cycle in the wait-for graph is necessary and sufficient for deadlock. Multi-instance is a stretch goal only.
- **References:** `ARCHITECTURE.md` §6.7; `OS_CONCEPTS.md` §8.

### D-024 — Deadlock recovery by victim termination, with a 3-tick freeze

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The viewer must see the cycle before it disappears.
- **Decision:** On detection, freeze process execution for 3 ticks, show the red cycle, then kill the victim (lowest priority, youngest, highest PID), release resources, wake waiters, and resume.
- **Consequences:** The freeze is visible but short. The clock keeps running. Recovery is logged.
- **References:** `FEATURES.md` §4.3; `INTERFACES.md` §8.

### D-025 — In-memory file system with simulated I/O latency

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Notepad, File Explorer, and Terminal need a shared file system; persistence is not required.
- **Decision:** In-memory tree with text files, max 64 KB. Read/write blocks the process for 2 ticks. Reset restores the seed. No `localStorage` in the MVP.
- **Consequences:** File content is not counted against simulated RAM. No disk blocks or journaling. Persistence is a stretch goal.
- **References:** `ARCHITECTURE.md` §6.8; `FEATURES.md` §4.6.

### D-026 — Syscalls return typed results; expected errors never throw

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Apps must show helpful errors without crashing the desktop.
- **Decision:** `SyscallResult` is a discriminated union: `{ ok: true, data, outcome }` or `{ ok: false, error }`. Expected error codes are enumerated.
- **Consequences:** The UI handles errors as data. Kernel invariants may still throw in development.
- **References:** `INTERFACES.md` §12; `ARCHITECTURE.md` §11.

### D-027 — Mock kernel for parallel UI development

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** UI
- **Context:** The UI cannot wait for the kernel, and the kernel cannot wait for the UI.
- **Decision:** A contract-compliant mock kernel in `src/mocks/**`, enabled by `VITE_USE_MOCK_KERNEL`, used only in development and tests.
- **Consequences:** The UI can be built against real shapes from day one. The mock must pass the same contract tests. Production uses the real kernel.
- **References:** `ARCHITECTURE.md` §7.5; `FEATURES.md` F-096.

### D-028 — Static site, GitHub Pages by default

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** The examiner must open a link with no setup, and the project must cost nothing to host.
- **Decision:** Build with Vite and deploy the static `dist/` to GitHub Pages at `/GlassBox-Web-OS/`. Vercel/Netlify remains a fallback if Pages blocks progress.
- **Consequences:** `base` must match the repo path. No backend, no secrets, no runtime environment configuration.
- **References:** `PRD.md` OQ-02; `ARCHITECTURE.md` §15.

---

## 4. Process decisions

### D-030 — One repository, two owners, one protected main

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Two people and two AI sessions must collaborate without overwriting each other.
- **Decision:** A single public repository. `main` is protected. All work lands through reviewed PRs. Short-lived branches.
- **Consequences:** No direct pushes. CI is required. The repo is the single source of truth.
- **References:** `WORKFLOW.md` §2–3, §15.

### D-031 — Folder ownership prevents most conflicts

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Two AIs editing the same files is the fastest way to lose work.
- **Decision:** Kernel Owner writes `src/kernel/**` and kernel tests; UI Owner writes `src/ui/**`, `src/apps/**`, `src/runtime/**`, `src/styles/**`, `src/mocks/**`, and UI tests. Shared files require a contract/doc PR.
- **Consequences:** Occasional duplicated effort at the boundary is accepted in exchange for predictable merges.
- **References:** `AGENTS.md` §3; `WORKFLOW.md` §2.

### D-032 — Single-writer outboxes instead of a shared chat file

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** A shared `requests.md` edited by both sides would conflict constantly and blur authorship.
- **Decision:** Two outboxes: `from-kernel.md` and `from-ui.md`. Each side writes only its own; replies go in the responder’s outbox.
- **Consequences:** Requests are durable and conflict-free. The requester marks its own request done after reading the reply.
- **References:** `WORKFLOW.md` §9.

### D-033 — Separate task files and logs per owner

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** A shared task board or log would be edited by both AIs.
- **Decision:** `tasks/kernel.md`, `tasks/ui.md`, `logs/kernel.md`, `logs/ui.md`. Each owner writes only its own.
- **Consequences:** Status is split across two files, but merges are clean and ownership is obvious.
- **References:** `WORKFLOW.md` §10–11.

### D-034 — Contracts frozen before parallel implementation

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Interface drift is the most likely integration failure.
- **Decision:** `INTERFACES.md` is frozen at v1.0.0 before feature coding. Changes require a `contract/` PR, both reviews, and a version bump.
- **Consequences:** Initial contract work is slower, but integration is predictable. The mock and real kernel share the same tests.
- **References:** `INTERFACES.md` §1, §19.

### D-035 — Documentation-first, one task per AI session

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** AI sessions lose context and tend to overbuild when given broad prompts.
- **Decision:** Write the specs first. Give each AI session exactly one task ID, the docs to read, and the folders it may touch.
- **Consequences:** Less impressive-looking output per prompt, far fewer broken merges. The human reviews each PR.
- **References:** `AGENTS.md` §5, §14; `WORKFLOW.md` §14.

### D-036 — Squash merge and delete branches

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** A readable `main` history matters for the report and the viva.
- **Decision:** Squash merge every PR; delete the branch after merge.
- **Consequences:** One commit per task on `main`. Detailed history remains in the PR.
- **References:** `WORKFLOW.md` §7.

### D-037 — CI on every PR, Node 20 LTS

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Two AIs will produce code that compiles locally but breaks the other side.
- **Decision:** GitHub Actions runs `npm ci`, typecheck, lint, test, and build on every PR. `main` requires a green PR.
- **Consequences:** CI becomes the shared referee. It must stay fast (target under 5 minutes).
- **References:** `FEATURES.md` F-092; `ARCHITECTURE.md` §15.

### D-038 — Role assignment: Roshaan UI, Azaz Kernel

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both humans
- **Context:** The workflow depends on folder ownership, but the two roles had not been assigned.
- **Decision:**
  - **Roshaan Ahsan** — Repository Owner and **UI Owner**: `src/ui/**`, `src/apps/**`, `src/runtime/**`, `src/styles/**`, `src/mocks/**`, UI tests, UI log/outbox.
  - **Azaz Haider Naqvi** — **Kernel Owner**: `src/kernel/**`, kernel and integration tests, kernel log/outbox.
  - Shared contracts, CI, root config, and shared docs are reviewed by both.
- **Consequences:**
  - Task boards and logs are now owned by a named person.
  - PRs require the other owner's review; neither owner merges their own work unreviewed.
  - Role changes require a new decision entry, not a silent edit.
- **References:** `README.md` team table; `AGENTS.md` §2–3; `WORKFLOW.md` §2.

### D-039 — One-command autopilot, PR-gated

- **Date:** 2026-12-05
- **Status:** Accepted
- **Owners:** Both
- **Context:** Both owners drive their AI with a single prompt and do not want to run Git or npm commands by hand. The manual pull/branch/test/push ritual is easy to skip, but `main` is protected and two-person review is deliberate.
- **Decision:**
  - Add `/build` (`.opencode/commands/build.md`), backed by `scripts/ai-start.ps1` and `scripts/ai-finish.ps1` and specified in `AUTOPILOT.md`.
  - One run = one task. The AI pulls `main`, picks the first eligible `TODO`, branches, builds, tests, records, pushes the branch, opens a PR, and stops.
  - The autopilot never merges, never approves its own PR, and never force-pushes.
  - Merge remains a human action after the other owner reviews.
- **Consequences:**
  - The human types one command per task and reviews the PR.
  - `main` stays protected and every change keeps a review record.
  - The scripts are Windows PowerShell because both owners use Windows; another platform needs a port.
  - A wrong role would write the wrong files, so role inference is explicit and stops when unclear.
- **References:** `docs/AUTOPILOT.md`; `.opencode/commands/build.md`; `scripts/ai-start.ps1`; `scripts/ai-finish.ps1`; `AGENTS.md` §4, §12.

---

### D-040 — Single maintainer to release

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** The kernel work is implemented and the remaining work crosses both sides.
- **Decision:** Roshaan Ahsan maintains the kernel, the UI, and shared files from this date. Supersedes the role split in D-038 for new work; authorship of existing work is unchanged.
- **Consequences:** One branch may touch both sides. Contract discipline, tests, and the pull request to `main` still apply.
- **References:** `AGENTS.md` §2

---

### D-041 — Day and night themes, day by default

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** The project is judged on a projector, where a dark-only screen reads poorly.
- **Decision:** Every colour is a token with a day and a night value. The menu bar switches them and the choice is kept in `localStorage`. Supersedes D-005.
- **Consequences:** Components never name a colour. Illustrations (icons, chip, folder, monument) carry their own pigments. The Terminal stays dark in both themes.
- **References:** `src/styles/tokens.css`; `src/ui/theme/use-theme.ts`

---

### D-042 — Menu bar and dock replace the taskbar

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** One bottom bar mixed three jobs: launching apps, switching windows, and system status.
- **Decision:** A menu bar shows the focused app, who is on the CPU, the tick, and system buttons. A dock holds the launcher and all five apps, open or not. The dock keeps the accessible name "Taskbar".
- **Consequences:** F-004 behaviour is unchanged: launcher, one entry per window, tick, X-Ray toggle, and reset are all present.
- **References:** F-004; `src/ui/desktop/MenuBar.tsx`; `src/ui/desktop/Dock.tsx`

---

### D-043 — File I/O works for a process that is off the CPU

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** A person clicks Save when they like, not when the scheduler has picked Notepad. Reads and writes were rejected unless the caller was RUNNING, so saving failed at random.
- **Decision:** `read` and `write` move data at the syscall. If the caller is READY or WAITING, the I/O latency is charged when it next runs.
- **Consequences:** No payload or type changed. The process still visibly waits for its I/O.
- **References:** `src/kernel/syscall/handlers.ts`; `chargePendingIo` in `src/kernel/kernel.ts`

---

### D-044 — PID 1 is an ordinary process

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** The apps refused to kill PID 1 as a "system process", but the real kernel gives PID 1 to the first app opened.
- **Decision:** Remove the guard from Terminal and Task Manager. An app still cannot kill itself.
- **Consequences:** The first app opened can be killed like any other.
- **References:** `src/apps/terminal/terminal-commands.ts`; `src/apps/task-manager/task-manager-model.ts`

---

### D-045 — A process alone in memory may replace its own pages

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** Eviction and OOM never touched the requester, so a memory leak on an empty desktop stopped at 16 frames without swapping or ending.
- **Decision:** Other processes' pages are still evicted first. If the requester owns every resident page, it replaces its own. If a leak cannot grow and nothing else is alive, the leak is the OOM victim.
- **Consequences:** The Memory Leak scenario always reaches swap and OOM.
- **References:** F-047, F-079; `src/kernel/memory/memory-manager.ts`

### D-046 — A Windows app beside the static site, with real power controls

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** Inside a browser tab the desktop reads as a web page, which weakens the demo.
- **Decision:** `desktop/` wraps the same static bundle in one fullscreen Electron window. A power button offers Shut down and Restart. Shutting down unmounts the desktop, which stops the clock, and then closes the app; in a browser the screen stays dark with a button to turn it on again. The app's title is "GlassBox OS".
- **Consequences:** The site still builds and deploys unchanged, with no backend. Electron is a development dependency only. The page can ask the wrapper for one thing, `powerOff`; it has no Node access. The exe files are built locally, unsigned, and not committed.
- **References:** F-001, F-007; `desktop/main.cjs`, `src/ui/desktop/{host,PowerDialog,ShutdownScreen}`

### D-047 — The Windows app has its own motion setting

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** On a PC with Windows "animation effects" switched off, GlassBox followed that setting and every transition disappeared, so the desktop looked static.
- **Decision:** The Windows app animates by default. A browser tab still follows the system setting. A menu bar button switches animations on or off in both and is remembered.
- **Consequences:** Styles must check `:root[data-motion]` and components `useReducedMotion`, never the media query directly.
- **References:** `src/ui/theme/use-reduced-motion.ts`

### D-048 — Folded-glass wallpaper and labelled window buttons on the right

- **Date:** 2026-12-25
- **Status:** Accepted
- **Owners:** Roshaan Ahsan
- **Context:** The Multan scene did not read as modern, and coloured dots on the left were hard to recognise.
- **Decision:** The wallpaper is a rendered set of folded sheets, three images per theme, that shift slightly with the pointer. Minimise, maximise, and close are buttons at the top right that always show their symbol.
- **Consequences:** The six images add about 500 KB. The pointer effect runs only on a clear desktop: behind open windows it cost frames on integrated graphics.
- **References:** `src/ui/artwork/Wallpaper.tsx`, `src/ui/windows/Window.tsx`

---

## 5. Open questions

| ID | Question | Owner | Needed by | Status |
|---|---|---|---|---|
| OQ-01 | Who is Kernel Owner and who is UI Owner? | Both humans | Before first coding task | Resolved: Roshaan UI, Azaz Kernel (D-038) |
| OQ-02 | GitHub Pages or Vercel/Netlify for the final host? | Both | M0 | Proposed: Pages (D-028) |
| OQ-03 | Dark-only or dark + light toggle? | UI | M1 | Decided: day and night (D-041) |
| OQ-04 | Add `localStorage` persistence after MVP? | Both | M5 | Open (P2) |
| OQ-05 | Add aging to priority scheduling in MVP? | Kernel | M2 | Proposed: no (P2) |
| OQ-06 | Add `spawn <app>` to the Terminal? | UI | M2 | Resolved: added |
| OQ-07 | Who is Build Owner after M0? | Both | M0 | Open |
| OQ-08 | Playwright E2E or manual checklist for the demo? | Both | M6 | Open (P2) |

When an open question is resolved, add a decision entry and update this table.

---

## 6. Rejected alternatives

| Alternative | Why rejected |
|---|---|
| Real OS in a VM / WASM | Out of scope for two weeks; not the assignment’s intent. |
| Backend with real processes | Contradicts static hosting and adds operational risk. |
| Multi-CPU simulation | Complicates scheduling and the timeline without adding viva value. |
| Multi-instance resources in MVP | General deadlock detection is harder to explain and test in the time available. |
| Redux/Zustand for kernel state | The kernel is not UI state; an external store plus snapshot is simpler and testable. |
| Web Worker in MVP | Premature; adds messaging complexity before profiling shows a need. |
| `setInterval` inside the kernel | Breaks determinism, pause/step, and tests. |
| Shared `requests.md` | Constant merge conflicts; unclear authorship. |
| Long-lived `develop` branch | Extra integration step with only two developers. |
| CSS-in-JS | CSS Modules plus tokens is simpler and matches the scaffold. |

---

## 7. Decision review

At each milestone:

1. Re-read the open questions.
2. Confirm no decision is being violated silently.
3. Supersede decisions that no longer hold instead of editing history.
4. Add new decisions discovered during implementation.
5. Mention any changed decision in the PR and the session log.

**Rule:** if code and this document disagree, stop and resolve it. Do not let the drift continue.
