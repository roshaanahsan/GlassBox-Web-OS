import { describe, expect, it, vi } from "vitest";

import { createEventBus, type EventBus } from "../../src/kernel/events/event-bus";
import { createKernel } from "../../src/kernel/kernel";
import {
  createProcessManager,
  type ProcessManager,
} from "../../src/kernel/process/process-manager";
import {
  DEFAULT_WORKLOAD_PROFILES,
  getWorkloadProfile,
  resolveWorkload,
} from "../../src/kernel/process/workload";
import {
  DONE_RETENTION_TICKS,
  FRAME_SIZE_MB,
  MAX_PROCESSES,
} from "../../src/shared/constants";
import type {
  AppKind,
  Pid,
  ProcessKind,
  SpawnResult,
  WorkloadProfile,
} from "../../src/shared/contracts";

/** The workload table copied from INTERFACES.md §5.1. */
const EXPECTED_PROFILES: Record<ProcessKind, WorkloadProfile> = {
  "task-manager": {
    priority: 1,
    burstTicks: 3,
    idleTicks: 6,
    memoryMB: 96,
    memoryAccessEveryTicks: 3,
  },
  calculator: {
    priority: 2,
    burstTicks: 3,
    idleTicks: 5,
    memoryMB: 64,
    memoryAccessEveryTicks: 3,
  },
  terminal: {
    priority: 3,
    burstTicks: 4,
    idleTicks: 3,
    memoryMB: 96,
    memoryAccessEveryTicks: 2,
  },
  notepad: {
    priority: 4,
    burstTicks: 6,
    idleTicks: 4,
    memoryMB: 128,
    memoryAccessEveryTicks: 2,
  },
  files: {
    priority: 5,
    burstTicks: 5,
    idleTicks: 3,
    memoryMB: 128,
    memoryAccessEveryTicks: 2,
  },
  "deadlock-a": {
    priority: 6,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 2,
  },
  "deadlock-b": {
    priority: 7,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 2,
  },
  "fork-bomb": {
    priority: 8,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 4,
  },
  "fork-bomb-child": {
    priority: 8,
    burstTicks: 1,
    idleTicks: 2,
    memoryMB: 32,
    memoryAccessEveryTicks: 4,
  },
  "memory-leak": {
    priority: 9,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 2,
  },
};

const APP_KINDS = ["terminal", "notepad", "calculator", "files", "task-manager"] as const;

interface StepResult {
  /** PID that consumed this tick, or null when the CPU was idle. */
  running: Pid | null;
  /** PIDs that woke from simulated I/O during completion resolution. */
  woken: Pid[];
}

interface Harness {
  manager: ProcessManager;
  bus: EventBus;
  tick(): number;
  advance(ticks?: number): void;
  /** Advance one tick and run resolve-completions then execution. */
  step(): StepResult;
}

function setup(): Harness {
  let tick = 0;
  const bus = createEventBus(1000);
  const manager = createProcessManager({
    config: {
      maxProcesses: MAX_PROCESSES,
      doneRetentionTicks: DONE_RETENTION_TICKS,
      frameSizeMB: FRAME_SIZE_MB,
    },
    bus,
    now: () => tick,
  });

  return {
    manager,
    bus,
    tick: () => tick,
    advance(ticks = 1) {
      tick += ticks;
    },
    step() {
      tick += 1;
      manager.accrueWaitTicks();
      const woken = manager.wakeCompleted();
      const running = manager.executeCurrent();

      return { running, woken };
    },
  };
}

function requirePid(result: SpawnResult): Pid {
  if (!result.ok) {
    throw new Error(result.error.message);
  }

  return result.pid;
}

function spawnPid(kernel: ReturnType<typeof createKernel>, kind: AppKind): Pid {
  const result = kernel.spawnApp(kind);

  if (!result.ok) {
    throw new Error(result.error.message);
  }

  return result.pid;
}

describe("workload profiles", () => {
  it("matches the contract table exactly", () => {
    expect(DEFAULT_WORKLOAD_PROFILES).toEqual(EXPECTED_PROFILES);
  });

  it("looks up each profile by process kind", () => {
    for (const kind of Object.keys(EXPECTED_PROFILES) as ProcessKind[]) {
      expect(getWorkloadProfile(kind)).toEqual(EXPECTED_PROFILES[kind]);
    }
  });

  it("uses profile defaults when no override is supplied", () => {
    expect(resolveWorkload("terminal")).toEqual({
      priority: 3,
      burstTicks: 4,
      memoryMB: 96,
      idleTicks: 3,
      memoryAccessEveryTicks: 2,
    });
  });

  it("applies overrides and clamps invalid values", () => {
    expect(
      resolveWorkload("terminal", {
        priority: 42,
        burstTicks: 0,
        idleTicks: -3,
        memoryMB: -8,
      }),
    ).toEqual({
      priority: 9,
      burstTicks: 1,
      memoryMB: 0,
      idleTicks: 0,
      memoryAccessEveryTicks: 2,
    });

    expect(
      resolveWorkload("calculator", {
        priority: -1,
        burstTicks: 2.9,
        idleTicks: 1.9,
        memoryMB: 12.9,
      }),
    ).toEqual({
      priority: 0,
      burstTicks: 2,
      memoryMB: 12,
      idleTicks: 1,
      memoryAccessEveryTicks: 3,
    });
  });

  it("carries spawn overrides into the PCB", () => {
    const { manager } = setup();

    const pid = requirePid(
      manager.spawn("notepad", {
        priority: 2,
        burstTicks: 2,
        idleTicks: 1,
        memoryMB: 64,
      }),
    );

    const pcb = manager.get(pid);
    expect(pcb?.priority).toBe(2);
    expect(pcb?.burstTicks).toBe(2);
    expect(pcb?.remainingTicks).toBe(2);
    expect(pcb?.memoryRequestedMB).toBe(64);
    expect(pcb?.idleTicks).toBe(1);
    expect(pcb?.memoryAccessEveryTicks).toBe(2);
  });
});

describe("per-tick workload execution", () => {
  it("consumes exactly burstTicks and waits at the profile idle length", () => {
    for (const kind of APP_KINDS) {
      const harness = setup();
      const profile = EXPECTED_PROFILES[kind];
      const pid = requirePid(harness.manager.spawn(kind));

      expect(harness.manager.dispatch(pid)).toBe(true);

      for (let elapsed = 1; elapsed <= profile.burstTicks; elapsed += 1) {
        const { running } = harness.step();
        const pcb = harness.manager.get(pid);

        expect(running).toBe(pid);
        expect(pcb?.cpuTicks).toBe(elapsed);
        expect(pcb?.quantumUsed).toBe(elapsed);
        expect(pcb?.remainingTicks).toBe(profile.burstTicks - elapsed);
      }

      const burstEndTick = harness.tick();
      const waiting = harness.manager.get(pid);

      expect(waiting?.state).toBe("WAITING");
      expect(waiting?.waitingFor).toEqual({
        kind: "io",
        operation: "sleep",
        wakeAtTick: burstEndTick + profile.idleTicks,
      });
      expect(harness.manager.currentPid()).toBeNull();
      expect(harness.manager.readyQueue()).toEqual([]);
    }
  });

  it("wakes exactly at wakeAtTick with a fresh burst and quantum", () => {
    for (const kind of APP_KINDS) {
      const harness = setup();
      const profile = EXPECTED_PROFILES[kind];
      const pid = requirePid(harness.manager.spawn(kind));
      harness.manager.dispatch(pid);

      for (let elapsed = 0; elapsed < profile.burstTicks; elapsed += 1) {
        harness.step();
      }
      const burstEndTick = harness.tick();

      for (let waited = 1; waited < profile.idleTicks; waited += 1) {
        const { running, woken } = harness.step();

        expect(woken).toEqual([]);
        expect(running).toBeNull();
        expect(harness.manager.get(pid)?.state).toBe("WAITING");
      }

      const wakeStep = harness.step();

      expect(harness.tick()).toBe(burstEndTick + profile.idleTicks);
      expect(wakeStep.woken).toEqual([pid]);
      expect(wakeStep.running).toBeNull();

      const awake = harness.manager.get(pid);
      expect(awake?.state).toBe("READY");
      expect(awake?.waitingFor).toBeNull();
      expect(awake?.remainingTicks).toBe(profile.burstTicks);
      expect(awake?.quantumUsed).toBe(0);
      expect(harness.manager.readyQueue()).toEqual([pid]);
    }
  });

  it("supports a second burst after waking", () => {
    const harness = setup();
    const profile = EXPECTED_PROFILES.terminal;
    const pid = requirePid(harness.manager.spawn("terminal"));
    harness.manager.dispatch(pid);

    for (let elapsed = 0; elapsed < profile.burstTicks; elapsed += 1) {
      harness.step();
    }
    for (let waited = 0; waited < profile.idleTicks; waited += 1) {
      harness.step();
    }

    expect(harness.manager.get(pid)?.state).toBe("READY");
    expect(harness.manager.dispatch(pid)).toBe(true);

    for (let elapsed = 1; elapsed <= profile.burstTicks; elapsed += 1) {
      expect(harness.step().running).toBe(pid);
      expect(harness.manager.get(pid)?.remainingTicks).toBe(
        profile.burstTicks - elapsed,
      );
    }

    const secondWait = harness.manager.get(pid);
    expect(secondWait?.state).toBe("WAITING");
    expect(secondWait?.cpuTicks).toBe(profile.burstTicks * 2);
    expect(secondWait?.waitingFor).toEqual({
      kind: "io",
      operation: "sleep",
      wakeAtTick: harness.tick() + profile.idleTicks,
    });
  });

  it("accumulates waitTicks while WAITING and READY, but not while RUNNING", () => {
    const harness = setup();
    const profile = EXPECTED_PROFILES.notepad;
    const pid = requirePid(harness.manager.spawn("notepad"));
    harness.manager.dispatch(pid);

    for (let elapsed = 0; elapsed < profile.burstTicks; elapsed += 1) {
      harness.step();
    }
    expect(harness.manager.get(pid)?.waitTicks).toBe(0);

    for (let waited = 1; waited <= profile.idleTicks; waited += 1) {
      harness.step();
      expect(harness.manager.get(pid)?.waitTicks).toBe(waited);
    }

    expect(harness.manager.get(pid)?.state).toBe("READY");
    harness.step();
    expect(harness.manager.get(pid)?.waitTicks).toBe(profile.idleTicks + 1);
  });

  it("never executes a WAITING or DONE process", () => {
    const harness = setup();
    const pid = requirePid(harness.manager.spawn("terminal"));
    harness.manager.dispatch(pid);

    expect(harness.manager.transition(pid, "WAITING", "burst-complete")).toBe(true);
    expect(harness.manager.executeCurrent()).toBeNull();
    expect(harness.manager.get(pid)?.cpuTicks).toBe(0);

    harness.manager.kill(pid, "user");
    expect(harness.manager.executeCurrent()).toBeNull();
    expect(harness.manager.get(pid)?.cpuTicks).toBe(0);
  });

  it("calls the memory hook every profile interval with a valid page", () => {
    const harness = setup();
    const access = vi.fn();
    harness.manager.onMemoryAccess(access);

    const pid = requirePid(harness.manager.spawn("terminal"));
    harness.manager.dispatch(pid);

    harness.step();
    expect(access).not.toHaveBeenCalled();

    harness.step();
    expect(access).toHaveBeenCalledTimes(1);
    expect(access).toHaveBeenLastCalledWith(pid, 0);

    harness.step();
    expect(access).toHaveBeenCalledTimes(1);

    harness.step();
    expect(access).toHaveBeenCalledTimes(2);
    expect(access).toHaveBeenLastCalledWith(pid, 1);

    expect(harness.manager.get(pid)?.state).toBe("WAITING");
    harness.step();
    expect(access).toHaveBeenCalledTimes(2);
  });
});

describe("kernel facade workload wiring", () => {
  it("dispatches a READY process on the next tick and executes one tick", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnPid(kernel, "terminal");

    kernel.tick();

    const process = kernel
      .getSnapshot()
      .kernel.processes.find((candidate) => candidate.pid === pid);

    // K-006: step 5 dispatches the first ready process, step 6 executes it, so
    // the process is RUNNING with one consumed tick. The wait counter still
    // records the slice of tick 1 it spent READY (F-037).
    expect(process?.state).toBe("RUNNING");
    expect(process?.waitTicks).toBe(1);
    expect(process?.cpuTicks).toBe(1);
    expect(process?.remainingTicks).toBe(
      EXPECTED_PROFILES.terminal.burstTicks - 1,
    );
    expect(kernel.getSnapshot().kernel.cpuTimeline.at(-1)?.pid).toBe(pid);
  });

  it("does not resume a DONE process on the next tick", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnPid(kernel, "notepad");
    kernel.closeApp(pid);

    kernel.tick();
    kernel.tick();

    const process = kernel
      .getSnapshot()
      .kernel.processes.find((candidate) => candidate.pid === pid);

    expect(process?.state).toBe("DONE");
    expect(process?.cpuTicks).toBe(0);
    expect(process?.remainingTicks).toBe(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBeNull();
  });
});
