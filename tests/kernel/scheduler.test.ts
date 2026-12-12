import { describe, expect, it } from "vitest";

import { createKernel, type KernelFacade } from "../../src/kernel/kernel";
import { createScheduler } from "../../src/kernel/scheduler";
import { createRoundRobinScheduler } from "../../src/kernel/scheduler/round-robin";
import { DEFAULT_QUANTUM_TICKS } from "../../src/shared/constants";
import type {
  AppKind,
  KernelEventOf,
  KernelEventType,
  Pid,
  SchedulableProcess,
  SpawnOptions,
} from "../../src/shared/contracts";

function okPid(
  kernel: KernelFacade,
  kind: AppKind,
  options: SpawnOptions = {},
): Pid {
  const result = kernel.spawnApp(kind, options);

  if (!result.ok) {
    throw new Error(`spawn failed: ${result.error.message}`);
  }

  return result.pid;
}

function eventsOf<T extends KernelEventType>(
  kernel: KernelFacade,
  type: T,
): KernelEventOf<T>[] {
  return kernel
    .getEvents()
    .filter((event): event is KernelEventOf<T> => event.type === type);
}

/** A process that will not finish its burst during the test. */
const LONG_BURST: SpawnOptions = { burstTicks: 100, idleTicks: 0 };

function schedulable(pid: Pid, state: SchedulableProcess["state"]): SchedulableProcess {
  return {
    pid,
    state,
    priority: 3,
    remainingTicks: 10,
    arrivalTick: 0,
  };
}

describe("scheduler factory", () => {
  it("builds the Round Robin strategy", () => {
    expect(createScheduler("ROUND_ROBIN").algorithm).toBe("ROUND_ROBIN");
  });

  it("builds the Priority strategy", () => {
    expect(createScheduler("PRIORITY").algorithm).toBe("PRIORITY");
  });

  it("fails loudly for strategies that arrive in later tasks", () => {
    expect(() => createScheduler("SJF")).toThrow(/K-008/);
  });
});

describe("round robin strategy", () => {
  it("picks the first ready process in queue order", () => {
    const scheduler = createRoundRobinScheduler();
    const ready = [schedulable(4, "READY"), schedulable(2, "READY")];

    expect(
      scheduler.pickNext(ready, { tick: 1, quantumTicks: 4 })?.pid,
    ).toBe(4);
  });

  it("never claims preemption; the quantum belongs to the kernel", () => {
    const scheduler = createRoundRobinScheduler();

    expect(
      scheduler.shouldPreempt(schedulable(1, "RUNNING"), [], {
        tick: 9,
        quantumTicks: 4,
      }),
    ).toBe(false);
  });

  it("returns null when nothing is ready", () => {
    expect(
      createRoundRobinScheduler().pickNext([], { tick: 1, quantumTicks: 4 }),
    ).toBeNull();
  });
});

describe("kernel dispatch", () => {
  it("dispatches exactly one ready process per tick and runs it", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "terminal", LONG_BURST);

    kernel.tick();

    const snapshot = kernel.getSnapshot().kernel;
    const process = snapshot.processes.find((candidate) => candidate.pid === pid);

    expect(process?.state).toBe("RUNNING");
    expect(process?.cpuTicks).toBe(1);
    expect(snapshot.scheduler.currentPid).toBe(pid);
    expect(snapshot.cpuTimeline.at(-1)).toEqual({ tick: 1, pid });
    expect(eventsOf(kernel, "process:dispatched")).toHaveLength(1);
  });

  it("rotates three processes every four ticks", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "terminal", LONG_BURST);

    for (let step = 0; step < 13; step += 1) {
      kernel.tick();
    }

    expect(
      eventsOf(kernel, "process:dispatched").map((event) => [
        event.tick,
        event.payload.pid,
      ]),
    ).toEqual([
      [1, 1],
      [5, 2],
      [9, 3],
      [13, 1],
    ]);
    expect(kernel.getSnapshot().kernel.scheduler.quantumTicks).toBe(
      DEFAULT_QUANTUM_TICKS,
    );
  });

  it("honours a configured quantum", () => {
    const kernel = createKernel({ defaultQuantumTicks: 2 });
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "terminal", LONG_BURST);

    for (let step = 0; step < 7; step += 1) {
      kernel.tick();
    }

    expect(
      eventsOf(kernel, "process:dispatched").map((event) => [
        event.tick,
        event.payload.pid,
      ]),
    ).toEqual([
      [1, 1],
      [3, 2],
      [5, 1],
      [7, 2],
    ]);
  });

  it("preempts on quantum expiry and re-queues the process once at the tail", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "terminal", LONG_BURST);

    for (let step = 0; step < 5; step += 1) {
      kernel.tick();
    }

    const preempted = eventsOf(kernel, "process:preempted");

    expect(preempted).toHaveLength(1);
    expect(preempted[0]).toMatchObject({
      tick: 5,
      payload: { pid: 1, reason: "quantum" },
    });
    expect(
      eventsOf(kernel, "process:state-changed").filter(
        (event) =>
          event.payload.pid === 1 &&
          event.payload.from === "RUNNING" &&
          event.payload.to === "READY",
      ).map((event) => event.payload.reason),
    ).toEqual(["quantum-expired"]);

    const scheduler = kernel.getSnapshot().kernel.scheduler;
    expect(scheduler.readyQueue).toEqual([3, 1]);
    expect(scheduler.currentPid).toBe(2);
  });

  it("never duplicates a ready-queue entry", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "notepad", LONG_BURST);
    okPid(kernel, "files", LONG_BURST);

    for (let step = 0; step < 40; step += 1) {
      kernel.tick();

      const { readyQueue, currentPid } = kernel.getSnapshot().kernel.scheduler;

      expect(new Set(readyQueue).size).toBe(readyQueue.length);
      expect(readyQueue).not.toContain(currentPid);
      expect(readyQueue.length).toBeLessThanOrEqual(3);
    }
  });

  it("records an idle slice when nothing is ready", () => {
    const kernel = createKernel();
    kernel.boot();

    kernel.tick();

    const snapshot = kernel.getSnapshot().kernel;

    expect(snapshot.cpuTimeline).toEqual([{ tick: 1, pid: null }]);
    expect(snapshot.stats.cpuIdleTicks).toBe(1);
    expect(snapshot.stats.cpuBusyTicks).toBe(0);
    expect(snapshot.scheduler.currentPid).toBeNull();
    expect(eventsOf(kernel, "process:dispatched")).toHaveLength(0);
  });

  it("leaves a sleeping process out of the CPU until its wake tick", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "terminal", { burstTicks: 1, idleTicks: 3 });

    for (let step = 0; step < 4; step += 1) {
      kernel.tick();
    }

    expect(
      kernel.getSnapshot().kernel.cpuTimeline.map((slice) => slice.pid),
    ).toEqual([pid, null, null, pid]);
  });

  it("counts one context switch per dispatch", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "terminal", LONG_BURST);

    for (let step = 0; step < 5; step += 1) {
      kernel.tick();
    }

    expect(kernel.getSnapshot().kernel.stats.contextSwitches).toBe(2);
  });

  it("does not emit scheduler:changed without an actual switch", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);

    for (let step = 0; step < 6; step += 1) {
      kernel.tick();
    }

    expect(eventsOf(kernel, "scheduler:changed")).toHaveLength(0);
  });

  it("clears the scheduler on reset", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    kernel.tick();

    kernel.reset();

    const snapshot = kernel.getSnapshot().kernel;

    expect(snapshot.scheduler.currentPid).toBeNull();
    expect(snapshot.scheduler.readyQueue).toEqual([]);
    expect(snapshot.processes).toHaveLength(0);
    expect(snapshot.cpuTimeline).toEqual([]);
  });
});
