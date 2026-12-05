# Kernel Owner — Session Log

| Field | Value |
|---|---|
| Document ID | GBW-LOG-K-001 |
| Owner | Azaz Haider Naqvi (Kernel Owner) |
| Writer | Kernel Owner only |
| Reader | Both owners |
| Format | Append-only, newest at the bottom |
| Related | `tasks/kernel.md`, `requests/from-kernel.md`, `WORKFLOW.md` |

---

## 1. Rules

- One entry per working session.
- Keep it short: what changed, what was decided, what is next.
- Do not log every command; Git history and PRs hold the detail.
- Always include the branch and commit/PR.
- Record blockers and the request ID that unblocks you.
- Never edit or delete another owner's log.
- Archive entries older than the current milestone to `docs/logs/archive/kernel-<milestone>.md` if this file exceeds ~500 lines.

### Entry template

```markdown
## YYYY-MM-DD — Session N

- Branch: kernel/K-00x-short-name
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

### 2026-12-05 — Session 0 — Repository baseline

- **Branch:** `main`
- **Done:** Documentation baseline created: PRD, feature specification, architecture, interface contracts, OS concepts/viva guide, workflow, AI rules, decision log, and both task boards. Repository initialised and pushed; collaborator access confirmed.
- **Decisions:** Kernel is pure TypeScript and tick-driven; UI observes snapshots and events; contracts frozen at v1.0.0; single-instance resources; 16 frames of 64 MB; dark theme first.
- **Tests:** None yet — no application code.
- **Commit/PR:** Documentation commits on `main` (no feature PR yet).
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** Role assignment (Kernel vs UI) still to be confirmed by the two owners.
- **Next:** Kernel Owner confirms role, reviews `INTERFACES.md`, and starts **K-001 — Shared scaffold and contracts**.

### 2026-12-05 — Role assignment

- **Branch:** `main`
- **Done:** Roles confirmed by both owners. **Azaz Haider Naqvi is Kernel Owner**; **Roshaan Ahsan is UI Owner and Repository Owner**. Recorded in `DECISIONS.md` D-038, `README.md`, and `WORKFLOW.md`.
- **Decisions:** Shared scaffold and CI remain Build Owner work for M0 (Kernel Owner), with UI Owner review.
- **Commit/PR:** Documentation commit on `main`.
- **Blockers:** none.
- **Next:** Start **K-001 — Shared scaffold and contracts** on `kernel/K-001-scaffold`; announce the shared PR in `docs/requests/from-kernel.md`.

---

### 2026-12-05 — Session 0 — UI baseline

- **Branch:** `main`
- **Done:** UI task board created with 23 tasks mapped to milestones. Runtime, mock-kernel, desktop, apps, X-Ray, integration, and release work sequenced. Interface contracts reviewed against the planned panels.
- **Decisions:** UI builds against a contract-compliant mock kernel from day one; no kernel imports; window geometry is UI state; dark theme first.
- **Tests:** None yet — no application code.
- **Commit/PR:** Documentation commits on `main`.
- **Requests handled:** None.
- **Requests opened:** None.
- **Blockers:** Role assignment still to be confirmed; mock kernel depends on K-001 contracts.
- **Next:** UI Owner confirms role, reviews `INTERFACES.md`, and starts **U-001 — App shell, layout, design tokens** once K-001 lands.

---

## 3. Current state

| Item | Value |
|---|---|
| Current milestone | M0 — Foundation |
| Kernel task in progress | none |
| Last merged kernel PR | none |
| Next kernel task | K-001 |
| Open kernel requests | none |
| Known blockers | none |

Update this table at the end of every session.

---

## 4. Handoff notes

Leave the next session a single clear sentence:

> Next: implement K-002 event bus and config validation on `kernel/K-002-event-bus`; K-001 is merged.

If you are mid-task, say exactly where you stopped and what remains.
