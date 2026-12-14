import { describe, expect, it, vi } from "vitest";

import { createMockKernel } from "../../src/mocks/mock-kernel";
import type {
  AppKind,
  KernelEvent,
  SpawnResult,
} from "../../src/shared/contracts";
import {
  abandonLaunch,
  beginLaunch,
  recordLaunch,
  settleLaunches,
  spawnAndOpen,
} from "../../src/ui/desktop/launch-app";
import {
  collectLifecycleSignals,
  lifecycleSignal,
  processExitReason,
  processWindowDeaths,
} from "../../src/ui/windows/process-lifecycle";
import {
  createWindowManagerState,
  windowManagerReducer,
  type WindowManagerState,
  type WindowRecord,
} from "../../src/ui/windows/window-state";

function openWindow(
  pid: number,
  appKind: AppKind = "terminal",
): WindowManagerState {
  return windowManagerReducer(createWindowManagerState(), {
    type: "open",
    window: { appKind, pid },
  });
}

function onlyWindow(state: WindowManagerState): WindowRecord {
  const window = state.windows[0];

  if (window === undefined) {
    throw new Error("expected at least one window");
  }

  return window;
}

const RESET_EVENT: KernelEvent = {
  type: "kernel:reset",
  seq: 1,
  tick: 0,
  payload: { reason: "user" },
};

const KILLED_EVENT: KernelEvent = {
  type: "process:killed",
  seq: 2,
  tick: 1,
  payload: { pid: 7, killedBy: "oom", exitCode: 137 },
};

const EXITED_EVENT: KernelEvent = {
  type: "process:exited",
  seq: 4,
  tick: 3,
  payload: { pid: 9, exitCode: 3, cpuTicks: 8, turnaroundTicks: 12 },
};

const TICK_EVENT: KernelEvent = {
  type: "kernel:tick",
  seq: 2,
  tick: 1,
  payload: { tick: 1, runningPid: null, eventCount: 0 },
};

describe("process exit reasons", () => {
  it("names OOM, deadlock, kill, normal exit, and errors", () => {
    expect(
      processExitReason({ exitReason: "oom", exitCode: 137 }),
    ).toBe("Killed by the out-of-memory killer.");
    expect(
      processExitReason({ exitReason: "deadlock", exitCode: 139 }),
    ).toBe("Killed to break a deadlock.");
    expect(
      processExitReason({ exitReason: "killed", exitCode: 137 }),
    ).toBe("Killed by the kernel (exit code 137).");
    expect(processExitReason({ exitReason: "normal", exitCode: 0 })).toBe(
      "Exited normally.",
    );
    expect(processExitReason({ exitReason: "normal", exitCode: 4 })).toBe(
      "Exited normally (exit code 4).",
    );
    expect(processExitReason({ exitReason: "error", exitCode: 1 })).toBe(
      "Ended after an error (exit code 1).",
    );
    expect(processExitReason({ exitReason: null, exitCode: null })).toBe(
      "The kernel ended this process.",
    );
  });
});

describe("kernel lifecycle signals", () => {
  it("maps reset, kill, and exit events to window signals", () => {
    expect(lifecycleSignal(RESET_EVENT)).toEqual({ type: "reset" });
    expect(lifecycleSignal(KILLED_EVENT)).toEqual({
      type: "terminate",
      pid: 7,
      reason: "Killed by the out-of-memory killer.",
    });
    expect(lifecycleSignal(EXITED_EVENT)).toEqual({
      type: "terminate",
      pid: 9,
      reason: "Exited with code 3.",
    });
    expect(lifecycleSignal(TICK_EVENT)).toBeNull();
  });

  it("skips history on first observation and follows the sequence", () => {
    const seeded = collectLifecycleSignals(null, [KILLED_EVENT]);
    expect(seeded.signals).toEqual([]);
    expect(seeded.lastSeq).toBe(2);

    const repeated = collectLifecycleSignals(seeded.lastSeq, [KILLED_EVENT]);
    expect(repeated.signals).toEqual([]);
    expect(repeated.lastSeq).toBe(2);

    const advanced = collectLifecycleSignals(seeded.lastSeq, [
      KILLED_EVENT,
      EXITED_EVENT,
    ]);
    expect(advanced.signals).toEqual([
      { type: "terminate", pid: 9, reason: "Exited with code 3." },
    ]);
    expect(advanced.lastSeq).toBe(4);
  });

  it("reads the post-reset generation from the start", () => {
    const rewound = collectLifecycleSignals(50, [RESET_EVENT, TICK_EVENT]);

    expect(rewound.rewound).toBe(true);
    expect(rewound.signals).toEqual([{ type: "reset" }]);
    expect(rewound.lastSeq).toBe(2);
  });

  it("still rewinds when the reset event left the bounded log", () => {
    const rewound = collectLifecycleSignals(50, [TICK_EVENT]);

    expect(rewound.rewound).toBe(true);
    expect(rewound.signals).toEqual([]);
    expect(rewound.lastSeq).toBe(2);
  });
});

describe("window and process reconciliation", () => {
  it("ignores windows without a DONE process and terminated records", () => {
    const kernel = createMockKernel({
      boot: true,
      config: { initialApps: [] },
    });
    const spawned = kernel.spawnApp("notepad");

    if (!spawned.ok) {
      throw new Error(spawned.error.message);
    }

    const live = openWindow(spawned.pid, "notepad");

    expect(
      processWindowDeaths(live.windows, kernel.getSnapshot().kernel.processes),
    ).toEqual([]);
    expect(processWindowDeaths(live.windows, [])).toEqual([]);

    const terminated = windowManagerReducer(live, {
      type: "terminate",
      id: onlyWindow(live).id,
      reason: "already known",
    });

    expect(
      processWindowDeaths(
        terminated.windows,
        kernel.getSnapshot().kernel.processes,
      ),
    ).toEqual([]);
  });

  it("reports a closed window's process with the kill reason once", () => {
    const kernel = createMockKernel({
      boot: true,
      config: { initialApps: [] },
    });
    const spawned = kernel.spawnApp("notepad");

    if (!spawned.ok) {
      throw new Error(spawned.error.message);
    }

    kernel.closeApp(spawned.pid);
    const state = openWindow(spawned.pid, "notepad");
    const duplicate = { ...onlyWindow(state), id: "window-2" };
    const deaths = processWindowDeaths(
      [...state.windows, duplicate],
      kernel.getSnapshot().kernel.processes,
    );

    expect(deaths).toEqual([
      {
        pid: spawned.pid,
        reason: "Killed by the kernel (exit code 137).",
      },
    ]);
  });
});

describe("launch arbitration", () => {
  it("opens a window only after spawn returns a PID", () => {
    const openWindowSpy = vi.fn();
    const failure = spawnAndOpen("terminal", undefined, {
      spawnApp: (): SpawnResult => ({
        ok: false,
        error: {
          code: "PROCESS_LIMIT",
          message: "Process limit of 64 reached.",
        },
      }),
      openWindow: openWindowSpy,
    });

    expect(failure.ok).toBe(false);
    expect(openWindowSpy).not.toHaveBeenCalled();

    const success = spawnAndOpen(
      "notepad",
      { path: "/home/notes.txt", token: 4 },
      {
        spawnApp: (): SpawnResult => ({ ok: true, pid: 12 }),
        openWindow: openWindowSpy,
      },
    );

    expect(success).toEqual({ ok: true, pid: 12 });
    expect(openWindowSpy).toHaveBeenCalledWith({
      appKind: "notepad",
      pid: 12,
      fileRequest: { path: "/home/notes.txt", token: 4 },
    });
  });

  it("ignores a second launch while the same app is pending", () => {
    const first = beginLaunch(new Map(), "terminal");
    const second = beginLaunch(first.pending, "terminal");

    expect(first.started).toBe(true);
    expect(second.started).toBe(false);
    expect(second.pending).toBe(first.pending);
  });

  it("clears a pending launch once its window exists, even terminated", () => {
    const started = beginLaunch(new Map(), "terminal");

    if (!started.started) {
      throw new Error("expected the first launch to start");
    }

    const pending = recordLaunch(started.pending, "terminal", 7);

    expect(settleLaunches(pending, openWindow(8).windows)).toBe(pending);

    const terminated = windowManagerReducer(openWindow(7), {
      type: "terminate",
      id: "window-1",
      reason: "killed",
    });

    expect(settleLaunches(pending, terminated.windows).size).toBe(0);
  });

  it("clears a pending launch when spawning fails", () => {
    const started = beginLaunch(new Map(), "files");

    if (!started.started) {
      throw new Error("expected the first launch to start");
    }

    expect(abandonLaunch(started.pending, "files").size).toBe(0);
    expect(abandonLaunch(new Map(), "files").size).toBe(0);
  });
});
