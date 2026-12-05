# GlassBox Web OS — Team Workflow

| Field | Value |
|---|---|
| Document ID | GBW-WORKFLOW-001 |
| Version | 1.0 |
| Status | Active |
| Date | 2026-12-05 |
| Audience | Both human owners and both AI assistants |
| Related | `AGENTS.md`, `INTERFACES.md`, `ARCHITECTURE.md`, `tasks/`, `logs/`, `requests/` |
| Purpose | Define how two people and two AI assistants work on one repository without overwriting each other. |

---

## 1. The model in one paragraph

There is **one repository**, **one protected `main` branch**, and **two owners**. Each owner works in their own clone, on a short-lived branch, inside their own folders. Work reaches `main` only through a pull request. The two AI sessions do not share context, so the repository is the shared memory: specs, interfaces, task files, logs, and request outboxes. Synchronisation happens at task boundaries: pull before starting, push after finishing.

---

## 2. Roles and ownership

| Role | Responsibility | Default person |
|---|---|---|
| Repository Owner | GitHub settings, branch protection, final release | Roshaan Ahsan |
| Kernel Owner | `src/kernel/**`, kernel tests, scheduler/memory/deadlock/syscall/FS logic | Azaz Haider Naqvi |
| UI Owner | `src/ui/**`, `src/apps/**`, `src/runtime/**`, `src/styles/**`, UI tests | Roshaan Ahsan |
| Build Owner | Scaffold, `package.json`, CI, deployment | Kernel Owner for M0, then shared |
| Contract Owner | Keeps `src/shared/**` and `INTERFACES.md` in sync | Both review; one merge at a time |

### File ownership

| Path | Writer | Reader |
|---|---|---|
| `src/kernel/**` | Kernel Owner | UI Owner may read |
| `src/ui/**`, `src/apps/**`, `src/runtime/**` | UI Owner | Kernel Owner may read |
| `src/shared/**` | Contract PR only | Both |
| `.opencode/**`, `scripts/**` | Shared tooling — reviewed PR | Both |
| `docs/tasks/kernel.md` | Kernel Owner | UI Owner may read |
| `docs/tasks/ui.md` | UI Owner | Kernel Owner may read |
| `docs/logs/kernel.md` | Kernel Owner | Anyone |
| `docs/logs/ui.md` | UI Owner | Anyone |
| `docs/requests/from-kernel.md` | Kernel Owner | UI Owner reads and replies in its own outbox |
| `docs/requests/from-ui.md` | UI Owner | Kernel Owner reads and replies in its own outbox |
| PRD/ARCHITECTURE/INTERFACES/OS_CONCEPTS | Shared docs | Changes via dedicated PR |
| `package.json`, lockfile, CI | Build Owner / shared | Announce before merge |

**Rule:** reading another owner’s files is allowed and encouraged. **Writing** them is not, except for a coordinated contract/doc PR.

---

## 3. One-time setup

### Both owners

```powershell
git clone https://github.com/roshaanahsan/GlassBox-Web-OS.git
cd GlassBox-Web-OS
git config --global user.name "Your Name"
git config --global user.email "your-github-email@example.com"
git config --global pull.rebase true
```

Once the app scaffold exists:

```powershell
npm install
npm run dev
```

### Repository settings

- `main` is protected.
- Direct pushes to `main` are disabled.
- A PR requires at least one review and green CI.
- Squash merge is the default.
- Branches are deleted after merge.

### First read order

1. `README.md`
2. `docs/PRD.md`
3. `docs/FEATURES.md`
4. `docs/ARCHITECTURE.md`
5. `docs/INTERFACES.md`
6. `docs/OS_CONCEPTS.md`
7. `AGENTS.md` (AI sessions)
8. Your own task file and log

---

## 4. Branch model

`main` is always demo-ready. Never commit directly to it.

### Branch naming

| Prefix | Use | Example |
|---|---|---|
| `kernel/` | Kernel task | `kernel/K-004-round-robin` |
| `ui/` | UI task | `ui/U-012-cpu-timeline` |
| `contract/` | Shared contract change | `contract/memory-swap-event` |
| `docs/` | Documentation change | `docs/workflow` |
| `fix/` | Bug fix | `fix/quantum-off-by-one` |
| `chore/` | Tooling, CI, dependencies | `chore/ci-node20` |

Include the task ID when one exists. Keep names lowercase with hyphens.

### Branch lifetime

- One task per branch.
- Aim to merge within one working session or one day.
- If a branch lives longer than two days, split the remaining work or merge what is stable.
- Never let important requests or logs sit only on an unmerged branch.

---

## 5. Daily workflow

### Start of a session

```powershell
git checkout main
git pull --rebase origin main
git status
```

1. Read `docs/tasks/<your-side>.md`.
2. Read the other side’s outbox (`docs/requests/from-<other>.md`).
3. Read the latest entries in your own log.
4. Check `git log --oneline -10` for recent changes.
5. Pick exactly one task and mark it `IN_PROGRESS` in your task file.

**Shortcut:** typing `/build` runs this whole section and stops at the PR. See [`AUTOPILOT.md`](AUTOPILOT.md).

### Create the branch

```powershell
git checkout -b kernel/K-004-round-robin
```

### Work

- Stay inside your owned folders.
- Commit in small, logical steps.
- Run the relevant tests as you go.
- If you need a shared-file change, stop and use the contract/request process in section 9.

### Finish

```powershell
npm run typecheck
npm run lint
npm test
npm run build

git add .
git commit -m "feat(kernel): implement round robin scheduler"
git push -u origin kernel/K-004-round-robin
```

Open a PR. Fill in the description and checklist. Request review from the other owner. After merge:

```powershell
git checkout main
git pull --rebase origin main
git branch -d kernel/K-004-round-robin
```

### End of a session

- Commit and push everything that is safe to share.
- Update your task file and log.
- Leave a clear “Next” line in the log.
- Do not leave uncommitted work overnight unless it is truly experimental.

---

## 6. Commit messages

Use Conventional Commits, scoped by area:

```text
feat(kernel): add priority scheduler
fix(ui): keep window focus after minimise
docs(contract): add memory:swap event
test(kernel): cover FIFO victim selection
refactor(memory): extract frame allocator
chore(ci): run typecheck on pull requests
contract(shared): add syscall error code
```

Rules:

- Imperative mood: “add”, not “added”.
- One logical change per commit.
- Do not mix formatting-only changes with behaviour changes.
- Reference the task ID in the body when useful: `Task: K-004`.
- Never commit `node_modules`, `dist`, coverage, secrets, or editor-local files.

---

## 7. Pull requests

### Size

- Ideal: under 400 changed lines.
- Maximum: about 800 changed lines; split larger work.
- A PR should implement one task or one small fix.

### PR title

Same style as the commit, e.g. `feat(kernel): implement round robin scheduler`.

### PR description template

```markdown
## Task
K-004 — Round Robin scheduler

## What changed
- Added scheduler interface and RR implementation
- Added quantum accounting in the tick engine
- Emits scheduler and preemption events

## How to test
1. `npm test -- scheduler`
2. Open the app, start three processes, switch to RR
3. Observe the CPU timeline rotation every 4 ticks

## Checklist
- [ ] Acceptance criteria met
- [ ] Tests added/updated
- [ ] Typecheck, lint, test, build pass
- [ ] No shared files changed without a contract PR
- [ ] Task file and log updated
- [ ] Screenshots/GIF for UI changes
```

### Review rules

- The other owner reviews every PR.
- Review the logic, not only the formatting.
- Check folder boundaries and contract usage.
- Check for secrets and unrelated changes.
- Run the branch locally for UI or integration changes when possible.
- Approve only when CI is green.
- Squash merge; delete the branch.

### Merge order

If both PRs are ready:

1. One merges first.
2. The other rebases on the new `main`.
3. Resolve conflicts in the feature branch, rerun tests, then merge.

Never merge both simultaneously and hope Git sorts it out.

---

## 8. Synchronisation strategy

### When to pull

- At the start of every session.
- Before starting a new task.
- Before opening a PR.
- After the other person’s PR merges.
- Before a demo or release.

### Commands

```powershell
git fetch origin
git pull --rebase origin main
```

### If your branch is behind

```powershell
git checkout kernel/K-004-round-robin
git fetch origin
git rebase origin/main
# resolve conflicts, then
npm test
git push --force-with-lease
```

`--force-with-lease` is allowed **only on your own feature branch**. Never force-push `main` or another person’s branch.

### If you have uncommitted changes

Commit them to a temporary WIP commit, or stash:

```powershell
git stash push -m "wip before sync"
git pull --rebase origin main
git stash pop
```

### Coordination files and visibility

A request or log on an unmerged branch is invisible to the other AI. Keep branches short, or merge documentation/coordination changes through a small dedicated PR as soon as they matter.

---

## 9. Requests between the two AIs

Each owner has an **outbox**. The other owner reads it and replies in its own outbox. This keeps one writer per file.

| File | Writer | Reader |
|---|---|---|
| `docs/requests/from-kernel.md` | Kernel Owner | UI Owner |
| `docs/requests/from-ui.md` | UI Owner | Kernel Owner |

### Request ID

- Kernel → UI: `K2U-001`, `K2U-002`, …
- UI → Kernel: `U2K-001`, `U2K-002`, …

### Priority

| Priority | Meaning | Response |
|---|---|---|
| P0 | Blocks the other side, breaks `main`, or blocks the demo | After the current commit, immediately |
| P1 | Needed for the current milestone | At the next task boundary |
| P2 | Nice to have | When free |

### Status

`OPEN` → `ACK` → `IN_PROGRESS` → `DONE` / `DECLINED` / `BLOCKED`.

### Request template

```markdown
## U2K-003 — Need memory:swap event

- From: UI
- To: Kernel
- Priority: P1
- Status: OPEN
- Created: 2026-12-05
- Blocks: X-Ray memory bar
- Need: emit an event when a page is swapped out
- Contract: `memory:page-swapped-out` with `{ pid, virtualPage, frame, swapSlot, policy }`
- Acceptance: event emitted once per swap; contract test passes
- Notes: UI already renders the swap bar; only the event is missing
```

### Response template

Put the response in **your own outbox**, referencing the request:

```markdown
## K2U-004 — Re: U2K-003

- Status: DONE
- Commit: abc1234
- PR: #27
- Notes: event emitted; contract test added
```

The requester reads the response and marks its own request `DONE`. Do not edit the other person’s outbox.

### Rules

- One request per topic.
- Include enough detail to act without a chat conversation.
- Do not use requests for casual chat.
- If a request changes a shared contract, link the contract PR.
- If you are blocked, switch to another task; do not idle.
- Finish or commit current work before switching to a P0, unless `main` is broken.
- For urgent coordination, message the human; the file is the durable record.

---

## 10. Session logs

Each owner has one append-only log:

- `docs/logs/kernel.md`
- `docs/logs/ui.md`

Write a short summary, not every action. Git history and PRs are the detailed log.

### Log template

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

Rules:

- Newest entries at the bottom.
- Keep each entry under ~15 lines.
- Include commit/PR links or hashes.
- Record decisions, not a diary.
- If the log grows beyond ~500 lines, archive old sessions to `docs/logs/archive/`.
- Only the owner writes its log.

---

## 11. Task files

- `docs/tasks/kernel.md`
- `docs/tasks/ui.md`

Each task has an ID, title, priority, dependencies, status, branch, and acceptance criteria. The owner updates only its own task file.

### Status values

`TODO` → `IN_PROGRESS` → `REVIEW` → `DONE` / `BLOCKED`.

Rules:

- Claim one task at a time.
- Write the branch name when starting.
- Mark `BLOCKED` with the request ID.
- Mark `DONE` only after the PR is merged.
- Do not reorder or rewrite the other owner’s tasks.

---

## 12. Shared files and contract changes

Shared files include:

- `src/shared/**`
- `package.json`, `package-lock.json`
- `tsconfig*.json`, `vite.config.*`, ESLint/Prettier config
- `.github/**`
- `README.md`
- `docs/PRD.md`, `FEATURES.md`, `ARCHITECTURE.md`, `INTERFACES.md`, `OS_CONCEPTS.md`, `WORKFLOW.md`, `AGENTS.md`

### Rules

1. Do not change a shared file inside a feature branch unless the task requires it.
2. Contract changes use a `contract/` branch and a dedicated PR.
3. The PR updates the document, `src/shared/**`, the mock, and the tests together.
4. Both owners review.
5. Announce the change in your outbox if it affects the other side.
6. Dependency changes are announced; only one person adds dependencies at a time.
7. Never commit secrets or environment files.

### Dependency changes

- Use `npm install <package>`; commit `package.json` and `package-lock.json` together.
- Do not run a blanket `npm update`.
- Do not commit lockfile churn caused by a different Node/npm version.
- If both need dependencies at the same time, merge one first, then rebase.

---

## 13. Handling conflicts

Git conflicts are normal. They are not a failure.

### Step by step

```powershell
git fetch origin
git rebase origin/main
# Git stops on conflicted files
# open each file, keep both intended changes, remove markers
git add <resolved-file>
git rebase --continue
npm test
git push --force-with-lease
```

### Rules

- Resolve in your branch, never on `main`.
- Understand both changes before choosing.
- If a shared contract is involved, ask the other owner.
- Rerun typecheck, lint, tests, and build after resolving.
- Never delete someone else’s work to make a conflict disappear.
- If the conflict is too large, stop and coordinate; a bad merge is worse than a delayed one.

### Semantic conflicts

Code can compile and still be wrong: two different event names, inverted priority comparison, mismatched units. Contract tests, integration tests, and review catch these. This is why `INTERFACES.md` is frozen.

---

## 14. AI session protocol

The full AI rules are in `AGENTS.md`. The human-facing checklist:

### At the start

- [ ] `git pull --rebase origin main`
- [ ] Read shared docs, own task file, own log, other outbox
- [ ] Pick one task
- [ ] Mark it `IN_PROGRESS`

### During

- [ ] Work only in owned folders
- [ ] Do not change shared contracts silently
- [ ] Commit small
- [ ] Run tests
- [ ] Log decisions

### At the end

- [ ] Typecheck, lint, tests, build
- [ ] Update task file
- [ ] Add log entry
- [ ] Commit and push branch
- [ ] Open PR
- [ ] Hand off with a clear next step

### Prompting the AI

The default is one command:

```text
/build
```

It expands into the full protocol in [`AUTOPILOT.md`](AUTOPILOT.md): sync, pick one task, build, test, push, open a PR, and stop.

If you prefer to prompt manually, give it the task ID, the branch, and the docs to read. Example:

> You are the Kernel Owner. Read `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/INTERFACES.md`, and `docs/tasks/kernel.md`. Work on K-004 only. Create branch `kernel/K-004-round-robin`. Do not edit UI files or shared contracts. Run tests before committing.

Do not ask the AI to “build the whole project” in one prompt. One task at a time.

---

## 15. Branch protection and CI

Required on `main`:

- Pull request before merge.
- At least one approval.
- Green CI: install, typecheck, lint, test, build.
- No direct pushes.
- Branch deleted after merge.

Administrator enforcement is on, so even the repository owner cannot bypass the rules. If `main` must be repaired, the owner may temporarily relax protection through the GitHub API, merge the fix, re-enable the exact settings, and record the exception in the UI or kernel log.

---

## 16. Release and demo protocol

### Before the demo

1. Freeze feature merges 24 hours before the viva.
2. Merge only fixes.
3. Run the full demo script three times.
4. Test in a clean browser profile.
5. Verify the hosted URL.
6. Keep a local production build as backup.
7. Tag the release: `v0.1.0-demo`.

### After the demo

- Merge any post-demo fixes through normal PRs.
- Update `OS_CONCEPTS.md` if a viva question exposed a gap.
- Record lessons in `DECISIONS.md` or the logs.

---

## 17. Common mistakes and fixes

| Mistake | Consequence | Fix |
|---|---|---|
| Both work on `main` | Overwrites, conflicts | Branch per task; protect `main`. |
| Long-lived branches | Painful rebases, invisible requests | Merge small changes daily. |
| Editing the other owner’s files | Conflicts, lost work | Stay in your folders; use requests. |
| Changing a contract silently | Integration failure | Contract PR, both review. |
| Huge AI prompt | Unreviewable diff | One task per session. |
| Committing `node_modules`/`dist` | Bloated repo | `.gitignore`; check `git status`. |
| Force-pushing `main` | Lost history | Never; use revert PRs. |
| Logging every action | Noise, context waste | Session summary only. |
| Ignoring CI | Broken `main` | Fix before merge. |
| Waiting idle on a blocked task | No progress | Switch to another task; escalate. |

---

## 18. A normal day

```text
09:00  pull main, read tasks, read other outbox
09:10  claim K-005, create branch
09:15  implement priority scheduler
10:30  tests pass, commit, push
10:40  update task + log
10:45  open PR, request review
11:00  review UI owner’s PR
11:20  merge UI PR, pull main, rebase own branch
11:30  address review comments
12:00  merge own PR, delete branch
```

The exact times do not matter. The rhythm does: **pull → one task → test → push → PR → review → merge → pull.**

---

## 19. Definition of Done

A task is done only when:

- [ ] Acceptance criteria are met.
- [ ] Tests are added or updated.
- [ ] Typecheck, lint, tests, and build pass.
- [ ] Contract is respected or updated through a contract PR.
- [ ] Task file is updated.
- [ ] Log entry is added.
- [ ] PR is reviewed and merged.
- [ ] Branch is deleted.
- [ ] `main` is still demo-ready.
- [ ] The other owner knows about any shared change.

---

**Final rule:** when in doubt, make the change smaller, merge sooner, and write the decision in the repo. The repository is the shared brain of both AIs.
