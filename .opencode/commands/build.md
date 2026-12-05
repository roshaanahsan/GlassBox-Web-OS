---
description: Run one full GlassBox task, from sync to pull request
---

You are running the GlassBox autopilot defined in `docs/AUTOPILOT.md`.

Arguments: `$ARGUMENTS`

Follow this protocol exactly. Do not skip steps. Do not start a second task.

## 1. Resolve the role

- If the arguments contain `ui`, you are the **UI Owner**.
- If the arguments contain `kernel`, you are the **Kernel Owner**.
- Otherwise run `git config user.name`:
  - name contains `Roshaan` → **UI Owner**
  - name contains `Azaz` → **Kernel Owner**
- If the role is still unclear, ask one short question and stop. Never guess silently.

Your files are:

| Role | Task board | Log | Outbox | Owned folders |
|---|---|---|---|---|
| UI | `docs/tasks/ui.md` | `docs/logs/ui.md` | `docs/requests/from-ui.md` | `src/ui/**`, `src/apps/**`, `src/runtime/**`, `src/styles/**`, `src/mocks/**`, `tests/ui/**` |
| Kernel | `docs/tasks/kernel.md` | `docs/logs/kernel.md` | `docs/requests/from-kernel.md` | `src/kernel/**`, `tests/kernel/**`, `tests/integration/**` |

## 2. Safety gate and sync

Run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/ai-start.ps1 -Role <ui|kernel>
```

If the output contains `AUTOPILOT_BLOCKED`, stop and report the reason exactly. Do not stash, reset, or discard work.

## 3. Read

Read, in order:

1. `AGENTS.md`
2. `docs/PRD.md` — scope and demo
3. `docs/ARCHITECTURE.md` — boundaries and tick order
4. `docs/INTERFACES.md` — the frozen contract
5. `docs/tasks/<role>.md`
6. `docs/logs/<role>.md`
7. `docs/requests/from-<other>.md`

## 4. Pick exactly one task

Choose the first `TODO` task whose dependencies are `DONE`. Never pick a `BLOCKED` task. If none is eligible, stop and report which dependencies are missing.

## 5. Claim and branch

Set the task to `IN_PROGRESS` in your task file with the branch name. Create the branch from `main`:

```powershell
git checkout -b <kernel|ui>/<TASK-ID>-<short-slug>
```

## 6. Build and test

- Work only inside your owned folders.
- Do not change `src/shared/**` or `docs/INTERFACES.md` in a feature branch. If a contract change is needed, stop and report it.
- Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` when the scaffold exists.

## 7. Record

- Set the task to `REVIEW` in your task file.
- Append a session entry to your log.
- Write any cross-owner request in your own outbox.
- Never edit the other owner's files.

## 8. Commit, push, open the PR

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/ai-finish.ps1 -Message "<conventional commit>" -TaskId "<TASK-ID>" -Role <ui|kernel>
```

If it prints `AUTOPILOT_BLOCKED`, stop and report. Otherwise open the PR link it prints, fill in the PR template, and request review from the other owner.

## 9. Stop

Report the task ID, branch, commit, PR link, checks, and anything the reviewer must know.

Do not merge. Do not approve your own PR. Do not start the next task.
