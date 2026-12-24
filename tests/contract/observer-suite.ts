import { describe, expect, it } from "vitest";

import { SPEED_DEFAULT, SPEED_MAX, SPEED_MIN } from "../../src/shared/constants";
import type {
  AppKind,
  KernelClient,
  KernelEvent,
  Pid,
  SyscallName,
  SyscallResult,
} from "../../src/shared/contracts";
import { assertObserverInvariants } from "./invariants";

export const APP_KINDS: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

export interface ContractKernel extends KernelClient {
  boot(): void;
  tick(): void;
}

export type ClockControlOwner = "kernel" | "runtime";

export interface ObserverSuiteOptions {
  /**
   * Real kernel: pause/step/speed are runtime-owned no-ops on the facade
   * (ARCHITECTURE.md §6.3). The mock kernel owns them directly. See
   * docs/logs/kernel.md K-021 deviations.
   */
  clockControls?: ClockControlOwner;
}

export function pidOf(result: { ok: boolean; pid?: Pid }): Pid {
  if (!result.ok || result.pid === undefined) {
    throw new Error("Expected spawn to succeed.");
  }

  return result.pid;
}

export function expectOk<K extends SyscallName>(result: SyscallResult<K>): void {
  if (!result.ok) {
    throw new Error(`Expected syscall to succeed, got ${result.error.code}.`);
  }
}

/**
 * The reusable observer contract suite, run against both the mock kernel and
 * the real kernel facade. The only parameterised branch is the documented
 * owner of pause/step/speed (runtime for the real facade, kernel for the mock).
 */
export function runObserverContractSuite(
  label: string,
  createKernel: () => ContractKernel,
  options: ObserverSuiteOptions = {},
): void {
  const clockControls = options.clockControls ?? "kernel";

  describe(`${label} observer contract`, () => {
    it("boots once and returns a stable snapshot between changes", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.boot();

      const first = kernel.getSnapshot();
      expect(kernel.getSnapshot()).toBe(first);
      expect(first.kernel.booted).toBe(true);
      expect(first.kernel.tick).toBe(0);

      kernel.tick();
      expect(kernel.getSnapshot()).not.toBe(first);
      assertObserverInvariants(kernel);
    });

    it("spawns, lists, and kills processes through the client", () => {
      const kernel = createKernel();
      kernel.boot();
      const spawned = kernel.spawnApp("terminal");
      const pid = pidOf(spawned);

      let snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.processes).toHaveLength(1);
      expect(snapshot.processes[0]?.pid).toBe(pid);
      expect(snapshot.processes[0]?.state).toBe("READY");
      expect(snapshot.memory.usedFrames).toBeGreaterThan(0);
      expect(snapshot.scheduler.readyQueue).toContain(pid);

      const listed = kernel.syscall(pid, "listProcesses", {});
      expectOk(listed);
      if (!listed.ok) {
        throw new Error("listProcesses failed.");
      }
      expect(listed.data.processes.map((process) => process.pid)).toContain(pid);

      expectOk(kernel.closeApp(pid));
      snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.processes[0]?.state).toBe("DONE");
      expect(snapshot.scheduler.readyQueue).not.toContain(pid);
      expect(snapshot.memory.frames.some((frame) => frame.ownerPid === pid)).toBe(false);

      expectOk(kernel.closeApp(pid));
      assertObserverInvariants(kernel);
    });

    it("supports pause, step, resume, and speed clamping", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.spawnApp("calculator");
      kernel.pause();

      const before = kernel.getSnapshot().kernel.tick;

      if (clockControls === "kernel") {
        kernel.tick();
        expect(kernel.getSnapshot().kernel.tick).toBe(before);

        kernel.step();
        expect(kernel.getSnapshot().kernel.tick).toBe(before + 1);
        kernel.step();
        expect(kernel.getSnapshot().kernel.tick).toBe(before + 2);

        kernel.resume();
        kernel.tick();
        expect(kernel.getSnapshot().kernel.tick).toBe(before + 3);

        kernel.setSpeed(100);
        expect(kernel.getSnapshot().speed).toBe(SPEED_MAX);
        kernel.setSpeed(0);
        expect(kernel.getSnapshot().speed).toBe(SPEED_MIN);
      } else {
        // Documented deviation: the real kernel facade leaves clock control to
        // RuntimeController/ClockDriver, so these calls are intentional no-ops
        // and tick() still advances. The runtime overlay is tested in
        // tests/ui/runtime.test.tsx.
        expect(kernel.getSnapshot().paused).toBe(false);
        kernel.tick();
        expect(kernel.getSnapshot().kernel.tick).toBe(before + 1);

        kernel.step();
        expect(kernel.getSnapshot().kernel.tick).toBe(before + 1);

        kernel.resume();
        kernel.tick();
        expect(kernel.getSnapshot().kernel.tick).toBe(before + 2);

        kernel.setSpeed(100);
        expect(kernel.getSnapshot().speed).toBe(SPEED_DEFAULT);
        kernel.setSpeed(0);
        expect(kernel.getSnapshot().speed).toBe(SPEED_DEFAULT);
        expect(kernel.getSnapshot().paused).toBe(false);
      }

      assertObserverInvariants(kernel);
    });

    it("publishes events and supports unsubscribing listeners", () => {
      const kernel = createKernel();
      kernel.boot();
      const events: KernelEvent[] = [];
      let snapshotChanges = 0;

      const unsubscribeEvents = kernel.subscribeEvents((event) => {
        events.push(event);
      });
      const unsubscribeSnapshots = kernel.subscribe(() => {
        snapshotChanges += 1;
      });

      const pid = pidOf(kernel.spawnApp("notepad"));
      expect(snapshotChanges).toBeGreaterThan(0);
      expect(events.some((event) => event.type === "process:created")).toBe(true);

      const eventCount = events.length;
      const changeCount = snapshotChanges;
      unsubscribeEvents();
      unsubscribeSnapshots();
      kernel.closeApp(pid);
      kernel.tick();

      expect(events.length).toBe(eventCount);
      expect(snapshotChanges).toBe(changeCount);
      assertObserverInvariants(kernel);
    });

    it("returns the newest events in chronological order", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.spawnApp("terminal");
      kernel.spawnApp("notepad");

      const all = kernel.getEvents();
      const newest = kernel.getEvents(3);
      expect(newest).toHaveLength(3);
      expect(newest).toEqual(all.slice(-3));

      for (let index = 1; index < newest.length; index += 1) {
        expect(newest[index]!.seq).toBeGreaterThan(newest[index - 1]!.seq);
      }

      expect(kernel.getEvents(0)).toEqual([]);
    });

    it("resets to a clean boot", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.spawnApp("terminal");
      kernel.spawnApp("notepad");
      kernel.tick();
      kernel.injectChaos("memory-leak");
      kernel.setScheduler("PRIORITY");
      kernel.setPageReplacement("LRU");
      kernel.reset();

      const snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.booted).toBe(true);
      expect(snapshot.tick).toBe(0);
      expect(snapshot.processes).toEqual([]);
      expect(snapshot.scheduler.readyQueue).toEqual([]);
      expect(snapshot.scheduler.currentPid).toBeNull();
      expect(snapshot.memory.usedFrames).toBe(0);
      expect(snapshot.memory.swapUsedMB).toBe(0);
      expect(snapshot.stats.processesCreated).toBe(0);
      expect(snapshot.deadlock.detected).toBe(false);

      const eventTypes = kernel.getEvents().map((event) => event.type);
      expect(eventTypes).toContain("kernel:reset");
      expect(eventTypes).toContain("kernel:booted");
      assertObserverInvariants(kernel);
    });

    it("keeps invariants while ticking five apps", () => {
      const kernel = createKernel();
      kernel.boot();

      for (const kind of APP_KINDS) {
        expect(kernel.spawnApp(kind).ok).toBe(true);
      }

      for (let index = 0; index < 40; index += 1) {
        kernel.tick();
        assertObserverInvariants(kernel);
      }

      const snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.stats.processesCreated).toBe(APP_KINDS.length);
      expect(snapshot.cpuTimeline.length).toBe(40);
      expect(snapshot.stats.cpuBusyTicks + snapshot.stats.cpuIdleTicks).toBe(40);
      expect(snapshot.memory.usedFrames).toBeGreaterThan(0);
    });
  });
}
