import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import type { AppKind, Pid } from "../../src/shared/contracts";
import { createInvariantMonitor, type InvariantMonitor } from "../contract/invariants";

type Kernel = ReturnType<typeof createKernel>;

const APP_KINDS: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

function spawnOk(kernel: Kernel, kind: AppKind): Pid {
  const result = kernel.spawnApp(kind);

  if (!result.ok) {
    throw new Error(`Spawn of ${kind} failed: ${result.error.code} ${result.error.message}`);
  }

  return result.pid;
}

function tickChecked(kernel: Kernel, monitor: InvariantMonitor, ticks: number): void {
  for (let index = 0; index < ticks; index += 1) {
    kernel.tick();
    monitor.check();
  }
}

describe("end-to-end kernel scenario", () => {
  it("walks boot, five apps, scheduler switches, memory pressure, deadlock, kill, and reset", () => {
    const kernel = createKernel();
    const monitor = createInvariantMonitor(kernel);

    // Boot: clean machine with only the boot event and free memory.
    kernel.boot();
    monitor.check();

    let snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.booted).toBe(true);
    expect(snapshot.tick).toBe(0);
    expect(snapshot.processes).toEqual([]);
    expect(snapshot.memory.freeFrames).toBe(16);
    expect(kernel.getEvents().map((event) => event.type)).toEqual(["kernel:booted"]);

    // Spawn all five demo apps: 9 frames used across 5 processes.
    const appPids = APP_KINDS.map((kind) => spawnOk(kernel, kind));
    monitor.check();

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.processes).toHaveLength(5);
    expect(snapshot.memory.usedFrames).toBe(9);
    expect(snapshot.stats.processesCreated).toBe(5);

    tickChecked(kernel, monitor, 10);
    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.tick).toBe(10);
    expect(snapshot.cpuTimeline).toHaveLength(10);
    expect(snapshot.stats.cpuBusyTicks + snapshot.stats.cpuIdleTicks).toBe(10);
    expect(APP_KINDS.every((_, index) => appPids[index] !== undefined)).toBe(true);

    // Live scheduler switches at scheduling points.
    kernel.setScheduler("PRIORITY");
    monitor.check();
    tickChecked(kernel, monitor, 5);
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("PRIORITY");

    kernel.setScheduler("SJF");
    monitor.check();
    tickChecked(kernel, monitor, 5);
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("SJF");

    kernel.setScheduler("ROUND_ROBIN");
    monitor.check();
    tickChecked(kernel, monitor, 5);
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("ROUND_ROBIN");

    expect(kernel.getEvents().filter((event) => event.type === "scheduler:changed")).toHaveLength(
      3,
    );

    // Memory pressure: three more task managers use 6 frames (15 total); the
    // fourth needs two frames with only one free, so FIFO swaps a page out.
    for (let index = 0; index < 3; index += 1) {
      spawnOk(kernel, "task-manager");
      monitor.check();
    }

    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(15);
    spawnOk(kernel, "task-manager");
    monitor.check();

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.memory.usedFrames).toBe(16);
    expect(snapshot.memory.freeFrames).toBe(0);
    expect(snapshot.memory.swapUsedMB).toBeGreaterThan(0);

    // Tick until the swapped-out page of PID 1 faults and is swapped back in.
    let sawFaultAndSwapIn = false;

    for (let index = 0; index < 40 && !sawFaultAndSwapIn; index += 1) {
      kernel.tick();
      monitor.check();
      snapshot = kernel.getSnapshot().kernel;
      sawFaultAndSwapIn = snapshot.memory.pageFaults > 0 && snapshot.memory.swapsIn > 0;
    }

    expect(sawFaultAndSwapIn).toBe(true);

    // Forced deadlock: detect, freeze, recover, and keep every invariant.
    expect(kernel.injectChaos("force-deadlock").ok).toBe(true);
    monitor.check();

    let sawCycle = false;

    for (let index = 0; index < 200; index += 1) {
      kernel.tick();
      monitor.check();
      snapshot = kernel.getSnapshot().kernel;

      if (snapshot.deadlock.detected) {
        sawCycle = true;
      }

      if (snapshot.stats.deadlocksRecovered > 0) {
        break;
      }
    }

    expect(sawCycle).toBe(true);

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.deadlock.detected).toBe(false);
    expect(snapshot.stats.deadlocksDetected).toBe(1);
    expect(snapshot.stats.deadlocksRecovered).toBe(1);

    const deadlockVictim = snapshot.processes.find(
      (process) => process.pid === snapshot.deadlock.victimPid,
    );
    expect(deadlockVictim?.state).toBe("DONE");
    expect(deadlockVictim?.exitReason).toBe("deadlock");

    // Kill a live app through the client; its memory frees immediately.
    const target = kernel
      .getSnapshot()
      .kernel.processes.find(
        (process) => process.kind === "calculator" && process.state !== "DONE",
      );
    expect(target).toBeDefined();

    expect(kernel.closeApp(target?.pid as Pid).ok).toBe(true);
    monitor.check();

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.processes.find((process) => process.pid === target?.pid)?.state).toBe("DONE");
    expect(snapshot.memory.frames.filter((frame) => frame.ownerPid === target?.pid)).toHaveLength(
      0,
    );
    expect(snapshot.stats.processesCompleted).toBeGreaterThanOrEqual(1);

    // Tick past the DONE retention window so finished rows are reaped cleanly.
    tickChecked(kernel, monitor, 25);
    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.processes.some((process) => process.state === "DONE")).toBe(false);

    // Reset returns to a fresh boot while keeping seq monotonic.
    const seqBeforeReset = snapshot.lastEventSeq;
    kernel.reset();
    monitor.resetBaseline();
    monitor.check();

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.booted).toBe(true);
    expect(snapshot.tick).toBe(0);
    expect(snapshot.processes).toEqual([]);
    expect(snapshot.scheduler.algorithm).toBe("ROUND_ROBIN");
    expect(snapshot.memory.usedFrames).toBe(0);
    expect(snapshot.memory.swapUsedMB).toBe(0);
    expect(snapshot.memory.policy).toBe("FIFO");
    expect(snapshot.deadlock).toMatchObject({
      detected: false,
      cycle: [],
      resources: [],
      victimPid: null,
      recoveredAtTick: null,
    });
    expect(snapshot.stats.processesCreated).toBe(0);
    expect(snapshot.lastEventSeq).toBeGreaterThan(seqBeforeReset);

    const afterResetTypes = kernel.getEvents().map((event) => event.type);
    expect(afterResetTypes).toEqual(["kernel:reset", "kernel:booted"]);

    tickChecked(kernel, monitor, 8);
    expect(kernel.getSnapshot().kernel.processes).toEqual([]);
    expect(kernel.getSnapshot().kernel.stats.processesCreated).toBe(0);
  });
});
