import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  TaskManagerView,
  type TaskManagerViewProps,
} from "../../src/apps/task-manager/TaskManager";
import {
  DEFAULT_SORT_STATE,
  SYSTEM_PID,
  canKillProcess,
  filterProcesses,
  formatWaitReason,
  killTargetProcess,
  nextSortState,
  sortProcesses,
} from "../../src/apps/task-manager/task-manager-model";
import { createMockKernel } from "../../src/mocks/mock-kernel";
import { KernelProvider } from "../../src/runtime/kernel-provider";
import { MAX_PROCESSES } from "../../src/shared/constants";
import type { Pid, ProcessSnapshot } from "../../src/shared/contracts";
import { Window } from "../../src/ui/windows/Window";
import {
  createWindowManagerState,
  windowManagerReducer,
  type WindowBounds,
} from "../../src/ui/windows/window-state";
import { createMockRuntimeFactory } from "./mock-runtime";

function makeProcess(
  pid: Pid,
  overrides: Partial<ProcessSnapshot> = {},
): ProcessSnapshot {
  return {
    pid,
    parentPid: null,
    name: `Process ${pid}`,
    kind: "terminal",
    state: "READY",
    priority: 3,
    arrivalTick: 0,
    burstTicks: 4,
    remainingTicks: 4,
    quantumUsed: 0,
    memoryRequestedMB: 96,
    residentPages: 2,
    swappedPages: 0,
    cpuTicks: 0,
    waitTicks: 0,
    heldResources: [],
    waitingFor: null,
    openFileCount: 0,
    exitReason: null,
    exitCode: null,
    finishedAtTick: null,
    lastTransitionTick: 0,
    ...overrides,
  };
}

const RUNNING_PROC = makeProcess(7, {
  name: "Task Manager",
  kind: "task-manager",
  state: "RUNNING",
  priority: 1,
  cpuTicks: 5,
  heldResources: ["R1"],
});

const SYSTEM_PROC = makeProcess(SYSTEM_PID, {
  name: "System",
  kind: "terminal",
  state: "READY",
  priority: 0,
  memoryRequestedMB: 32,
});

const WAITING_PROC = makeProcess(2, {
  name: "Notepad",
  kind: "notepad",
  state: "WAITING",
  priority: 4,
  memoryRequestedMB: 128,
  cpuTicks: 2,
  waitingFor: {
    kind: "resource",
    resourceId: "R1",
    holderPid: 1,
    queuePosition: 0,
  },
});

const DONE_PROC = makeProcess(3, {
  name: "Calculator",
  kind: "calculator",
  state: "DONE",
  priority: 2,
  memoryRequestedMB: 64,
  cpuTicks: 3,
  exitReason: "killed",
  exitCode: 137,
  finishedAtTick: 6,
});

const BASE_VIEW_PROPS: TaskManagerViewProps = {
  selfPid: 7,
  processState: "RUNNING",
  processes: [SYSTEM_PROC, RUNNING_PROC, WAITING_PROC],
  totalCount: 4,
  activeCount: 3,
  currentPid: 7,
  scheduler: "ROUND_ROBIN",
  tick: 6,
  sort: DEFAULT_SORT_STATE,
  filter: "active",
  pendingKill: null,
  error: null,
  onSort: () => {},
  onFilterChange: () => {},
  onRequestKill: () => {},
  onConfirmKill: () => {},
  onCancelKill: () => {},
  onDismissError: () => {},
};

function renderView(overrides: Partial<TaskManagerViewProps> = {}): string {
  return renderToStaticMarkup(
    <TaskManagerView {...BASE_VIEW_PROPS} {...overrides} />,
  );
}

describe("task manager model", () => {
  it("sorts deterministically with PID tie-breaking and toggles direction", () => {
    const a = makeProcess(10, { priority: 2, cpuTicks: 5 });
    const b = makeProcess(4, { priority: 2, cpuTicks: 1 });
    const c = makeProcess(7, { priority: 1, cpuTicks: 9 });

    const byPriority = sortProcesses([a, b, c], {
      key: "priority",
      direction: "asc",
    });
    expect(byPriority.map((p) => p.pid)).toEqual([7, 4, 10]);

    const toggled = nextSortState(DEFAULT_SORT_STATE, "pid");
    expect(toggled).toEqual({ key: "pid", direction: "desc" });
    expect(sortProcesses([b, c, a], toggled).map((p) => p.pid)).toEqual([
      10, 7, 4,
    ]);

    const switched = nextSortState(toggled, "cpuTicks");
    expect(switched).toEqual({ key: "cpuTicks", direction: "asc" });
    expect(sortProcesses([a, b, c], switched).map((p) => p.pid)).toEqual([
      4, 10, 7,
    ]);
  });

  it("formats all wait reason variants clearly", () => {
    expect(formatWaitReason(null)).toBe("");
    expect(
      formatWaitReason({
        kind: "io",
        operation: "read",
        wakeAtTick: 8,
        path: "/home/readme.txt",
      }),
    ).toBe("I/O read (/home/readme.txt) until t=8");
    expect(
      formatWaitReason({
        kind: "resource",
        resourceId: "R2",
        holderPid: 4,
        queuePosition: 0,
      }),
    ).toBe("Waiting for R2 (held by PID 4)");
    expect(
      formatWaitReason({
        kind: "child",
        childPid: 9,
      }),
    ).toBe("Waiting for child PID 9");
    expect(
      formatWaitReason({
        kind: "deadlock",
        cycle: [2, 3],
      }),
    ).toBe("Deadlock cycle: 2 -> 3");
  });

  it("enforces kill guards and kills processes via syscall", () => {
    const kernel = createMockKernel({ boot: true });
    const tm = kernel.spawnApp("task-manager");
    const notepad = kernel.spawnApp("notepad");

    if (!tm.ok || !notepad.ok) {
      throw new Error("Expected apps to spawn.");
    }

    kernel.tick();
    const before = kernel.getSnapshot().kernel.processes;
    const self = before.find((p) => p.pid === tm.pid);
    const target = before.find((p) => p.pid === notepad.pid);

    if (!self || !target) {
      throw new Error("Expected both PCBs in snapshot.");
    }

    expect(canKillProcess(self, tm.pid).allowed).toBe(false);
    expect(canKillProcess(DONE_PROC, tm.pid).allowed).toBe(false);
    expect(canKillProcess(target, tm.pid).allowed).toBe(true);

    const systemGuard = canKillProcess(SYSTEM_PROC, tm.pid);
    expect(systemGuard.allowed).toBe(false);
    if (!systemGuard.allowed) {
      expect(systemGuard.reason).toContain("protected");
    }
    expect(killTargetProcess(kernel.syscall, tm.pid, SYSTEM_PROC).ok).toBe(
      false,
    );

    const selfKill = killTargetProcess(kernel.syscall, tm.pid, self);
    expect(selfKill.ok).toBe(false);

    const killed = killTargetProcess(kernel.syscall, tm.pid, target);
    expect(killed).toEqual({ ok: true });

    const after = kernel.getSnapshot().kernel.processes;
    const active = filterProcesses(after, "active");
    expect(active.map((p) => p.pid)).toEqual([tm.pid]);

    const killedEntry = after.find((p) => p.pid === notepad.pid);
    expect(killedEntry?.state).toBe("DONE");
    expect(killedEntry?.residentPages).toBe(0);
  });

  it("handles 64 processes without breaking sorting or filtering", () => {
    const sixtyFour = Array.from({ length: MAX_PROCESSES }, (_, index) =>
      makeProcess(index + 1, {
        name: `Worker ${index + 1}`,
        priority: index % 10,
        cpuTicks: (index * 7) % 50,
      }),
    );

    const active = filterProcesses(sixtyFour, "active");
    const sorted = sortProcesses(active, { key: "cpuTicks", direction: "desc" });

    expect(sorted).toHaveLength(MAX_PROCESSES);
    expect(sorted[0]?.cpuTicks).toBeGreaterThanOrEqual(sorted[63]?.cpuTicks ?? 0);

    const markup = renderView({
      processes: sorted,
      totalCount: MAX_PROCESSES,
      activeCount: MAX_PROCESSES,
    });
    expect(markup).toContain("Showing 64 of 64 processes");
  });
});

describe("task manager view markup and window wiring", () => {
  it("renders all required PCB columns, running indicator, wait reason, and resources", () => {
    const markup = renderView();

    expect(markup).toContain('aria-label="Task Manager"');
    expect(markup).toContain('aria-label="Process table"');
    expect(markup).toContain("Task Manager");
    expect(markup).toContain("Notepad");
    expect(markup).toContain("RUNNING");
    expect(markup).toContain("[CPU]");
    expect(markup).toContain("WAITING");
    expect(markup).toContain("Waiting for R1 (held by PID 1)");
    expect(markup).toContain("R1");
    expect(markup).toContain("128 MB");
    expect(markup).toContain("2R / 0S");
    expect(markup).toContain('aria-sort="ascending"');

    const systemKillButton = markup.match(
      /<button[^>]*aria-label="Kill PID 1 \(System\)"[^>]*>/,
    );
    expect(systemKillButton?.[0]).toContain("disabled");
  });

  it("renders empty state, kill confirmation, error banner, and DONE state", () => {
    const emptyMarkup = renderView({ processes: [] });
    expect(emptyMarkup).toContain("No processes to show.");

    const confirmMarkup = renderView({ pendingKill: WAITING_PROC });
    expect(confirmMarkup).toContain('role="alertdialog"');
    expect(confirmMarkup).toContain("PID 2");

    const errorMarkup = renderView({ error: "Cannot kill process." });
    expect(errorMarkup).toContain('role="alert"');
    expect(errorMarkup).toContain("Cannot kill process.");

    const doneMarkup = renderView({ processState: "DONE" });
    expect(doneMarkup).toContain('data-ended="true"');
    expect(doneMarkup).toContain("Process ended");
  });

  it("mounts Task Manager inside Window", () => {
    const bounds: WindowBounds = { x: 0, y: 0, width: 1200, height: 800 };
    const state = windowManagerReducer(createWindowManagerState(bounds), {
      type: "open",
      window: { appKind: "task-manager", pid: 3 },
    });
    const tmWindow = state.windows[0];

    if (!tmWindow) {
      throw new Error("Expected Task Manager window.");
    }

    const markup = renderToStaticMarkup(
      <KernelProvider createRuntime={createMockRuntimeFactory()}>
        <Window
          window={tmWindow}
          bounds={bounds}
          focused
          closeConfirm={false}
          onFocus={() => {}}
          onMove={() => {}}
          onResize={() => {}}
          onMinimize={() => {}}
          onToggleMaximize={() => {}}
          onRequestClose={() => {}}
          onCancelClose={() => {}}
          onConfirmClose={() => {}}
          onCloseWindow={() => {}}
        />
      </KernelProvider>,
    );

    expect(markup).toContain('aria-label="Task Manager"');
    expect(markup).not.toContain("Processes, resources, and kill controls.");
  });
});
