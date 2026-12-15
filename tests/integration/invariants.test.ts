import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { DONE_RETENTION_TICKS } from "../../src/shared/constants";
import type { AppKind, KernelEventType, Pid } from "../../src/shared/contracts";
import { createInvariantMonitor, type InvariantMonitor } from "../contract/invariants";

type Kernel = ReturnType<typeof createKernel>;

const APP_KINDS: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

function spawnOk(kernel: Kernel, kind: AppKind, options?: Parameters<Kernel["spawnApp"]>[1]): Pid {
  const result = kernel.spawnApp(kind, options);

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

function eventTypes(kernel: Kernel): Set<KernelEventType> {
  return new Set(kernel.getEvents().map((event) => event.type));
}

describe("§16 invariants after every tick", () => {
  it("holds through app spawning, scheduler switches, and process kills", () => {
    const kernel = createKernel();
    kernel.boot();
    const monitor = createInvariantMonitor(kernel);
    monitor.check();

    for (const kind of APP_KINDS) {
      spawnOk(kernel, kind);
      monitor.check();
    }

    tickChecked(kernel, monitor, 8);

    for (const algorithm of ["PRIORITY", "SJF", "ROUND_ROBIN"] as const) {
      kernel.setScheduler(algorithm);
      monitor.check();
      tickChecked(kernel, monitor, 4);
      expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe(algorithm);
    }

    const victim = kernel.spawnApp("calculator");
    expect(victim.ok).toBe(true);
    if (victim.ok) {
      expect(kernel.closeApp(victim.pid).ok).toBe(true);
      monitor.check();
    }

    tickChecked(kernel, monitor, DONE_RETENTION_TICKS + 2);

    const snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.processes.some((process) => process.state === "DONE")).toBe(false);
    expect(snapshot.resources.map((resource) => resource.id)).toEqual(["R1", "R2", "R3"]);
  });

  it("holds through memory pressure, page faults, swapping, and policy changes", () => {
    const kernel = createKernel();
    kernel.boot();
    const monitor = createInvariantMonitor(kernel);

    // Eight task managers fill all 16 frames; the ninth forces two evictions.
    for (let index = 0; index < 8; index += 1) {
      spawnOk(kernel, "task-manager");
      monitor.check();
    }

    expect(kernel.getSnapshot().kernel.memory.freeFrames).toBe(0);

    spawnOk(kernel, "task-manager");
    monitor.check();

    expect(kernel.getSnapshot().kernel.memory.swapUsedMB).toBeGreaterThan(0);
    expect(kernel.getSnapshot().kernel.processes.some((process) => process.swappedPages > 0)).toBe(
      true,
    );

    // PID 1 accesses its swapped-out first page on its third executed tick.
    tickChecked(kernel, monitor, 6);

    const types = eventTypes(kernel);
    expect(types.has("memory:page-swapped-out")).toBe(true);
    expect(types.has("memory:page-fault")).toBe(true);
    expect(types.has("memory:page-swapped-in")).toBe(true);
    expect(kernel.getSnapshot().kernel.memory.pageFaults).toBeGreaterThan(0);
    expect(kernel.getSnapshot().kernel.memory.swapsIn).toBeGreaterThan(0);

    kernel.setPageReplacement("LRU");
    monitor.check();
    expect(kernel.getSnapshot().kernel.memory.policy).toBe("LRU");

    tickChecked(kernel, monitor, 8);

    // Closing a swapped process releases both its frames and its swap slots.
    expect(kernel.closeApp(1).ok).toBe(true);
    monitor.check();
    tickChecked(kernel, monitor, 4);
  });

  it("holds through OOM kills and fork-bomb pressure", () => {
    const small = createKernel({ memoryTotalMB: 128, swapTotalMB: 64 });
    small.boot();
    const smallMonitor = createInvariantMonitor(small);
    spawnOk(small, "terminal", { burstTicks: 1, idleTicks: 50 });
    expect(small.injectChaos("memory-leak").ok).toBe(true);
    smallMonitor.check();

    tickChecked(small, smallMonitor, 6);

    expect(small.getSnapshot().kernel.stats.oomKills).toBeGreaterThanOrEqual(1);
    expect(eventTypes(small).has("memory:oom")).toBe(true);
    expect(eventTypes(small).has("process:killed")).toBe(true);

    const bomb = createKernel();
    bomb.boot();
    const bombMonitor = createInvariantMonitor(bomb);
    expect(bomb.injectChaos("fork-bomb").ok).toBe(true);
    bombMonitor.check();

    tickChecked(bomb, bombMonitor, 20);

    const snapshot = bomb.getSnapshot().kernel;
    expect(snapshot.processes.some((process) => process.kind === "fork-bomb-child")).toBe(true);
    expect(snapshot.processes.length).toBeLessThanOrEqual(64);
    expect(eventTypes(bomb).has("process:created")).toBe(true);
  });

  it("holds through deadlock detection, freeze, and recovery", () => {
    const kernel = createKernel();
    kernel.boot();
    const monitor = createInvariantMonitor(kernel);
    expect(kernel.injectChaos("force-deadlock").ok).toBe(true);
    monitor.check();

    let sawCycle = false;
    let sawFreeze = false;

    for (let tick = 0; tick < 20; tick += 1) {
      kernel.tick();
      monitor.check();

      const deadlock = kernel.getSnapshot().kernel.deadlock;

      if (deadlock.detected) {
        sawCycle = true;

        if (
          deadlock.freezeUntilTick !== null &&
          kernel.getSnapshot().kernel.tick < deadlock.freezeUntilTick
        ) {
          sawFreeze = true;
        }
      }

      if (kernel.getSnapshot().kernel.stats.deadlocksRecovered > 0) {
        break;
      }
    }

    const snapshot = kernel.getSnapshot().kernel;
    expect(sawCycle).toBe(true);
    expect(sawFreeze).toBe(true);
    expect(snapshot.deadlock.detected).toBe(false);
    expect(snapshot.deadlock.cycle).toEqual([]);
    expect(snapshot.deadlock.resources).toEqual([]);
    expect(snapshot.deadlock.recoveredAtTick).not.toBeNull();
    expect(snapshot.stats.deadlocksDetected).toBe(1);
    expect(snapshot.stats.deadlocksRecovered).toBe(1);
    expect(eventTypes(kernel).has("deadlock:detected")).toBe(true);
    expect(eventTypes(kernel).has("deadlock:recovered")).toBe(true);

    tickChecked(kernel, monitor, 5);
  });

  it("holds through syscalls, filesystem changes, resource requests, and exits", () => {
    const kernel = createKernel();
    kernel.boot();
    const monitor = createInvariantMonitor(kernel);

    const worker = spawnOk(kernel, "terminal", { burstTicks: 100, idleTicks: 0 });
    kernel.tick();
    monitor.check();
    expect(kernel.getSnapshot().kernel.processes.find((row) => row.pid === worker)?.state).toBe(
      "RUNNING",
    );

    expect(kernel.syscall(worker, "mkdir", { path: "/tmp/k21" }).ok).toBe(true);
    const opened = kernel.syscall(worker, "open", { path: "/tmp/k21/notes.txt", mode: "w" });
    expect(opened.ok).toBe(true);

    if (opened.ok) {
      expect(
        kernel.syscall(worker, "write", { handle: opened.data.handle, data: "hello" }).ok,
      ).toBe(true);

      // write blocks the worker for FILE_IO_LATENCY_TICKS.
      monitor.check();
      kernel.tick();
      monitor.check();
      kernel.tick();
      monitor.check();
      expect(kernel.syscall(worker, "close", { handle: opened.data.handle }).ok).toBe(true);
    }

    expect(kernel.syscall(worker, "requestResource", { resourceId: "R1" }).ok).toBe(true);
    expect(kernel.syscall(worker, "releaseResource", { resourceId: "R1" }).ok).toBe(true);
    expect(kernel.syscall(worker, "unlink", { path: "/tmp/k21/notes.txt" }).ok).toBe(true);
    monitor.check();

    const types = eventTypes(kernel);
    expect(types.has("fs:directory-created")).toBe(true);
    expect(types.has("fs:file-created")).toBe(true);
    expect(types.has("fs:file-written")).toBe(true);
    expect(types.has("fs:file-deleted")).toBe(true);
    expect(types.has("resource:requested")).toBe(true);
    expect(types.has("resource:granted")).toBe(true);
    expect(types.has("resource:released")).toBe(true);
    expect(types.has("syscall:entered")).toBe(true);
    expect(types.has("syscall:exited")).toBe(true);

    // Normal exit frees frames, handles, and held resources on the same tick.
    expect(kernel.syscall(worker, "requestResource", { resourceId: "R2" }).ok).toBe(true);
    expect(kernel.syscall(worker, "exit", { code: 0 }).ok).toBe(true);
    monitor.check();
    expect(kernel.getSnapshot().kernel.processes.find((row) => row.pid === worker)?.state).toBe(
      "DONE",
    );

    tickChecked(kernel, monitor, DONE_RETENTION_TICKS + 1);
    expect(kernel.getSnapshot().kernel.processes.some((row) => row.pid === worker)).toBe(false);
  });

  it("holds through reset and subsequent ticks", () => {
    const kernel = createKernel();
    kernel.boot();
    const monitor = createInvariantMonitor(kernel);

    for (const kind of APP_KINDS) {
      spawnOk(kernel, kind);
    }

    tickChecked(kernel, monitor, 5);
    expect(kernel.injectChaos("memory-leak").ok).toBe(true);
    tickChecked(kernel, monitor, 5);
    expect(kernel.injectChaos("force-deadlock").ok).toBe(true);
    tickChecked(kernel, monitor, 6);

    kernel.reset();
    monitor.resetBaseline();
    monitor.check();

    const fresh = createKernel();
    fresh.boot();
    const freshSnapshot = fresh.getSnapshot().kernel;
    const resetSnapshot = kernel.getSnapshot().kernel;

    expect({ ...resetSnapshot, lastEventSeq: 0 }).toEqual({
      ...freshSnapshot,
      lastEventSeq: 0,
    });
    expect(resetSnapshot.lastEventSeq).toBeGreaterThan(0);

    tickChecked(kernel, monitor, 10);
    expect(kernel.getSnapshot().kernel.processes).toEqual([]);
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(0);
    expect(kernel.getSnapshot().kernel.memory.swapUsedMB).toBe(0);
  });
});
