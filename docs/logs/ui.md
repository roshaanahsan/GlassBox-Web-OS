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

### 2026-12-08 — Session 11 — U-009 calculator

- **Branch:** `ui/U-009-calculator`
- **Done:** Added `src/apps/calculator/**`: a pure reducer engine with digit, decimal, operator, equals, clear, and backspace actions, a 12-digit input cap, 12-significant-digit result rounding, compact exponent formatting, division-by-zero and range errors, and a keyboard map. Added `CalculatorView` (display, expression, error alert, 18-button keypad, keyboard hint, live PCB footer with state, memory, and CPU ticks) and the `Calculator` container; wired calculator windows into `Window.tsx`. 15 tests cover arithmetic, chaining, floating-point noise, errors, keyboard equivalence, view markup, the PCB, and window integration.
- **Decisions:** Arithmetic is local UI state and the key map produces exactly the same actions as the buttons. Enter on a focused button keeps its native activation instead of also triggering equals. The footer reads `useProcess(pid)` so the live PCB is visible without kernel imports. No shared contract or config changed; the mock was injected temporarily for the visual check and reverted.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (214 passing), and `npm run build` pass. Headless Chrome at 1440×900 with the mock kernel confirmed the default keypad, the `12.5 + 3 = 15.5` result, the division-by-zero alert, and a live `WAITING · 64 MB · CPU ticks` footer.
- **Commit/PR:** PR pending; review requested from Kernel.
- **Requests handled:** Closed out merged U-008 (`1dbfc14`, PR #18).
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Review and merge U-009; then build **U-010 — File Explorer app** on `ui/U-010-file-explorer`.

### 2026-12-09 — Session 11 — U-012 X-Ray shell

- **Branch:** `ui/U-012-xray-shell`
- **Done:** Replaced `XRayPlaceholder` with `XRayPanel`, `ModeBadge`, `StatsHeader`, `XRaySection`, and pure `stats.ts` helpers; `App.tsx` now passes the runtime snapshot into the panel. Header, stats, and footer stay fixed while the section column scrolls. 10 new tests cover mode, syscall detail, CPU utilisation, deadlock status, pause/speed footer, section content/empty states, and shell integration. Reconciled the task board with merged U-008 and the in-flight U-009–U-011 branches before claiming U-012.
- **Decisions:** The panel reads only the runtime snapshot; mode never implies KERNEL without `snapshot.mode`, and blocking syscalls keep their real PID/name. CPU utilisation is cumulative busy ticks over busy plus idle ticks, with `—` before the first tick. U-013–U-017 will replace the five empty section containers; no contract or kernel change was needed.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (209 passing), and `npm run build` pass. Headless Chrome at 1440×900 with the real kernel confirmed the fixed chrome, stats, scrollable sections, USER badge, and footer status.
- **Commit/PR:** Merged as `02864ad` / PR #20 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/20); review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None; U-012 uses existing snapshot fields.
- **Blockers:** None. U-009 is in review (PR #19) and U-010/U-011 have pushed branches; do not duplicate those apps.
- **Next:** Review and merge U-012; then build **U-013 — CPU timeline** on `ui/U-013-cpu-timeline`.

### 2026-12-09 — Session 12 — U-013 CPU timeline

- **Branch:** `ui/U-013-cpu-timeline`, stacked on `ui/U-012-xray-shell` because U-012 is still open as PR #20.
- **Done:** Added `src/ui/pid-color.ts` and `CpuTimeline` plus its CSS, then replaced the CPU-timeline empty state in `XRayPanel`. The timeline renders the newest 120 slices in a fixed 30-column grid, outlines the block matching the snapshot tick, gives every block a tick/name/PID/state tooltip and accessible label, renders idle with both the idle colour and a diagonal hatch, and lists Idle plus sorted PIDs with live process names in the legend. Seven tests cover the 120 cap, current marker, legend/name mapping, empty state, idle, missing processes, and palette wrapping.
- **Decisions:** CSS grid instead of canvas keeps blocks inspectable and accessible at panel width while avoiding resize work. The legend derives from the visible window so it updates as processes appear and disappear, and falls back to `PID n` when a process has already left the snapshot. `pidColorIndex` centralises the `pid % 12` palette so U-014/U-015 can reuse it. The temporary mock-kernel wiring used for the screenshot was reverted before commit.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (216 passing), and `npm run build` pass. Headless Chrome at 1440×900 with a temporary 8× mock kernel confirmed 92/120 slices, the current-tick outline, idle hatching, and a five-process legend; `main.tsx` is back to the real kernel.
- **Commit/PR:** Merged as `687f115` / PR #21 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/21); stacked on `ui/U-012-xray-shell`, review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None; `cpuTimeline` already exists in `KernelSnapshot`.
- **Blockers:** U-012/PR #20 is still unmerged, so the U-013 PR targets the U-012 branch and must be retargeted to `main` after #20 merges.
- **Next:** Merge PR #20, retarget and merge U-013 (PR #21), then build **U-014 — Memory bar and swap panel** on `ui/U-014-memory-swap`.

### 2026-12-09 — Session 13 — U-014 memory bar and swap panel

- **Branch:** `ui/U-014-memory-swap`, stacked on `ui/U-013-cpu-timeline` because U-012/PR #20 and U-013/PR #21 are still open.
- **Done:** Added `MemoryBar` and its CSS, then replaced the paging empty state in `XRayPanel`. The panel renders exactly 16 frame cells keyed by frame index, reuses the shared PID palette, gives every cell a focusable label with PID/page/frame/load/access details, mirrors the active frame into a fixed detail line, shows a swap meter with MB and slot counts, surfaces fault/swap/fragmentation counters, labels the FIFO/LRU policy, and lists a legend plus a text summary. Nine new tests cover partial and out-of-range frames, palette mapping, keyboard labels, swap math, counters/policy, all-free memory, LRU with full swap, and stable re-renders.
- **Decisions:** A fixed detail line replaces a floating tooltip so the scrolling X-Ray body cannot clip it; focus and hover update it, and mouse leave only clears it when the frame is not focused. Swap width comes from `swapUsedMB / swapTotalMB` while the slot text comes from `swapFreeSlots`. Frame cells are keyed by index with no transitions, so allocation, fault, swap, and OOM updates do not flicker. The temporary mock-kernel wiring used for the screenshot was reverted before commit.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (225 passing), and `npm run build` pass. Headless Chrome at 1440×900 with a temporary 8× mock kernel showed 9/16 frames in the same colours as the CPU timeline, FIFO, 0/2048 MB swap, 64 MB fragmentation, and the free-frame hatch.
- **Commit/PR:** Merged as `22a0e9c` / PR #22 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/22); stacked on `ui/U-013-cpu-timeline`, review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None; every field comes from the existing `MemorySnapshot`.
- **Blockers:** PR #20 and PR #21 are unmerged, so the U-014 PR targets the U-013 branch and must be retargeted to `main` after those merge.
- **Next:** Merge #20, retarget and merge #21, retarget and merge U-014 (PR #22), then build **U-015 — Process state board** on `ui/U-015-process-states`.

### 2026-12-09 — Session 14 — merge X-Ray stack

- **Branches:** `ui/U-012-xray-shell`, `ui/U-013-cpu-timeline`, `ui/U-014-memory-swap`
- **Done:** Merged PR #20, #21, and #22 as squash commits `02864ad`, `687f115`, and `22a0e9c`. Because the branches were stacked on unmerged parents, #21 and #22 were retargeted to `main` and rebased with `--force-with-lease` before merging; all three CI runs passed. Marked U-012–U-014 `DONE`, corrected the logged merge hashes, and recorded the cleanup.
- **Decisions:** The human explicitly approved self-merging. GitHub branch protection requires one approving review and enforces it for administrators, so only the review requirement was removed for the merge window; the required status check, linear history, conversation resolution, and admin enforcement stayed active. The original review rule was restored at the end of the session.
- **Tests:** Every PR ran `npm run typecheck`, `npm run lint`, `npm test` (216 or 225 passing), and `npm run build` green. `main` contains the same trees that passed those runs.
- **Commit/PR:** Docs-only follow-up; merged at the end of Session 14.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** None.
- **Next:** Build **U-015 — Process state board** on `ui/U-015-process-states`.

### 2026-12-09 — Session 15 — U-015 process state board

- **Branch:** `ui/U-015-process-states`.
- **Done:** Added `ProcessStates` and its CSS, replaced the lifecycle empty state in `XRayPanel`, and wired an optional `onSelectProcess` callback through `App`. The board renders the five fixed states as columns, sorts each lane by PID, shows a count and empty label per column, puts every process in exactly one lane, and displays `#PID`, priority, and name plus a short wait label on each chip. The running chip adds a `▶` glyph, left accent bar, `aria-current`, and an accented column. Chips are buttons; hover/focus updates a fixed detail line with the full wait reason, CPU/wait ticks, memory, resources, and exit details, and click pins the detail and restores or focuses the owning window when one exists. Each lane scrolls independently at `max-height: 20rem`. Seven tests cover grouping/counts, column order, running emphasis, all four wait reasons, done exit details, empty states, and a full 64-process board.
- **Decisions:** Five equal columns keep all states visible at the 23rem X-Ray width; column headers stack the label above the count so neither truncates. Names use a single-line ellipsis with the full name in the accessible label and title, while short wait labels wrap at word boundaries and the fixed detail line carries the complete reason. The chip is a button so keyboard users can pin details; window focus is optional because waiting or done processes may not own a window. The temporary visual-check harness was reverted before commit; `main.tsx` is unchanged.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (232 passing), and `npm run build` pass. Headless Chrome at 1440×2200 with a temporary recovery fixture plus two waiting processes showed the five columns, counts, running glyph/bar, wrapped `needs R1`/`needs R2` reasons, a done `exit deadlock`, and the fixed detail line.
- **Commit/PR:** `44e8723` / PR #24 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/24); based on `main`, review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None; grouping uses the existing `ProcessSnapshot.state` and `waitingFor` fields.
- **Blockers:** None.
- **Next:** Build **U-016 — Kernel log** on `ui/U-016-kernel-log`.

### 2026-12-10 — Session 16 — U-016 kernel log

- **Branch:** `ui/U-016-kernel-log`, based directly on `main`; kept independent of U-015/PR #24.
- **Done:** Added `KernelLog`, its CSS, and the pure `kernel-log.ts` model, then replaced the kernel-log empty state in `XRayPanel` and passed `useEvents()` from `App`. Narrative `kernel:log` entries merge with formatted page faults/evictions, swap-in/out, OOM, deadlock detection/recovery, and failed or blocked syscalls. Rows show `t=<tick>`, a level badge, source, and a wrapping message; entries dedupe by `seq`, filter by level and source-derived category, keep only the latest 200 rows, follow new events until the reader scrolls up, and expose “Jump to latest”. Thirteen tests cover formatting, dedupe, filtering order, the 200-row cap, empty states, scroll proximity, and the rendered deadlock fixture.
- **Decisions:** Pure formatting and filtering live in `kernel-log.ts` so the component file only exports a component and the Fast Refresh lint rule stays clean, matching the `stats.ts` precedent. Categories derive from `kernel:log` sources, so the contract needs no new field. Filtering runs before the final 200-row slice; the hook retains the same 200-event window, so the DOM cap and retained history agree. The branch started on `main` rather than stacking on the U-015 review branch so both PRs can merge independently.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (238 passing), and `npm run build` pass. Headless Chrome at 880×1600 with the deadlock and memory-pressure fixtures confirmed tick/level/source rows, wrapped messages, active filters, and following state; the temporary harness was removed and `main.tsx` is unchanged.
- **Commit/PR:** `ddd129c` / PR #25 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/25); based on `main`, review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None; every payload field already exists in `KernelEventMap`.
- **Blockers:** U-015/PR #24 is still awaiting review. This entry assumes Session 15 lands first, so rebase after #24 merges to keep the log chronological.
- **Next:** Merge PR #24 (U-015) and this PR, then build **U-017 — Deadlock graph** on `ui/U-017-deadlock-graph`. U-009 is in review (PR #19) and U-010/U-011 branches are in progress; leave those apps to their owners.

### 2026-12-10 — Session 17 — U-017 deadlock graph

- **Branch:** `ui/U-017-deadlock-graph`, rebased onto `main` (`26772df`) after U-015/PR #24, K-005/PR #15, and U-016/PR #25 merged.
- **Done:** Added `DeadlockGraph`, pure `deadlock-graph.ts` helpers, and CSS, then replaced the resources empty state in `XRayPanel`. The graph uses a fixed circular layout: process circles on the outer ring, resource squares on the inner ring, solid assignment edges (resource to process), dashed request edges (process to resource), and red/thicker cycle edges. It adds a `DEADLOCK` badge, freeze countdown, cycle relation list, hover/focus detail line, legend, and a plain-language summary that doubles as the SVG title. Six tests cover neutral state, exact edge counts and cycle marking, text announcements, countdown/recovery wording, recovery neutralisation, and 64-node non-overlap with labels suppressed.
- **Decisions:** Edges are rebuilt only from `ResourceSnapshot.holders/waiters`, so the drawing cannot disagree with the snapshot; `deadlock.cycle/resources` marks the matching edges. Even process counts start on the horizontal axis so the two-process cycle forms a diamond; odd counts start at the top. Node radius shrinks to keep 64 nodes apart, labels hide above 10 participants, resource labels sit radially outward, and all labels use a surface-coloured halo so edges cannot make them illegible. The visible summary and SVG title carry the same state for screen readers. No contract, kernel, or outbox change was needed.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (264 passing), and `npm run build` pass. Headless Chrome at 320 px with the deadlock, recovery, and neutral fixtures confirmed the diamond cycle, distinct node shapes, freeze countdown, radial labels, and neutral recovery; the temporary entry harness was removed and `git diff -- src/main.tsx` is empty.
- **Commit/PR:** `80950cf` / PR #26 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/26); rebased onto `main` (`26772df`) after U-015, K-005, and U-016 merged, with review requested from Kernel.
- **Requests handled:** None.
- **Requests opened:** None; existing `resources` and `deadlock` snapshot fields are sufficient.
- **Blockers:** This PR needs one approving Kernel review; U-009/PR #19 was rebased and needs a fresh approval.
- **Next:** Build **U-018 — Time controls, policy selectors, chaos buttons** on `ui/U-018-controls` after U-017 review, or handle review fixes first.

### 2026-12-11 — Session 18 — U-009 merge and K-006 review

- **Branch:** `docs/U-009-closeout`; reviews on `ui/U-009-calculator` (PR #19) and `kernel/K-006-round-robin` (PR #27).
- **Done:** Re-reviewed U-009 at `143e792` (pure reducer/key map, errors, DONE state, live PCB footer, Window wiring), approved it, and squash-merged #19 as `2508070`; the branch auto-deleted. Told the kernel owner that main had moved, then updated #27's branch with `main` after explicit human approval because the kernel owner was unavailable. Re-reviewed the synced K-006 head `c3a4bd0` (scheduler purity/FIFO, step-5 preempt/requeue/dispatch, `schedulables()`, events, tests, K-005 DONE/K-006 REVIEW, no shared contract change) and squash-merged #27 as `428fab6`. Marked U-009 and U-017 DONE, returned U-010 and U-011 to TODO because their branches had no PRs, and queued U-018.
- **Decisions:** Merged #19 before touching #27 so main moved only once; approving both at once would have made the second PR stale and dismissed its approval. Kept the U-010/U-011 branches for a later session rather than opening two large app PRs during a review-only closeout. Neither merged PR changed `src/shared/**` or `INTERFACES.md`.
- **Tests:** On #19 head `143e792`: typecheck, lint, 279 tests, and build pass. On synced #27 head `c3a4bd0`: typecheck, lint, 294 tests, and build pass. CI was green on both exact heads.
- **Commit/PR:** #19 → `2508070`; #27 → `428fab6`; this closeout in PR #28 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/28).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** This closeout PR needs one approving review. U-010/U-011 have pushed branches but no PRs.
- **Next:** Build **U-018 — Time controls, policy selectors, chaos buttons** on `ui/U-018-controls`; confirm whether U-010/U-011 should open PRs or be rebuilt first.

### 2026-12-11 — Session 19 — U-018 simulation controls

- **Branch:** `ui/U-018-controls`, stacked on `docs/U-009-closeout` (PR #28) because #28 is still awaiting review.
- **Done:** Added `Controls`/`ControlsView`, `control-model.ts`, and CSS, then mounted the section last in the X-Ray body and passed `kernelActions` from `App`. Pause/Resume and Step reflect `snapshot.paused`; the speed slider is 0.25x–8x in 0.25 steps with a live multiplier plus the actual `delayForSpeed` delay; scheduler and page-replacement selects are controlled by the snapshot; chaos buttons mirror the kernel guards for an active leak or fork bomb, a handled deadlock, and busy R1/R2. Injections show a dismissible `role="status"` success or a `role="alert"` carrying the exact `ActionResult` message. Eighteen tests cover labels, selection, disabled reasons, feedback, guards, immediate mock switching, one-tick stepping, live chaos success/failure, and reset defaults.
- **Decisions:** Controls sit last per `ARCHITECTURE.md` 7.4 so the CPU timeline and memory panels stay above the fold, next to the kernel log and deadlock graph where chaos effects appear. No toast timer is used, so the last result persists until dismissed or the shell resets. The pure model reuses `delayForSpeed` from the runtime instead of duplicating the 500 ms formula. No shared contract or kernel file changed. The real-kernel facade still returns `NOT_IMPLEMENTED` for scheduler, policy, and chaos until K-007, K-011/K-012, and K-020; the task notes record that the mock exercises the full path now.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (312 passing), and `npm run build` pass. Headless Chrome at 1440x900 confirmed the observation panels above the fold, the controls block at the bottom of the X-Ray scroll, the two-plus-one chaos button layout, and the snapshot readout `1× · 500 ms/tick`.
- **Commit/PR:** `4d67a11` / PR #29 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/29), stacked on #28; retarget to `main` after #28 merges.
- **Requests handled:** None.
- **Requests opened:** U2K-002 (review PRs #28/#29) and U2K-003 (U-010/U-011 branch approach); every field in the controls comes from the existing `RuntimeSnapshot`, `ObserverAPI`, and `ActionResult`.
- **Blockers:** #28 must merge before this PR can be retargeted to `main`; the U-010/U-011 branches still need an open-PR-or-rebuild decision.
- **Next:** Land #28, retarget and merge U-018, then agree on U-010/U-011; U-020 is the next unblocked UI task if the apps come later.

### 2026-12-11 — Session 20 — U-020 responsive drawer and accessibility

- **Branch:** `ui/U-020-responsive-a11y`, stacked on `ui/U-018-controls` (PR #29) so the docs and X-Ray changes build on the controls work.
- **Done:** Below 1024 px the X-Ray panel is now a modal drawer: a scrim button covers the desktop, the panel gets `role="dialog"`/`aria-modal="true"`, Tab is trapped, Escape and backdrop clicks close it, and focus returns to the Taskbar toggle. Added shared `use-media-query` and `use-dialog-focus` hooks; the reset and close-confirm dialogs now take deterministic initial focus and return it to their opener, and the drawer focuses its frame rather than the close button so the tooltip does not cover the header on load. The footer running/paused readout is a `role="status"` live region. Coarse-pointer rules raise conventional controls to the 40 px token, including menu items, log filters, task-list buttons, the speed slider, "Jump to latest", and the memory-frame grid, which reflows from eight columns to `minmax(2.5rem, 1fr)`. Below 640 px, default windows use a 12 px margin and 16 px cascade. The global `prefers-reduced-motion` rule already disables all non-essential animation and transitions.
- **Decisions:** Kept the existing `max-width: 1024px` breakpoint so the CSS and the media query stay identical. The drawer can open by default on load, so closing it without a user-invoked opener leaves focus on the body; once the toggle is used, focus returns to it. The three deadlock resource nodes remain at their computed SVG size (28 px, above the 24 px WCAG 2.5.8 minimum) because they are `role="img"` inspection targets whose positions encode the graph; all conventional controls meet 40 px. Token contrast was audited rather than restyled: text 16.1:1, muted 7.8:1, subtle 4.7:1, accent 5.8:1, focus ring 10.3:1 on raised surfaces, all above AA.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (315 passing across 24 files), and `npm run build` pass. A CDP harness with exact viewport emulation measured 360/768/1024/1440: drawer widths 331/368/368 px, sidebar 368 px at 1440, `scrollWidth === innerWidth` at every width, and no horizontal overflow. Real Escape key events closed the drawer, 24 Tab presses and one Shift+Tab stayed inside, and focus returned to `BUTTON:Toggle X-Ray panel`. Under touch emulation the audit found no conventional control below 40 px; only the three graph resource nodes were smaller. Screenshots at all four widths were checked visually.
- **Commit/PR:** `9281121` / PR #30 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/30), stacked on #29; retarget to `main` after #28 and #29 merge.
- **Requests handled:** None.
- **Requests opened:** None; U2K-002 now also lists PR #30.
- **Blockers:** #28 still needs one approval; #29 and #30 are stacked behind it. The U-010/U-011 direction is still waiting on U2K-003 and the human.
- **Next:** Land #28, retarget #29 and merge, retarget #30, then start U-021 (UI tests and visual polish) unless the human prioritises U-010/U-011.

### 2026-12-12 — Session 21 — progress snapshot and resume point

- **Branch:** `ui/U-020-responsive-a11y`, still stacked on `ui/U-018-controls` (PR #29).
- **Done:** Recorded a dated project snapshot so a fresh session can resume from the repository alone. UI: 15/23 tasks merged, with U-018 and U-020 in review, so about 65% by task count (74% including the two PRs, 72% size-weighted). Kernel: 6/22 tasks merged, about 27% by count and size; K-006 is merged on `main` as `428fab6` even though `docs/tasks/kernel.md` and `docs/logs/kernel.md` still show `REVIEW`. Combined: 21/45 merged (47%), 23/45 with the two UI PRs (51%), about 50% size-weighted (S=1, M=2, L=3).
- **Decisions:** The snapshot lives in this log and the UI outbox instead of a new top-level status file, because shared docs need a contract PR and the session-start checklist already reads the task file and log. Kernel files stay untouched (read-only for UI); U2K-004 asks the kernel owner to correct the K-006 row and log and to confirm K-007 as next.
- **Tests:** Docs only. The last code head `166568b` passed typecheck, lint, 315 tests, and build, and CI was green. PR #30 is `clean` against `ui/U-018-controls`.
- **Commit/PR:** Docs commit on PR #30 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/30).
- **Requests handled:** None.
- **Requests opened:** U2K-004 (kernel board sync: mark K-006 `DONE`, update the log, confirm K-007).
- **Blockers:** #28 still needs one approval; #29 and #30 are stacked behind it. U-010/U-011 direction waits on U2K-003.
- **Next:** Land #28, retarget and merge #29, retarget and merge #30, then start **U-021 — UI tests and visual polish**. If the apps are prioritised instead, rebuild U-010/U-011 per U2K-003. U-022 cannot start until K-021.

### 2026-12-14 — Session 22 — U-010 file explorer resume

- **Branch:** `ui/U-010-file-explorer`, rebased onto `main` at `59d3891` after U-018 and U-020 landed.
- **Done:** Revived the parked U-010 branch instead of rebuilding it. Resolved the rebase conflicts so `Window.tsx` renders Calculator and File Explorer alongside Terminal and Notepad, kept the `fileRequest` path that opens a text file in a new or existing Notepad window, corrected U-018 and U-020 to `DONE` on the UI task board, and moved U-010 to `REVIEW`. File Explorer keeps its folder-tree sidebar, breadcrumb/up navigation, `readdir` entry list, inline new-file/new-folder creation, delete confirmation, `fs:*` live refresh, and empty/error/terminated states.
- **Decisions:** Preserved the existing `fileRequest` token flow so unsaved Notepad drafts still prompt before redirecting. No shared contract, kernel, or configuration change; U-010 uses only the existing filesystem/syscall and `spawnApp`/`closeApp` contracts. U-011 stays `TODO` until U-010 merges.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (324 passing across 25 files), and `npm run build` pass on the rebased head. The nine U-010 tests cover tree/list navigation, keyboard movement, create/delete, blocked non-empty folder deletion, live filesystem refresh, Notepad handoff, and terminated state. Headless Chrome at 1440×900 with a temporary mock kernel confirmed the File Explorer tree/list, breadcrumb, status bar, and live X-Ray panel; `scrollWidth` matched `innerWidth` and the temporary wiring was reverted before commit.
- **Commit/PR:** PR #44 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/44); review requested from Kernel.
- **Requests handled:** U2K-002 (closed: #28, #29, and #30 merged) and U2K-003 (closed: human chose to resume the existing U-010/U-011 branches).
- **Requests opened:** None; every field comes from the existing `filesystem` snapshot and syscall contract.
- **Blockers:** Kernel PR #32 is still `dirty` on `docs/tasks/kernel.md` and `docs/logs/kernel.md`; #33–#42 are approved and green but wait on the stack. UI work is unblocked.
- **Next:** Review and merge U-010; then build **U-011 — Task Manager app** on `ui/U-011-task-manager`.

### 2026-12-14 — Session 23 — U-010 merge closeout

- **Branch:** `docs/U-010-closeout`, from `main` at `aa4f9f4`.
- **Done:** Squash-merged PR #44 as `aa4f9f4` after typecheck, lint, 324 tests, and build passed; the remote branch auto-deleted; marked U-010 `DONE` and advanced the next task to U-011. The merged PR also closed U2K-002/U2K-003 and restored U-018/U-020 to `DONE` on the board. After the closeout merge, approved newly opened PR #43 (`K-018` in-memory file system) after reviewing its kernel-only diff.
- **Decisions:** Self-merged under the established UI window: `main` protection was lifted only for the merge and restored immediately to admin enforcement, one approving review, the strict `typecheck, lint, test, build` check, and linear history. The kernel stack stays untouched: #32 is still `dirty`; #33–#43 remain approved and queued.
- **Tests:** On PR #44 head `37f40dd`, typecheck, lint, 324 tests across 25 files, and build passed. `main` now contains the same tree at `aa4f9f4`.
- **Commit/PR:** #44 → `aa4f9f4`; this docs closeout opens as a separate PR.
- **Requests handled:** U2K-002/U2K-003 were closed in #44.
- **Requests opened:** None.
- **Blockers:** Kernel #32 still has the task/log conflict. UI has no blockers.
- **Next:** Build **U-011 — Task Manager app** on `ui/U-011-task-manager`.

### 2026-12-14 — Session 24 — U-011 task manager

- **Branch:** `ui/U-011-task-manager`, rebased onto `main` at `d2b9bcc` from the parked `659f66d`.
- **Done:** Resumed the parked Task Manager app and rebased it onto current `main`. The live PCB table shows PID, name, state, priority, requested MB plus resident/swapped pages, CPU ticks, held resources, and wait reasons for I/O, resources, child waits, and deadlocks. It sorts by PID by default, toggles stable column sorting from the headers, defaults to the Active filter so killed processes leave the list immediately (All keeps DONE rows inspectable), highlights the running row with `[CPU]`, renders an empty state, and stays scrollable with 64 processes. Kill requires confirmation through the existing `kill` syscall. Added PID 1 protection to match the Terminal and re-read the target from the live snapshot on confirmation so an already-exited process is reported instead of re-killed. Wired `task-manager` into `Window.tsx` alongside the other four apps. Seven Node tests cover sorting, guards, wait formatting, 64 rows, empty/confirmation/error/DONE states, and window wiring.
- **Decisions:** The Active filter is the default; All keeps DONE rows available for inspection. Kill is refused for PID 1, the Task Manager's own PID, and DONE processes. Every field comes from the existing `ProcessSnapshot` and the `kill` syscall; no shared contract, kernel, or configuration change. The table wrapper scrolls inside the window so wide columns and many rows never create page-level overflow.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (331 passing across 26 files), and `npm run build` pass on the rebased head.
- **Commit/PR:** `8260b45` / PR #47, squash-merged as `0c9877c`; the remote branch auto-deleted.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** Kernel stack still parked on #32; UI has no blockers.
- **Next:** Merge U-011; then build **U-019 — App-to-process lifecycle and terminated overlay** on `ui/U-019-app-lifecycle`.

### 2026-12-14 — Session 25 — U-019 app lifecycle and terminated overlay

- **Branch:** `ui/U-019-app-lifecycle`, from `main` at `1a06b62`.
- **Done:** Wired window and process lifetimes together in both directions. Launch now runs through `spawnAndOpen`, so a window is created only after `spawnApp` returns a PID; a pending-launch map drops a second click until the window exists, and the reducer focuses the existing record when `open` repeats a PID. `WindowManagerProvider`'s `onCloseProcess` hook is connected to `closeApp`: a successful kill removes the window and a failed one keeps it open while the syscall message appears in the taskbar alert. Added `useProcessLifecycle`, which applies `process:killed`, `process:exited`, and `kernel:reset` events behind a mount-seeded sequence cursor and reconciles `DONE` processes from the snapshot when their event has already left the bounded log. Reset clears windows immediately and again from the reset event. Terminal kills now show the terminated overlay with the correct user/OOM/deadlock/exit-code reason, and relaunching a dead app allocates a new PID. Marked U-019 `DONE`.
- **Decisions:** Events are the fast path and the snapshot is the fallback; both are safe to repeat because termination is keyed by PID and skips non-running windows. A PID absent from the snapshot is ignored so session-restore fixtures and already-pruned processes do not create false deaths. PID 1 remains protected by Terminal and Task Manager only; window close follows F-025 and calls `closeApp` for any PID, surfacing kernel errors instead of guessing. No shared contract, kernel, or configuration change.
- **Tests:** `npm run typecheck`, `npm run lint`, `npm test` (343 passing across 27 files), and `npm run build` pass on PR #50 head `d3caad3`. Eleven new tests cover reason mapping, first-observation skipping, sequence advance and reset rollover, snapshot reconciliation, spawn failure with no window, pending launches, and duplicate-PID opens. A headless Chrome run on a temporary mock-kernel composition verified: Terminal launch, rapid double-click of Notepad creating one window, `kill <pid>` flipping the window and taskbar to terminated with "Killed by user.", Task Manager hiding the dead process, closing the terminated window without a syscall, closing Calculator through `closeApp`, relaunching Notepad with a new PID, the fourth app showing "Process limit of 3 reached." while creating no window, and reset leaving zero windows and no alert. The temporary wiring was reverted before commit.
- **Commit/PR:** `bf30c2d` / PR #50 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/50), squash-merged as `2bfc7ae`; the remote branch was already gone, so the delete returned 422.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** Kernel stack still parked on #32's task/log conflict; UI has no blockers.
- **Next:** Build **U-021 — UI tests and visual polish** on `ui/U-021-tests-polish`.

### 2026-12-15 — Session 26 — U-021 UI tests and visual polish

- **Branch:** `ui/U-021-tests-polish`, from `main` at `07e9a5c`.
- **Done:** Added a jsdom React Testing Library harness and 28 interaction tests across five suites: window focus/minimise/maximise/close confirmation/failed close/one-window-per-app, launcher keyboard movement and reset confirmation, terminal `ps`/`kill`/history/clear, task-manager sort/filter/kill, and X-Ray pause/step/resume/speed/policies/chaos/log filters/process pinning/frame inspection. Added the shared `Toast` component and moved the taskbar launch error onto it. Added pressed states for buttons, icon buttons, launcher items, and window tasks, plus the pre-boot X-Ray loading state (`aria-busy`, "Booting" footer status, info-coloured dot). Marked U-021 `DONE`.
- **Decisions:** Interaction tests render the real `DesktopShell` against the mock runtime with clock timers that never fire, so every step is a user action and no test depends on elapsed time. Assertions use roles, accessible names, and visible text; `data-*` checks were removed from the RTL suites. The jsdom setup fails a test that logs `console.error`, and the shared `matchMedia`/measured-rect shims mirror the U-020 breakpoints. The toast stays until explicitly dismissed because a demo viewer may be reading the X-Ray panel when a syscall fails. jsdom is pinned to 26.1.0: jsdom 31 requires Node 22.22+, while `engines` and CI use Node 20. No shared contract, kernel, or production configuration change.
- **Tests:** On PR #52 head `8635994`, typecheck, lint, the full suite (371 passing across 32 files), and build passed on CI's Node 20 as well as locally on Node 24. A local Node 20.20.2 run reproduced the full 371-test pass before pushing. Headless Chrome at 1536×864 (100%) and 1366×768 at 125% zoom (1092×614 CSS pixels) confirmed the 23 rem panel, collapsed taskbar brand, and usable window workspace.
- **Commit/PR:** `a2f45b3` plus the Node 20 lock fix `8635994` / PR #52 (https://github.com/roshaanahsan/GlassBox-Web-OS/pull/52), squash-merged as `c892b13`; the remote branch was already gone, so the delete returned 422.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** U-022 and U-023 wait on K-021; the kernel stack still waits on #32's task/log conflict. UI has no actionable task until K-021 is `DONE`.
- **Next:** Build **U-022 — Real kernel integration** when K-021 lands; until then, keep the kernel stack parked and do not invent UI work.

### 2026-12-15 — Session 27 — Kernel PR stack check and U2K-006

- **Branch:** `docs/ui-request-kernel-stack-unblock` (docs only).
- **Done:** Checked all open PRs and recent comments: #32–#43 are the only open PRs; Azaz added no new PRs or comments since 2026-12-14. #32 (K-007) is `CONFLICTING` / `REVIEW_REQUIRED` against `main` because branch `kernel/K-007-priority-scheduler` still carries `57913aa`, a duplicate of the already-squashed K-006 closeout #31 (`59d3891`), producing conflicts only in `docs/logs/kernel.md` and `docs/tasks/kernel.md`. #33–#43 (K-008–K-018) are clean, green, and approved but each targets its parent kernel feature branch, not `main`, so none can advance `main`. Opened U2K-006 asking Azaz to rebase #32 onto `main` without the duplicate closeout, sync #33–#43 one at a time as parents merge, and continue K-019–K-021 so U-022 is unblocked. No kernel-owned files were touched and no kernel PRs were merged.
- **Decisions:** UI ownership rules forbid editing `docs/logs/kernel.md` and `docs/tasks/kernel.md`, so the stack stays parked with the kernel owner. UI remains at 21/23 tasks with U-021 merged and 371 tests green; U-022 and U-023 wait on K-021.
- **Tests:** Docs only; `main` was last verified green on `7bbed30` (typecheck, lint, 371 tests, build) and this docs-only PR relies on CI.
- **Commit/PR:** This docs-only PR (`docs/ui-request-kernel-stack-unblock`).
- **Requests handled:** None.
- **Requests opened:** U2K-006.
- **Blockers:** Kernel PR stack #32–#43 awaits Azaz's rebase/sync; K-019–K-021 remain pending.
- **Next:** Start **U-022 — Real kernel integration** once K-021 is `DONE`; watch for Azaz's reply on U2K-006.

### 2026-12-15 — Session 28 — K-019 PR #55 review

- **Branch:** `docs/ui-review-k019` (docs only).
- **Done:** Checked open PRs: Azaz opened #55 (K-019 syscall layer) on `kernel/K-019-syscalls`, stacked on #43 (`kernel/K-018-filesystem`). Reviewed the kernel-only diff (syscall errors/handlers/dispatch, memory grow/shrink, child-wait wake, 16 new syscall tests) and ran typecheck, lint, 484 tests across 37 files, and build locally on head `2aebac7`; all pass. Approved #55 with a note pointing to U2K-006. Re-checked the stack: #32 remains `CONFLICTING`/`REVIEW_REQUIRED` on `main` at `9b3fc5d` with green checks; #33–#43 and #55 are clean, green, and approved but target parent kernel branches, so none can merge into `main` until Azaz rebases #32 and syncs the stack. No kernel-owned files were touched and no kernel PR was merged.
- **Decisions:** Code review is independent of merge readiness; #55 is approved but cannot advance `main` while #32 is dirty and its base is #43. UI ownership still prevents resolving the conflicts in `docs/logs/kernel.md` and `docs/tasks/kernel.md`.
- **Tests:** Local gates on #55 head `2aebac7`: typecheck, lint, 484 tests across 37 files, and build all pass. This docs-only PR relies on CI on `main`.
- **Commit/PR:** This docs-only PR (`docs/ui-review-k019`).
- **Requests handled:** None (U2K-006 remains OPEN).
- **Requests opened:** None.
- **Blockers:** Kernel PR stack #32–#43 and #55 await Azaz's rebase/sync; K-019–K-021 still need to land.
- **Next:** Start **U-022 — Real kernel integration** once K-021 is `DONE`; watch for Azaz's reply on U2K-006.

### 2026-12-18 — Session 29 — Kernel PR reviews #57–#59 and K2U-005 fixture fix

- **Branch:** `docs/ui-fixture-fix-closeout` (docs only), from `main` at `a51cf8f`.
- **Done:** Fresh PR/comment sweep found no new Azaz activity since 2026-12-16, but three new stacked PRs needed review: #57 (K-020 chaos, head `43e8232`), #58 (K-021 integration/invariants, head `bdc4904`), and #59 (K-022 performance/polish, head `bb98d51`). Verified the stack tip locally (`src/kernel/**` has no wall-clock or random reads; no `src/shared/**` or UI files touched): typecheck, lint, 519 tests across 43 files, and build passed. Approved #57–#59 referencing K2U-006/K2U-007. Handled K2U-005 on `fix/ui-mock-fixture-pages`: `memory-pressure` PID 6 now requests 192 MB for its 3 pages with `internalFragmentationMB` 96; `recovery` DONE PID 6 reports 0 resident/swapped pages; added `tests/ui/mock-scenario-accounting.test.ts` covering all fixtures and updated the memory-bar expectation. PR #60 passed CI and local gates (376 tests across 33 files) and squash-merged as `a51cf8f`. Replied as U2K-007 and updated U2K-006 with review status.
- **Decisions:** Kept #57–#59 approvals independent of merge readiness; all remain stacked on parent kernel branches and #32 is still `CONFLICTING`/`REVIEW_REQUIRED` against `main` at `9b3fc5d`, so no kernel PR can enter `main` until Azaz rebases #32 and syncs the stack. Did not touch kernel-owned files. The fixture regression test lives in `tests/ui/` to avoid conflicting with K-021's `tests/contract/mock.test.ts` rewrite. U-022/U-023 stay `TODO` because K-021 is not on `main`.
- **Tests:** On #60 head `bbee6c9`: typecheck, lint, 376 tests across 33 files, build, and CI passed. On kernel stack tip `bb98d51`: typecheck, lint, 519 tests across 43 files, and build passed. This docs-only PR relies on CI.
- **Commit/PR:** #60 → `a51cf8f`; this docs closeout opens as a separate PR.
- **Requests handled:** K2U-005 (replied as U2K-007); K2U-006/K2U-007 (#57–#59 approved; U2K-006 notes updated).
- **Requests opened:** U2K-007.
- **Blockers:** #32–#43, #55, #57–#59 await Azaz rebasing #32 onto `main` and syncing the stack in order; K-021 is not yet on `main`, so U-022 stays blocked.
- **Next:** Start **U-022 — Real kernel integration** once K-021 is `DONE`; wait for Azaz's rebase/sync of #32 and re-check the stack.

### 2026-12-18 — Session 30 — K-007 PR #32 rebase review and merge

- **Branch:** `docs/ui-k007-merge` (docs only), from `main` at `da28850`.
- **Done:** Re-checked the stack after Azaz's reply: #32 was rebased onto `c6dffab` as head `3c2ce00` with the duplicate `57913aa` closeout removed, the K-007 feature and Session 8 docs preserved, and a rebase log entry added. Reviewed the kernel-only diff (priority scheduler, preemption, live switch, tests), confirmed no shared/UI files and no wall-clock/random reads in kernel code, and ran typecheck, lint, 396 tests across 34 files, and build locally; all passed and CI was green. Approved #32 and squash-merged it to `main` as `da28850` under the verified protection window; protection restored (enforce_admins, one review, strict typecheck/lint/test/build, linear history). #33 is retargeted to `main` but still `dirty` at `f70315f` with the old pre-rebase commits; waiting on Azaz's rebase onto `da28850`.
- **Decisions:** Merged #32 only after Azaz's rebase made it clean against `main`; did not touch #33's stale branch or merge a dirty PR. U-022 stays blocked until K-021 is on `main`.
- **Tests:** On #32 head `3c2ce00`: typecheck, lint, 396 tests across 34 files, build, and CI passed. This docs-only PR relies on CI.
- **Commit/PR:** #32 → `da28850`; this docs closeout opens as a separate PR.
- **Requests handled:** U2K-006 (progress: #32 landed; #33 awaits rebase).
- **Requests opened:** None.
- **Blockers:** #33–#43, #55, #57–#59 await Azaz syncing each branch onto updated `main` in order; K-021 not yet on `main`.
- **Next:** Review and merge #33 as soon as Azaz rebases it onto `da28850`, then continue down the stack; start U-022 once K-021 lands.

### 2026-12-19 — Session 31 — Kernel stack landing: K-008 to K-011

- **Branch:** `docs/ui-k008-k011-merge` (docs only), from `main` at `fb72716`. This PR is intentionally held open until the kernel stack lands so `main` stays stable for Azaz's rebases.
- **Done:** Azaz rebased and synced each kernel PR in order; UI reviewed each kernel-only diff, ran local gates, approved, and squash-merged:
  - #33 (K-008 SJF) head `6e50e8e` -> `8c91a61`; typecheck, lint, 408 tests across 35 files, build, CI.
  - #34 (K-009 stats/CPU timeline) head `396e8c9` -> `d5124ce`; 420 tests across 36 files.
  - #35 (K-010 frame allocator/paging) head `eb3dade` -> `20e4e3f`; 435 tests across 37 files.
  - #36 (K-011 page faults/FIFO) head `d9e15d4` -> `fb72716`; 447 tests across 38 files.
  - Every diff was kernel-only (no `src/shared/**`, no UI files) with no wall-clock/random reads in `src/kernel/**`; branch protection was restored after each merge.
- **Decisions:** Held this docs PR open instead of merging between kernel PRs, avoiding extra rebases for Azaz. #37 (K-012) was retargeted to `main` but remains `dirty` at `4b6be2a`; left a PR comment asking for a rebase onto `fb72716`. U-022/U-023 stay `TODO` because K-021 is not on `main`.
- **Tests:** Each merged head passed local typecheck, lint, full test suite (counts above), build, and CI before merge. This docs-only PR relies on CI.
- **Commit/PR:** #33–#36 merged; this docs PR opens separately and will merge after the stack lands.
- **Requests handled:** U2K-006 (progress: K-007–K-011 now on `main`).
- **Requests opened:** None.
- **Blockers:** #37–#43, #55, #57–#59 await Azaz rebasing each branch onto updated `main` in order; K-021 not yet on `main`.
- **Next:** Review and merge #37 once Azaz rebases it onto `fb72716`, then continue down the stack; merge this docs PR after the stack lands and start U-022 once K-021 is `DONE`.
- **Update (2026-12-19):** #37 (K-012) was rebased to `b9c9b61`, verified locally (typecheck, lint, 457 tests across 39 files, build), CI green, approved, and squash-merged as `d84ea52`. #38 (K-013) is retargeted to `main` but still `dirty` at `9376c9d`; UI left a comment asking Azaz to rebase onto `d84ea52`. U2K-006 now lists the exact remaining 10-PR order (#38–#43, #55, #57–#59) and the K-021 fixture-tolerance cleanup.

---

## 2026-12-25 — Completion session (ui)

- **Branch:** `chore/complete-v1`
- **Owner note:** Roshaan now maintains both sides (D-040).
- **Done:** U-022 and U-023 work: new visual design with day and night themes, menu bar, dock, guide, keyboard shortcuts, redrawn X-Ray panel and five apps, real-kernel desktop tests, GitHub Pages workflow, README.
- **Fixed:** Minimising a window lost its contents. X-Ray, Terminal, and Task Manager showed "CPU idle" on ticks that did work. PID 1 could not be killed (D-044). The X-Ray drawer covered small screens at start.
- **Performance:** The desktop layout no longer re-renders on every tick; only panels that show kernel data do.
- **Contract:** unchanged, v1.0.0.
- **Next:** Merge the pull request to `main`, set Pages to "GitHub Actions", run the demo on the live URL, then tag `v0.1.0-demo`.

---

## 2026-12-25 — Windows app and power controls

- Branch: `chore/complete-v1`
- Done: fullscreen Windows app (`npm run desktop:build`), power button with Shut down and Restart, shutdown and powered-off screens, fade from black on boot, native cursor and text selection in the app (D-046)
- Tests: `tests/ui/power.rtl.test.tsx`; the packaged app was driven from boot to shutdown
- Blockers: none
- Next: merge `chore/complete-v1`, then rehearse the demo with the exe

---

## 2026-12-25 — Motion, wallpaper and window controls

- Branch: `chore/complete-v1`
- Done: motion setting independent of Windows (D-047), folded-glass wallpaper that follows the pointer, window buttons moved to the top right (D-048), hover and press feedback on every control, animated maximise, restore and close, launch hop in the dock, menu bar clock
- Fixed: a dropped window slid back from its old offset, because its transform animated after a drag
- Tests: `tests/ui/motion.rtl.test.tsx`
- Next: merge `chore/complete-v1`

---

## 3. Current state

| Item | Value |
|---|---|
| Current milestone | M6 — Release; all 45 tasks implemented on `chore/complete-v1`, awaiting merge |
| Overall completion | 45/45 tasks implemented; 33/45 merged to `main` |
| Last merged UI PR | #62 — docs closeout (`fcebe8b`); fixture fix #60 (`a51cf8f`) |
| UI task in progress | U-022, U-023 in review |
| Kernel state | K-001–K-012 merged; K-013–K-022 on `chore/complete-v1` |
| PR stack | #38–#43, #55, #57–#59 are contained in `chore/complete-v1` |
| Next UI task | None — release steps only |
| Open UI requests | None |
| Known blockers | None |

Update this table at the end of every session.

---

## 4. Handoff notes

Leave the next session a single clear sentence:

> Next: merge `chore/complete-v1` to `main`, enable GitHub Pages, rehearse the demo on the live URL, and tag `v0.1.0-demo`.

If you are mid-task, say exactly where you stopped and what remains.
