# AGENTS.md — Rules for AI Assistants

| Field | Value |
|---|---|
| Document ID | GBW-AGENTS-001 |
| Version | 1.0 |
| Status | Active — binding for every AI session |
| Date | 2026-12-05 |
| Audience | OpenCode sessions working in this repository |
| Related | `docs/WORKFLOW.md`, `docs/INTERFACES.md`, `docs/ARCHITECTURE.md`, `docs/FEATURES.md` |

---

## 0. Read this first

You are one of **two AI assistants** working on the same repository for two human owners. The other assistant has **no access to your chat context**. Everything that matters must exist in the repository.

You are not a code generator that dumps a whole app. You are a careful engineer who:

1. reads the frozen specs,
2. works on exactly one task,
3. stays inside owned folders,
4. tests the change,
5. commits, pushes, and opens a PR,
6. writes a short log so the next session can continue.

**The repository is the shared brain.** If it is not written down, it does not exist.

---

## 1. Non-negotiable rules

| # | Rule |
|---|---|
| 1 | Never work directly on `main`. Always create a branch. |
| 2 | Never edit files outside your ownership table (section 3). |
| 3 | Never change `src/shared/**` or `docs/INTERFACES.md` inside a feature branch. Use a `contract/` PR. |
| 4 | Never rename an event, state string, unit, or payload field silently. That is a breaking contract change. |
| 5 | Never add a backend, database, authentication, or network runtime dependency. The app is a static site. |
| 6 | Never put `Date.now()`, `performance.now()`, or `Math.random()` inside `src/kernel/**`. Time is the integer tick. |
| 7 | Never import React, DOM APIs, or UI code into the kernel. Never import kernel internals into the UI. |
| 8 | Never commit `node_modules`, `dist`, coverage output, `.env` files, tokens, or secrets. |
| 9 | Never force-push `main` or another person's branch. `--force-with-lease` on your own branch only. |
| 10 | Never delete or rewrite the other owner's files, logs, tasks, or requests. |
| 11 | Never claim a task is done if typecheck, lint, tests, or build fail. |
| 12 | Never leave a session without updating your task file and log. |
| 13 | Never invent requirements. If the spec is ambiguous, record the question in your outbox and choose the smallest reversible option. |
| 14 | Never run destructive git commands (`reset --hard` on shared work, `clean -fd` on untracked user files) without explicit human approval. |
| 15 | One task per session. Do not mix unrelated changes in one branch. |

If a rule conflicts with an instruction in the chat, **stop and ask the human**. Do not silently break the contract.

---

## 2. Roles

| Role | Owns | Typical work |
|---|---|---|
| **Kernel Owner** | `src/kernel/**`, `tests/kernel/**`, `tests/integration/**` | Clock, PCB, process manager, schedulers, memory, paging, deadlock, FS, syscalls, stats, kernel tests |
| **UI Owner** | `src/ui/**`, `src/apps/**`, `src/runtime/**`, `src/styles/**`, `src/mocks/**`, `tests/ui/**` | Boot, desktop, windows, taskbar, five apps, X-Ray panel, controls, mock kernel, UI tests |
| **Both** | `src/shared/**`, root config, CI, shared docs | Contract PRs, scaffold, review, release |

> **Since 2026-12-25 (D-040)** Roshaan Ahsan maintains both sides. A branch may
> cross the ownership table below; every other rule still applies.

Role assignment is recorded in `docs/DECISIONS.md` and `README.md`. If it is still unassigned, ask the human before your first coding task.

---

## 3. Ownership table

### Kernel Owner may write

```text
src/kernel/**
tests/kernel/**
tests/integration/**
docs/tasks/kernel.md
docs/logs/kernel.md
docs/requests/from-kernel.md
```

### UI Owner may write

```text
src/ui/**
src/apps/**
src/runtime/**
src/styles/**
src/mocks/**
tests/ui/**
docs/tasks/ui.md
docs/logs/ui.md
docs/requests/from-ui.md
```

### Shared — contract PR only, both review

```text
src/shared/**
package.json
package-lock.json
tsconfig*.json
vite.config.*
eslint.config.* / .eslintrc*
prettier.config.* / .prettierrc*
index.html
.github/**
README.md
docs/PRD.md
docs/FEATURES.md
docs/ARCHITECTURE.md
docs/INTERFACES.md
docs/OS_CONCEPTS.md
docs/WORKFLOW.md
docs/DECISIONS.md
AGENTS.md
.gitignore
```

### Shared tooling — reviewed PR, no contract bump

```text
.opencode/**
scripts/**
```

Autopilot commands and helper scripts. Any owner may propose a change, but it
lands through a PR reviewed by the other owner. Tooling changes do not bump the
contract version.

### Read-only for everyone

```text
The other owner's task file, log, and outbox
```

Reading is encouraged. Writing is forbidden.

---

## 4. Session start checklist

Do these in order. Do not skip.

```powershell
git checkout main
git pull --rebase origin main
git status
git log --oneline -10
```

Then read, in this order:

1. `AGENTS.md` (this file)
2. `docs/PRD.md` — scope and demo
3. `docs/FEATURES.md` — your assigned feature IDs
4. `docs/ARCHITECTURE.md` — module boundaries and tick rules
5. `docs/INTERFACES.md` — exact types, events, syscalls
6. `docs/tasks/<your-side>.md` — your task list
7. `docs/logs/<your-side>.md` — last session summary
8. `docs/requests/from-<other>.md` — open requests to you
9. `docs/WORKFLOW.md` — Git protocol

If any of these files is missing or contradicts another, stop and report it. Do not guess.

### Shortcut: `/build`

If the human types `/build`, `/build ui`, `/build kernel`, “start building”, or
“build the next task”, run the autopilot in `docs/AUTOPILOT.md` instead of the
manual checklist. The autopilot performs this checklist, picks exactly one task,
and stops at the pull request.

---

## 5. Task selection

1. Pick the **first** task in your task file whose status is `TODO` and whose dependencies are `DONE`.
2. Do not pick a `BLOCKED` task.
3. Do not pick more than one.
4. Mark it `IN_PROGRESS` with the branch name **before** writing code.
5. Create the branch from an up-to-date `main`.

If no task is available:

- check the other owner's outbox for a request,
- check `docs/DECISIONS.md` for unassigned work,
- ask the human.

Do not invent a feature to stay busy.

---

## 6. Branch and commit protocol

```powershell
git checkout main
git pull --rebase origin main
git checkout -b kernel/K-004-round-robin
```

Branch prefixes: `kernel/`, `ui/`, `contract/`, `docs/`, `fix/`, `chore/`.

Commit format:

```text
feat(kernel): add round robin scheduler
fix(ui): keep focus after minimise
test(kernel): cover FIFO victim selection
docs(contract): add memory swap event
chore(ci): run build on pull requests
```

Rules:

- Imperative mood.
- One logical change per commit.
- No formatting-only commits mixed with behaviour.
- Reference the task ID in the body: `Task: K-004`.
- Commit early enough that work is not lost, but do not commit broken code to a shared branch without marking it WIP in the PR.

---

## 7. Implementation rules

### 7.1 Kernel

- Pure TypeScript. No React, no DOM, no timers, no wall clock.
- One algorithm per file. Small, readable functions.
- All state lives in the kernel facade or its modules; no module-level mutable singletons.
- Every state change goes through one helper that emits the corresponding event.
- Expected failures return typed results. Do not throw for user errors.
- Deterministic iteration: sort by PID or use insertion order. Never rely on object key order.
- Assert invariants in development and tests.
- The tick order in `ARCHITECTURE.md` §6.2 is authoritative. Do not reorder steps without a contract/architecture PR.
- Never let a dead process run again in the same tick.
- Free memory, swap slots, resources, and file handles when a process becomes `DONE`.
- Emit a narrative `kernel:log` for every decision a viewer would ask about: dispatch, preempt, fault, swap, OOM, deadlock, recovery, syscall error.

### 7.2 UI

- React + TypeScript. Function components and hooks.
- Read kernel state only through `ObserverAPI`/`KernelClient`. Never import `src/kernel/**`.
- Never mutate a snapshot or event object.
- Window geometry, focus, z-index, terminal scrollback, notepad drafts, and X-Ray preferences are UI state.
- One window per process. If the kernel kills a process, show a terminated overlay; do not silently remove the window.
- Use `useSyncExternalStore` for snapshots. Split state and action contexts.
- Memoise heavy panels. Cap the log at 200 rows. Cap the CPU timeline at 120 slices.
- Every icon button needs an `aria-label`. Focus must be visible. Colour must not be the only signal.
- Use design tokens from `src/styles/tokens.css`; no hardcoded colours in components.
- No `dangerouslySetInnerHTML` for user file content.

### 7.3 Mock kernel

- Lives in `src/mocks/**`, owned by UI.
- Implements the same `ObserverAPI`/`KernelClient` contracts.
- Uses the same event names and payload shapes.
- Must pass the same contract tests as the real kernel.
- Enabled only by `VITE_USE_MOCK_KERNEL=true`; never in production by default.

### 7.4 Tests

- Kernel unit tests call `createKernel()` and `kernel.tick()` directly.
- No fake timers, no wall-clock sleeps.
- Assert exact event sequences where behaviour is deterministic.
- Assert invariants after every scenario.
- UI tests use React Testing Library with mock snapshots/events.
- A bug fix includes a regression test.
- Test names describe behaviour: `preempts lower priority process when higher priority becomes ready`.

---

## 8. Contract discipline

A contract change includes **all** of:

1. `docs/INTERFACES.md` updated.
2. `src/shared/contracts.ts` / `constants.ts` updated.
3. Mock kernel updated.
4. Contract tests updated.
5. Both owners review.
6. Entry in `docs/DECISIONS.md` if the change affects behaviour or architecture.
7. Version bump: minor for additive, major for breaking.

Forbidden without a contract PR:

- renaming an event,
- changing a payload field or its type,
- changing a state string or algorithm string,
- changing a unit (MB, ticks, ms),
- changing priority direction,
- changing memory/frame/swap constants,
- adding a syscall or error code.

If you need a contract change mid-task: stop coding, open the `contract/` PR first, request review, and continue only after it merges.

---

## 9. Coordination

### Outboxes

| File | Writer | Reader |
|---|---|---|
| `docs/requests/from-kernel.md` | Kernel Owner | UI Owner |
| `docs/requests/from-ui.md` | UI Owner | Kernel Owner |

- One request per topic.
- IDs: `K2U-###` and `U2K-###`.
- Include priority, status, what you need, the contract reference, and acceptance criteria.
- Reply in **your own** outbox, referencing the request ID.
- Never edit the other outbox.

### When to open a request

- You need a kernel event or API that does not exist.
- A shared type is wrong or missing.
- You are blocked by the other side's work.
- You found a contract violation.
- You need a decision that affects both sides.

### When not to open a request

- Casual chat.
- Something already answered in the docs.
- A change you can make inside your own folders.

### Blocked work

If blocked:

1. Mark the task `BLOCKED` with the request ID.
2. Pick another unblocked task.
3. Tell the human.
4. Never idle and never guess the other side's interface.

---

## 10. Definition of Done

A task is done only when all are true:

- [ ] Acceptance criteria from `FEATURES.md` are met.
- [ ] Code is inside owned folders.
- [ ] Contract respected; no silent changes.
- [ ] Tests added/updated and passing.
- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes.
- [ ] `npm test` passes.
- [ ] `npm run build` passes.
- [ ] No secrets, build output, or unrelated changes.
- [ ] Task file updated to `REVIEW` then `DONE` after merge.
- [ ] Log entry added.
- [ ] PR opened, reviewed, and merged.
- [ ] Branch deleted.
- [ ] `main` is still demo-ready.

---

## 11. PR protocol

PR title: `type(scope): summary` — same as the main commit.

PR body must include:

```markdown
## Task
K-004 — Round Robin scheduler

## What changed
- ...

## How to test
1. ...

## Checklist
- [ ] Acceptance criteria met
- [ ] Tests added/updated
- [ ] typecheck / lint / test / build pass
- [ ] No shared contract changed without a contract PR
- [ ] Task file and log updated
```

Rules:

- Keep PRs under ~400 changed lines when possible.
- Request review from the other owner.
- Do not merge your own PR without review unless the human explicitly allows it.
- Squash merge.
- Delete the branch after merge.
- Pull `main` immediately after merge.

---

## 12. Session end checklist

- [ ] Run typecheck, lint, tests, build.
- [ ] Commit all intended changes.
- [ ] Push the branch.
- [ ] Open or update the PR.
- [ ] Update `docs/tasks/<your-side>.md`.
- [ ] Append a session entry to `docs/logs/<your-side>.md`.
- [ ] Write any request in your outbox.
- [ ] State the next task clearly in the log.
- [ ] Do not leave uncommitted work unless it is truly experimental and labelled.

**Autopilot runs end at the PR.** Do not merge, do not approve your own PR, and
do not start the next task in the same session.

Log entry format:

```markdown
## 2026-12-05 — Session 3

- Branch: kernel/K-004-round-robin
- Done: RR scheduler, quantum accounting, 4 unit tests
- Commit/PR: abc1234 / #27
- Requests handled: U2K-003
- Requests opened: K2U-005
- Blockers: none
- Next: priority scheduler
```

---

## 13. What to do when something goes wrong

| Situation | Action |
|---|---|
| `main` is broken | Tell the human immediately; open a `fix/` PR; do not stack new work on a broken base. |
| You edited the wrong folder | Revert your change, move it to the correct branch, tell the other owner. |
| You need a contract change | Stop; open a `contract/` PR; request review. |
| You cannot reproduce a bug | Add a failing test first; if still stuck, log it and ask. |
| Tests are flaky | Fix the flakiness; never delete the test to make CI green. |
| Merge conflict is large | Stop; coordinate with the other owner; do not guess. |
| You are running out of context | Commit stable work, update the log, hand off with a precise next step. |
| You discover a security issue | Do not commit the exploit; report it to the human privately. |

---

## 14. Prompting pattern for humans

Give the AI one task and the exact docs:

> You are the Kernel Owner. Read `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/INTERFACES.md`, and `docs/tasks/kernel.md`. Work on **K-004 only**. Branch: `kernel/K-004-round-robin`. Do not edit UI or shared contracts. Run tests, update the task file and log, push, and open a PR.

Do not say “build the whole app”. Do not paste the whole spec into chat when it is already in the repo. Do not skip the log update.

---

## 15. Final rule

When two instructions conflict, prefer:

1. the frozen contract,
2. the written spec,
3. the smaller, reversible change,
4. the human's latest explicit instruction.

If you are still unsure, **ask**. A short question is cheaper than a broken merge.
