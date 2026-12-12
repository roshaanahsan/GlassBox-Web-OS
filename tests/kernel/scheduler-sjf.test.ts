import { describe, expect, it } from "vitest";

import { createKernel, type KernelFacade } from "../../src/kernel/kernel";
import { createScheduler } from "../../src/kernel/scheduler";
import { createSjfScheduler } from "../../src/kernel/scheduler/sjf";
import type {
  AppKind,
  KernelEventOf,
  KernelEventType,
  Pid,
  SchedulableProcess,
  SpawnOptions,
} from "../../src/shared/contracts";

function okPid(kernel: KernelFacade, kind: AppKind, options: SpawnOptions = {}): Pid {
  const result = kernel.spawnApp(kind, options);

  if (!result.ok) {
    throw new Error(`spawn failed: ${result.error.message}`);
  }

  return result.pid;
}

function eventsOf<T extends KernelEventType>(kernel: KernelFacade, type: T): KernelEventOf<T>[] {
  return kernel.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

/** A process that will not finish its burst during the test. */
const LONG_BURST: SpawnOptions = { burstTicks: 100, idleTicks: 0 };

function schedulable(
  pid: Pid,
  remainingTicks: number,
  arrivalTick = 0,
  state: SchedulableProcess["state"] = "READY",
): SchedulableProcess {
  return { pid, state, priority: 3, remainingTicks, arrivalTick };
}

describe("sjf strategy", () => {
  it("picks the smallest remaining burst", () => {
    const scheduler = createSjfScheduler();
    const ready = [schedulable(4, 9), schedulable(2, 2), schedulable(3, 5)];

    expect(scheduler.pickNext(ready, { tick: 1, quantumTicks: 4 })?.pid).toBe(2);
  });

  it("uses remaining burst, not the original job size", () => {
    const scheduler = createSjfScheduler();
    // PID 1 is a long job that has already run most of its work; PID 2 is a
    // fresh short job. With only the original sizes visible, 2 would win.
    const ready = [schedulable(1, 1), schedulable(2, 3)];

    expect(scheduler.pickNext(ready, { tick: 7, quantumTicks: 4 })?.pid).toBe(1);
  });

  it("breaks ties by arrival tick, then PID", () => {
    const scheduler = createSjfScheduler();
    const ready = [schedulable(9, 4, 5), schedulable(7, 4, 2), schedulable(5, 4, 2)];

    expect(scheduler.pickNext(ready, { tick: 6, quantumTicks: 4 })?.pid).toBe(5);
  });

  it("ignores processes that are not READY", () => {
    const scheduler = createSjfScheduler();

    expect(
      scheduler.pickNext([schedulable(1, 1, 0, "RUNNING"), schedulable(2, 8)], {
        tick: 1,
        quantumTicks: 4,
      })?.pid,
    ).toBe(2);
  });

  it("never claims preemption", () => {
    const scheduler = createSjfScheduler();

    expect(
      scheduler.shouldPreempt(schedulable(1, 10, 0, "RUNNING"), [schedulable(2, 1)], {
        tick: 3,
        quantumTicks: 4,
      }),
    ).toBe(false);
  });

  it("returns null when nothing is ready", () => {
    expect(createSjfScheduler().pickNext([], { tick: 1, quantumTicks: 4 })).toBeNull();
  });

  it("is built by the factory", () => {
    expect(createScheduler("SJF").algorithm).toBe("SJF");
  });
});

describe("sjf dispatch", () => {
  it("runs the shortest ready process first, independent of spawn order", () => {
    const kernel = createKernel({ defaultScheduler: "SJF" });
    kernel.boot();
    okPid(kernel, "notepad", { burstTicks: 10, idleTicks: 0 });
    const shortest = okPid(kernel, "files", { burstTicks: 2, idleTicks: 0 });

    kernel.tick();

    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(shortest);
    expect(eventsOf(kernel, "process:dispatched").map((event) => event.payload.pid)).toEqual([
      shortest,
    ]);
  });

  it("does not preempt a running process when a shorter job arrives", () => {
    const kernel = createKernel({ defaultScheduler: "SJF" });
    kernel.boot();
    const running = okPid(kernel, "notepad", LONG_BURST);
    kernel.tick();
    okPid(kernel, "calculator", { burstTicks: 2, idleTicks: 0 });

    kernel.tick();

    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(running);
    expect(
      kernel.getSnapshot().kernel.processes.find((process) => process.pid === running)?.cpuTicks,
    ).toBe(2);
  });

  it("never slices by quantum while SJF is active", () => {
    const kernel = createKernel({ defaultScheduler: "SJF" });
    kernel.boot();
    const pid = okPid(kernel, "notepad", LONG_BURST);

    for (let step = 0; step < 12; step += 1) {
      kernel.tick();
    }

    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(pid);
    expect(
      kernel.getSnapshot().kernel.processes.find((process) => process.pid === pid)?.cpuTicks,
    ).toBe(12);
  });

  it("differs from Round Robin on the same workload", () => {
    const workload: ReadonlyArray<[AppKind, SpawnOptions]> = [
      ["notepad", { burstTicks: 10, idleTicks: 0 }],
      ["files", { burstTicks: 2, idleTicks: 0 }],
    ];

    const roundRobin = createKernel({ defaultScheduler: "ROUND_ROBIN" });
    const sjf = createKernel({ defaultScheduler: "SJF" });

    for (const kernel of [roundRobin, sjf]) {
      kernel.boot();
      for (const [kind, options] of workload) {
        okPid(kernel, kind, options);
      }
      kernel.tick();
    }

    expect(eventsOf(roundRobin, "process:dispatched")[0]?.payload.pid).toBe(1);
    expect(eventsOf(sjf, "process:dispatched")[0]?.payload.pid).toBe(2);
  });
});

describe("switch to sjf", () => {
  it("emits scheduler:changed without forcing a preemption", () => {
    const kernel = createKernel();
    kernel.boot();
    const running = okPid(kernel, "notepad", LONG_BURST);
    kernel.tick();

    kernel.setScheduler("SJF");

    expect(eventsOf(kernel, "scheduler:changed").map((event) => event.payload)).toEqual([
      { from: "ROUND_ROBIN", to: "SJF" },
    ]);
    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(running);
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("SJF");
  });

  it("restores the configured algorithm on reset", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.setScheduler("SJF");
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("SJF");

    kernel.reset();

    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("ROUND_ROBIN");
  });
});
