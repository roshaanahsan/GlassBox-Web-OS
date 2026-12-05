# GlassBox Web OS — AI Autopilot

| Field | Value |
|---|---|
| Document ID | GBW-AUTO-001 |
| Version | 1.0 |
| Status | Active |
| Date | 2026-12-05 |
| Audience | Both owners and both AI sessions |
| Related | `AGENTS.md`, `WORKFLOW.md`, `tasks/`, `logs/`, `requests/` |
| Purpose | Let a human start a full work session with one prompt while keeping `main` protected and reviewed. |

---

## 1. The one-prompt promise

A human types **one** of these in OpenCode:

```text
/build
```

or, if the role cannot be inferred:

```text
/build ui
/build kernel
```

The AI then:

1. Checks that the working tree is clean.
2. Switches to `main` and pulls the latest changes.
3. Reads the rules and the correct task board.
4. Picks the first `TODO` task whose dependencies are `DONE`.
5. Creates a task branch.
6. Implements only that task.
7. Runs typecheck, lint, tests, and build.
8. Commits, pushes the branch, and prepares the PR.
9. Updates the task file, session log, and outbox.
10. Reports the PR link and **stops**.

The human reviews and approves the PR. The AI never merges to `main`.

---

## 2. Why the AI does not auto-merge

`main` is protected. A pull request needs one approval. This is deliberate:

- two people must agree before shared code lands,
- a broken AI change cannot silently reach the demo,
- the PR is the record of what changed and why.

**Autopilot automates the work, not the approval.** That is the safe definition of “full control.”

---

## 3. How to start

### Roshaan (UI Owner)

```text
/build
```

The AI infers the role from `git config user.name` when it contains “Roshaan”. If it cannot, it asks once.

### Azaz (Kernel Owner)

```text
/build
```

The AI infers the role from `git config user.name` when it contains “Azaz”. If it cannot, it asks once.

### Explicit role

```text
/build ui
/build kernel
```

Use this when the Git name is ambiguous, or when one person is helping the other.

### Plain English

If you type **“start building”** or **“build the next task”**, the AI must treat it as `/build` and run this protocol.

### What is installed

| File | Purpose |
|---|---|
| `.opencode/commands/build.md` | The `/build` command. It expands into this protocol. |
| `scripts/ai-start.ps1` | Safety gate, then fetch/checkout/pull. Prints `AUTOPILOT_READY` or `AUTOPILOT_BLOCKED`. |
| `scripts/ai-finish.ps1` | Runs the checks, commits, pushes the branch, prints the PR link. Never merges. |
| `docs/AUTOPILOT.md` | This protocol — the source of truth if the command and this file disagree. |

---

## 4. The exact protocol

The AI must follow these steps in order. No step is optional.

### Step 0 — Safety gate

- Run `git status --porcelain`.
- If the output is not empty, **stop**. Report the dirty files. Do not stash, reset, or discard anything without permission.
- Run `git branch --show-current`.
- If the current branch is not `main`, **stop** unless the human explicitly says to continue that branch.

### Step 1 — Sync

```powershell
git fetch origin
git checkout main
git pull --rebase origin main
```

The first action of `/build` is to run `scripts/ai-start.ps1`. If it reports `AUTOPILOT_BLOCKED`, stop and report the reason. The script never stashes, resets, or discards work.

### Step 2 — Read

Read, in this order:

1. `AGENTS.md`
2. `docs/PRD.md` (scope and demo)
3. `docs/ARCHITECTURE.md` (tick order and module boundaries)
4. `docs/INTERFACES.md` (the frozen contract)
5. `docs/tasks/<role>.md`
6. `docs/logs/<role>.md`
7. `docs/requests/from-<other>.md`

### Step 3 — Pick exactly one task

- Choose the first `TODO` task whose dependencies are `DONE`.
- Do not pick a `BLOCKED` task.
- Do not pick two tasks.
- If no task is available, stop and report why.

### Step 4 — Claim it

- Set the task to `IN_PROGRESS` and write the branch name in `docs/tasks/<role>.md`.
- Create the branch from `main`:

```powershell
git checkout -b <prefix>/<task-id>-<short-slug>
```

Prefixes: `kernel/`, `ui/`, `contract/`, `docs/`, `fix/`, `chore/`.

### Step 5 — Build

- Work only inside the owned folders.
- Do not change `src/shared/**` or `docs/INTERFACES.md` inside a feature branch.
- If a contract change is required, stop the task, open a `contract/` PR, and report it.
- Keep the change small enough to review.

### Step 6 — Test

Run, in order:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

If any command fails:

- fix it if the fix is inside the task,
- otherwise stop and report the failure,
- never delete or weaken a test to make CI green.

### Step 7 — Record

- Update `docs/tasks/<role>.md` to `REVIEW` with the branch name.
- Append a session entry to `docs/logs/<role>.md`.
- Write any request in `docs/requests/from-<role>.md`.
- Do not edit the other owner's files.

### Step 8 — Commit and push

Use a Conventional Commit:

```text
feat(kernel): add round robin scheduler
feat(ui): add cpu timeline
docs: add autopilot protocol
```

Then:

```powershell
git add -A
git commit -m "<message>"
git push -u origin HEAD
```

The finish helper is available:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/ai-finish.ps1 -Message "<message>" -TaskId "<task-id>"
```

It runs the checks, commits, pushes, and prints the PR link. If it reports `AUTOPILOT_BLOCKED`, stop.

### Step 9 — Open the PR

- Use the link printed by the finish script, or open:

```text
https://github.com/roshaanahsan/GlassBox-Web-OS/compare/main...<branch>?expand=1
```

- Fill in the PR template.
- Request review from the other owner.
- Do **not** merge.
- Do **not** approve your own PR.

### Step 10 — Stop and report

Report:

- task ID and title,
- branch name,
- commit hash,
- PR link,
- tests run and their result,
- anything the reviewer must know,
- the next task, but do not start it.

Then stop. Wait for review.

---

## 5. What “automatic” means

| Action | Automatic? |
|---|---|
| Pull latest `main` at task start | Yes, via `/build` and `ai-start.ps1` |
| Pick the next task | Yes |
| Create the branch | Yes |
| Write the code | Yes |
| Run the checks | Yes |
| Commit | Yes |
| Push the branch | Yes |
| Open the PR | Yes, with the printed link or the GitHub API if configured |
| Merge to `main` | **No — human approval required** |
| Approve the PR | **No — the other owner must approve** |

### Why not pull/push on every message?

- Pulling mid-task can overwrite or conflict with unfinished work.
- Pushing every message would push broken, partial code and spam the branch.
- The correct boundary is **one task**: pull at the start, push at the end.

This is more reliable than literal “every prompt” automation.

---

## 6. Role inference

The `/build` command tries to infer the role:

1. If an argument is provided (`ui` or `kernel`), use it.
2. Otherwise, run `git config user.name`.
3. If it contains “Roshaan”, use `ui`.
4. If it contains “Azaz”, use `kernel`.
5. Otherwise, ask once and stop.

Never guess silently. A wrong role writes the wrong files.

---

## 7. Failure handling

| Situation | AI action |
|---|---|
| Dirty working tree | Stop; list files; ask the human to commit or stash. |
| Wrong branch | Stop unless told to continue. |
| `main` is behind and rebase conflicts | Stop; report the conflict; do not force. |
| No eligible task | Stop; report the blocked dependencies. |
| Contract change needed | Stop; open a `contract/` PR; report it. |
| Test failure caused by the task | Fix it inside the task. |
| Test failure outside the task | Stop; report it; do not hide it. |
| Push rejected | Pull/rebase the branch; if still rejected, stop. |
| PR cannot be created | Print the compare URL; ask the human to click it. |
| Role unclear | Ask once; do not guess. |

---

## 8. Human responsibilities

The human only needs to:

1. Type `/build` (or “start building”).
2. Read the AI's report.
3. Open the PR link if the AI could not.
4. Review the diff.
5. Approve and merge, or request changes.
6. Tell the AI to continue with the next task.

The human does **not** need to:

- run git commands,
- pick the task,
- write the branch name,
- run the tests,
- update the logs.

---

## 9. Stopping autopilot

Say any of:

- “stop”
- “pause”
- “stop after this step”

The AI must finish the current safe step (commit or test), report exactly where it stopped, and not start another task.

If the AI is mid-edit, it should commit nothing unless the work is coherent and tests pass; otherwise it should report the uncommitted files and wait.

---

## 10. First-run checklist

Before the first autopilot session:

- [ ] The repo is cloned.
- [ ] `git config user.name` is set to your real name.
- [ ] `npm install` has run (after the scaffold exists).
- [ ] `AGENTS.md` and this file are read.
- [ ] The role is confirmed.
- [ ] `main` is clean and up to date.
- [ ] The task board has an eligible `TODO`.

---

## 11. Definition of done for an autopilot run

- [ ] Exactly one task was attempted.
- [ ] The branch is pushed.
- [ ] The PR is open.
- [ ] The task file says `REVIEW`.
- [ ] The log entry exists.
- [ ] The report includes the PR link and test results.
- [ ] `main` was not modified directly.
- [ ] No other owner's files were edited.

**Rule:** autopilot ends at the PR. A human closes the loop.
