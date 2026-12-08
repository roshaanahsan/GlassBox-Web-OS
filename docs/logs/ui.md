# UI Owner — Session Log

| Field | Value |
|---|---|
| Document ID | GBW-LOG-U-001 |
| Owner | Roshaan Ahsan (UI Owner) |
| Writer | UI Owner only |
| Reader | Both owners |
| Format | Append-only, newest at the bottom |
| Related | `tasks/ui.md`, `requests/from-ui.md`, `WORKFLOW.md` |

---

## 1. Rules

- One entry per working session.
- Keep it short: what changed, what was decided, what is next.
- Do not log every command; Git history and PRs hold the detail.
- Always include the branch and commit/PR.
- Record blockers and the request ID that unblocks you.
- Never edit or delete another owner's log.
- Archive entries older than the current milestone to `docs/logs/archive/ui-<milestone>.md` if this file exceeds ~500 lines.

### Entry template

```markdown
## YYYY-MM-DD — Session N

- Branch: ui/U-00x-short-name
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

### 2026-12-05 — Session 0 — UI baseline

- **Branch:** `main`
- **Done:** UI task board created with 23 tasks. Panel requirements checked against the snapshot fields: CPU timeline, memory frames and swap, process states, resource graph, kernel log, mode badge, stats, and controls.
- **Decisions:** Mock-first development; `useSyncExternalStore` for snapshots; split state/action contexts; window state stays in the UI; bounded DOM for log and timeline.
- **Tests:** None yet — no application code.
- **Commit/PR:** Documentation commits on `main`.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** Role assignment still to be confirmed; U-001 depends on K-001.
- **Next:** UI Owner confirms role, reviews `INTERFACES.md`, and starts **U-001 — App shell, layout, design tokens** once K-001 lands.

### 2026-12-05 — Role assignment

- **Branch:** `main`
- **Done:** Roles confirmed by both owners. **Roshaan Ahsan is UI Owner and Repository Owner**; **Azaz Haider Naqvi is Kernel Owner**. Recorded in `DECISIONS.md` D-038, `README.md`, and `WORKFLOW.md`.
- **Decisions:** UI waits for K-001's shared contracts, then builds against the mock kernel; no kernel imports.
- **Commit/PR:** Documentation commit on `main`.
- **Blockers:** U-001 depends on K-001.
- **Next:** Review K-001 when the PR opens; then start **U-001 — App shell, layout, design tokens** on `ui/U-001-shell`.

### 2026-12-05 — Session 1 — Autopilot tooling

- **Branch:** `docs/autopilot`
- **Done:** Added the `/build` command, `scripts/ai-start.ps1`, `scripts/ai-finish.ps1`, and `docs/AUTOPILOT.md`. Updated `AGENTS.md`, `README.md`, `WORKFLOW.md`, and `DECISIONS.md` (D-039) so one prompt runs sync → task → tests → branch push → PR.
- **Decisions:** Autopilot stops at the PR; merge stays a human action. Tooling is shared and reviewed but does not bump the contract version.
- **Tests:** Docs-only; no scaffold or npm checks yet.
- **Commit/PR:** Opened as the first protected-`main` PR.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None; the PR needs the other owner's approval.
- **Next:** After merge, run `/build` for **U-001 — App shell, layout, design tokens** on `ui/U-001-shell`.

### 2026-12-06 — Session 2 — U-001 app shell

- **Branch:** `ui/U-001-shell`
- **Done:** Token file and global reset; `Button`, `IconButton`, `Select`, `Badge`, `Tooltip`, and `Panel` primitives; desktop and X-Ray placeholder regions; app-level error boundary; desktop/X-Ray split with toggle and sub-1024 px drawer; 3 shell tests.
- **Decisions:** CSS Modules on top of one token source; X-Ray opens by default and becomes a drawer below 1024 px; placeholder panels describe the runtime work instead of faking kernel data; tests use `renderToStaticMarkup` because Vitest is still Node-only and RTL/jsdom are not installed.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (11 passing), and `npm run build` pass; headless Chrome at 1440×900 confirmed the layout and `/GlassBox-Web-OS/` base path.
- **Commit/PR:** `afdb674` + `002db76`; PR #4 squash-merged as `abaa8c6`.
- **Requests handled:** K2U-001, replied as `U2K-001`.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** After U-001 merges, build **U-002 — Runtime provider, clock driver, hooks** on `ui/U-002-runtime`.

### 2026-12-07 — Session 3 — U-001 review close-out

- **Branch:** `docs/U-001-done`
- **Done:** Moved the shell module to `src/styles/app-shell.module.css` after review (`002db76`); PR #4 approved and squash-merged by Kernel as `abaa8c6`; reviewed and merged the K2U-001 close-out (PR #5, `b2d8b8b`); marked U-001 `DONE`.
- **Decisions:** Left the optional `92vw`/`30rem` literals as-is; the reviewer marked them non-blocking and the review fix stayed minimal.
- **Tests:** typecheck, lint, 11 tests, and build pass on `002db76`; CI green on the merged head.
- **Commit/PR:** `002db76` / PR #4, merged as `abaa8c6`; PR #5 merged as `b2d8b8b`; this close-out PR opened after this entry.
- **Requests handled:** `K2U-001` (reply `U2K-001` merged in PR #4); reviewed Kernel PR #5.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Build **U-002 — Runtime provider, clock driver, hooks** on `ui/U-002-runtime`.

### 2026-12-07 — Session 4 — U-002 runtime, clock driver, hooks

- **Branch:** `ui/U-002-runtime`
- **Done:** Added `clock-driver.ts` (`setTimeout` chain, pause/step/speed clamp, reentrancy guard), `runtime-controller.ts` (tickable kernel + driver + observer/client proxy, runtime-owned pause/speed overlay), `kernel-provider.tsx` and split state/action contexts, and `use-kernel.ts` (`useSnapshot`, `useKernelActions`, `useEvents` with `lastSeq`, `useProcess`). `createAppRuntime` selects `real` or `mock` from `VITE_USE_MOCK_KERNEL`. 19 new tests use a manual timer and a tickable fake kernel.
- **Decisions:** The provider caches one runtime by stable factory identity, so StrictMode's double render cannot duplicate the kernel; its effect starts/stops the clock on mount/unmount, which also survives StrictMode's setup → cleanup → setup cycle. The runtime requires a facade with `boot()` and `tick()`; real-kernel integration therefore lands after K-003, while U-003's mock can satisfy it first. Tests stay Node-only (manual timers + `renderToStaticMarkup`) because jsdom/RTL are not installed and adding them would be a shared-config change.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (63 passing), and `npm run build` pass.
- **Commit/PR:** `8d3d558` + `df7cf23` / PR #8 (`feat(ui): add runtime clock driver and kernel provider`); review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None for U-002. U-004's real-kernel wiring needs K-003's `tick()` or U-003's mock.
- **Next:** After merge, build **U-003 — Mock kernel and fixtures** on `ui/U-003-mock`.

### 2026-12-07 — Session 5 — U-002 close-out and U-003 mock kernel

- **Branch:** `ui/U-003-mock`
- **Done:** Closed out U-002 after PR #8 squash-merged as `e45abb6` and marked it `DONE`. Added `src/mocks/mock-kernel.ts`, a deterministic live simulation implementing `ObserverAPI`/`KernelClient`: boot/reset, app spawning, RR/priority/SJF scheduling with quantum preemption, FIFO/LRU paging with swap and OOM, resources with deadlock detection and recovery, an in-memory file system with typed syscalls and block/complete latency, chaos injection (memory leak, fork bomb, forced deadlock), bounded event history, and snapshot/event subscriptions. Added `src/mocks/scenarios.ts` with five panel-ready fixtures: boot, five apps, memory pressure, deadlock, and recovery. Added 28 contract tests in `tests/contract/mock.test.ts`, including a reusable observer/client suite, invariant checks across every tick, live control/chaos scenarios, and module-boundary checks.
- **Decisions:** The live simulation lets control actions, syscalls, scheduling, paging, deadlock, and chaos mutate contract-shaped state instead of replaying static snapshots; the canned fixtures stay separate for panel tests. Tests remain Node-only. The exclusion test recursively scans `src/**` outside `src/mocks/**` so an accidental production import fails CI. No shared contract, config, kernel, or runtime files changed.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (91 passing), and `npm run build` pass.
- **Commit/PR:** `e92ec3f` / PR #11; review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Review and merge U-003 on `ui/U-003-mock`; then build **U-004 — Boot screen and desktop shell** on `ui/U-004-desktop`.

### 2026-12-07 — Session 6 — U-004 boot screen and desktop shell

- **Branch:** `ui/U-004-desktop`
- **Done:** Added `BootScreen.tsx` (1.5 s animated progress/log, click or Enter/Space/Escape skip, timer cleanup, live `prefers-reduced-motion` detection) with `boot-timing.ts` and `use-reduced-motion.ts`; added `Desktop.tsx` (wallpaper/grid workspace, bottom taskbar, X-Ray toggle, reset control, window-layer slot) and its CSS module. `App.tsx` now runs a `booting → desktop` state machine, composes the desktop and X-Ray in one commit, and sends Reset back to boot with the X-Ray restored. Added static-markup tests for boot, timing, shell regions, controls, and the closed X-Ray state. 97 tests pass.
- **Decisions:** The boot log shows `KERNEL_VERSION` and `CONTRACT_VERSION` from `src/shared` and contains no invented PIDs, ticks, or memory figures. The runtime provider is still not mounted: the real facade needs K-003's `tick()` before U-002's controller can start it, and U-004 depends only on U-002. The taskbar is intentionally shell-only; U-006 owns the launcher, live tick, and full reset wiring. `DesktopShell` is exported from `App.tsx` so composition is testable without driving the timer.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (97 passing), and `npm run build` pass.
- **Commit/PR:** `e40ccc1` / PR #12; review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None. Runtime integration still waits for K-003 or a dedicated wiring task.
- **Next:** Review and merge U-004 on `ui/U-004-desktop`; then build **U-005 — Window manager** on `ui/U-005-window-manager`.

### 2026-12-07 — Session 7 — U-005 window manager

- **Branch:** `ui/U-005-window-manager`
- **Done:** Added the UI-owned window layer: `window-state.ts` (open/focus/move/resize/minimise/restore/maximise/close/terminate/set-bounds/reset with workspace clamping), `WindowManagerProvider.tsx` with split state/action contexts, `WindowManager.tsx` (workspace measurement, Escape-to-cancel, z-index/focus), `Window.tsx` (title bar, PID chip, labelled controls, local transform drag, resize handle, close confirmation, terminated overlay), and `WindowTaskList.tsx` (minimal taskbar switcher so minimised windows stay reachable). `DesktopShell` now mounts the provider and layer, hides the watermark when windows are open, and passes the window switcher to the taskbar. 16 reducer/static-markup tests cover stacking, focus, clamping, minimise/restore, maximise geometry, close confirmation, termination, shrink re-clamping, and reset.
- **Decisions:** Drag and resize previews stay local to the window and commit one geometry update on pointer up, so pointer moves never re-render the desktop. The reducer owns geometry/focus/z-index; the PCB still owns none of it. Kernel close wiring is an optional `onCloseProcess(window)` hook so U-019 can call `client.closeApp(pid)` without importing the kernel here. U-005 includes only the taskbar switcher its acceptance criteria require; U-006 still owns the launcher, live tick, and full reset controls. Tests stay Node-only with the reducer plus `renderToStaticMarkup`; no jsdom/RTL or shared-config change. Runtime integration remains intentionally unmounted.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (123 passing), and `npm run build` pass. Headless Chrome at 1440×900 confirmed the cascaded windows, focused outline, taskbar chips, and X-Ray layout.
- **Commit/PR:** `714784d` / PR #14 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/14); review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Review and merge U-005; then build **U-006 — Taskbar, launcher, reset** on `ui/U-006-taskbar-launcher`.

### 2026-12-08 — Session 8 — U-006 taskbar, launcher, reset

- **Branch:** `ui/U-006-taskbar-launcher`
- **Done:** Added `Taskbar.tsx` (brand, launcher, one window button per open window, live tick, X-Ray toggle, reset confirmation, launch-error alert) and `AppLauncher.tsx` (five-app menu, focus-first-item on open, arrow/Home/End/Escape/Tab keys, trigger focus restore). `Desktop.tsx` now renders the taskbar component instead of its shell-only footer. `App.tsx` mounts `KernelProvider` inside the desktop phase, reads `snapshot.kernel.tick`, spawns through `client.spawnApp`, focuses or restores an existing app window instead of duplicating it, and calls `kernel.reset()` before returning to boot. `WindowTaskList.tsx` now labels and marks running, minimised, and terminated windows distinctly. Added `launch-app.ts` for deterministic launch planning. 13 new taskbar/launcher tests plus updated shell and window-manager fixtures.
- **Decisions:** The production composition root in `main.tsx` injects only the real kernel facade. The mock is injected by UI tests because the contract test forbids production source from importing `src/mocks/**`; the mock therefore stays out of the deployed bundle while every new interaction is tested against contract-compliant shapes. Reset calls the kernel first, then the phase switch unmounts both providers, which stops the clock and clears window state. Labels never rely on colour alone: minimised buttons say “Restore …” and terminated buttons strike the title and say “Show terminated …”. The existing Node-only test strategy is unchanged; no shared contract or config files were touched.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (165 passing), and `npm run build` pass. Headless Chrome at 1440×900 confirmed the full taskbar, live tick, launcher trigger, X-Ray layout, and watermark.
- **Commit/PR:** PR #16 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/16); review requested from Kernel.
- **Requests handled:** Closed out merged U-005 (`3a831f8`, PR #14) in the task board.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Review and merge U-006; then build **U-007 — Terminal app** on `ui/U-007-terminal`.

### 2026-12-08 — Session 9 — U-007 terminal

- **Branch:** `ui/U-007-terminal`
- **Done:** Added `src/apps/terminal/**`: command engine (`help`, `ps`, `kill <pid>`, `ls [path]`, `cat <path>`, `clear`), tokenizer, `/home`-relative path resolution, scrollback model with trailing-newline handling and a 500-line cap, command history (100 entries, ArrowUp/Down with draft restore), and `TerminalView`/`Terminal`. `ps` renders a semantic table; `kill` validates missing, invalid, self, and PID 1 targets; `cat` uses open/read/close and reports readable filesystem errors. Wired the app into `Window.tsx` so terminal windows render the live app; other apps keep the placeholder. 17 tests cover commands, errors, limits, history, and markup.
- **Decisions:** Commands remain pure request/response over `client.syscall`; the terminal never touches kernel internals. PID 1 and the terminal's own PID are protected in the UI. History and scrollback caps live in the model as constants. The production composition root still selects only the real kernel; the mock was injected temporarily for a visual check and the change was reverted.
- **Tests:** typecheck, lint, 182 tests, and build pass. Headless Chrome at 1440×900 with the mock kernel confirmed `ps`, `ls`, `cat`, error colours, help, prompt, table layout, live tick, and the taskbar.
- **Commit/PR:** `7b15318` / PR #17 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/17); review requested from Kernel.
- **Requests handled:** Closed out merged U-006 (`11037d9`, PR #16).
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Review and merge U-007; then build **U-008 — Notepad app** on `ui/U-008-notepad`.

### 2026-12-08 — Session 10 — U-008 notepad

- **Branch:** `ui/U-008-notepad`
- **Done:** Added `src/apps/notepad/**`: syscall helpers for open/read/close, open/write/stat save, and sorted `readdir` listings; `NotepadView` (path, dirty badge, Open/Save, error alert, discard confirmation, editor with Ctrl/Cmd+S, process-state footer, open dialog with folder navigation) and the `Notepad` container (load on path change, dirty tracking, save with 64 KB pre-check, `initialPath` prop defaulting to `/home/readme.txt`). Wired notepad windows into `Window.tsx`. The mock `open(path, "w")` now truncates the file body so saves replace content instead of appending. 17 tests cover file access, I/O wait wake-up, path helpers, dirty/save/limit behaviour, open-dialog markup, and terminated state.
- **Decisions:** The draft is UI state; every load and save goes through `client.syscall`. `modifiedAtTick` comes from `stat` after write. Oversized drafts are rejected before `open` so a failed save never truncates the file. Status derives I/O blocking from `ProcessSnapshot.waitingFor`; save is disabled while blocked or clean. File Explorer will pass a path through `initialPath` in U-010. Tests stay Node-only; the mock was injected temporarily for the visual check and reverted.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (199 passing), and `npm run build` pass. Headless Chrome at 1440×900 with the mock kernel confirmed the default file, dirty badge, save state, open dialog, and X-Ray layout.
- **Commit/PR:** `0461535` / PR #18 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/18); review requested from Kernel.
- **Requests handled:** Closed out merged U-007 (`7b15318`, PR #17).
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Review and merge U-008; then build **U-009 — Calculator app** on `ui/U-009-calculator`.

### 2026-12-08 — Session 12 — U-010 file explorer

- **Branch:** `ui/U-010-file-explorer`
- **Done:** Added `src/apps/files/**` (`files-model.ts`, `FileExplorer.tsx`, `files.module.css`) with a hierarchical folder-tree sidebar from `snapshot.kernel.filesystem`, breadcrumb navigation and `Up`, `readdir`-backed entry list with mouse and arrow/Backspace keyboard navigation, inline new-file (`stat` guard + `open("w")` + `close`) and new-folder (`mkdir`) creation, inline delete confirmation (`unlink`), live refresh on `fs:*` and `kernel:reset` events, and empty/error/terminated states. Added `OpenFileContext` (`src/ui/windows/open-file-context.ts`) and `WindowRecord.fileRequest` + `setFileRequest` so opening a text file launches or focuses/restores Notepad with that path (including live `fs:*` refresh for Notepad's open dialog). Wired File Explorer into `Window.tsx` and added 9 tests in `tests/ui/files.test.tsx`.
- **Decisions:** `createTextFile` checks `stat` before `open(..., "w")` so an existing file is never truncated. Reused `WindowRecord.fileRequest` with a monotonic token so clicking a file in File Explorer opens a new Notepad window or redirects an already-open Notepad window (preserving its unsaved-changes confirmation). Left `U-009` as `REVIEW` on `ui/U-009-calculator` because it has not merged into `main` yet.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (208 passing across 15 files), and `npm run build` pass.
- **Commit/PR:** PR pending; review requested from Kernel.
- **Requests handled:** Closed out merged U-008 (`1dbfc14`, PR #18).
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Review and merge U-009 (`ui/U-009-calculator`) and U-010 (`ui/U-010-file-explorer`); then build **U-011 — Task Manager app** on `ui/U-011-task-manager`.

---

## 3. Current state

| Item | Value |
|---|---|
| Current milestone | M2 — Apps |
| UI task in progress | U-010 — `REVIEW` on `ui/U-010-file-explorer` (U-009 `REVIEW` on `ui/U-009-calculator`) |
| Last merged UI PR | #18 — U-008 (`1dbfc14`) |
| Next UI task | U-011 |
| Open UI requests | none |
| Known blockers | none |

Update this table at the end of every session.

---

## 4. Handoff notes

Leave the next session a single clear sentence:

> Next: review and merge U-009 (`ui/U-009-calculator`) and U-010 (`ui/U-010-file-explorer`), plus Kernel's PR #15 (`kernel/K-005-workload`); then build U-011 Task Manager on `ui/U-011-task-manager`.

If you are mid-task, say exactly where you stopped and what remains.
