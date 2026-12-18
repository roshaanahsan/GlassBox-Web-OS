import { describe, expect, it } from "vitest";

import { createKernel, type KernelFacade } from "../../src/kernel/kernel";
import { createScheduler } from "../../src/kernel/scheduler";
import { createPriorityScheduler } from "../../src/kernel/scheduler/priority";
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
  priority: number,
  arrivalTick = 0,
  state: SchedulableProcess["state"] = "READY",
): SchedulableProcess {
  return { pid, state, priority, remainingTicks: 10, arrivalTick };
}

describe("priority strategy", () => {
  it("picks the lowest numeric priority regardless of queue order", () => {
    const scheduler = createPriorityScheduler();
    const ready = [schedulable(4, 6), schedulable(2, 1), schedulable(3, 3)];

    expect(scheduler.pickNext(ready, { tick: 1, quantumTicks: 4 })?.pid).toBe(2);
  });

  it("breaks ties by arrival tick, then PID", () => {
    const scheduler = createPriorityScheduler();
    const ready = [schedulable(9, 3, 5), schedulable(7, 3, 2), schedulable(5, 3, 2)];

    expect(scheduler.pickNext(ready, { tick: 6, quantumTicks: 4 })?.pid).toBe(5);
  });

  it("ignores processes that are not READY", () => {
    const scheduler = createPriorityScheduler();

    expect(
      scheduler.pickNext([schedulable(1, 0, 0, "RUNNING"), schedulable(2, 5)], {
        tick: 1,
        quantumTicks: 4,
      })?.pid,
    ).toBe(2);
  });

  it("preempts only for a strictly higher priority", () => {
    const scheduler = createPriorityScheduler();
    const running = schedulable(1, 3, 0, "RUNNING");

    expect(
      scheduler.shouldPreempt(running, [schedulable(2, 2)], {
        tick: 5,
        quantumTicks: 4,
      }),
    ).toBe(true);
    expect(
      scheduler.shouldPreempt(running, [schedulable(2, 3)], {
        tick: 5,
        quantumTicks: 4,
      }),
    ).toBe(false);
    expect(
      scheduler.shouldPreempt(running, [schedulable(2, 8)], {
        tick: 5,
        quantumTicks: 4,
      }),
    ).toBe(false);
  });

  it("returns null when nothing is ready", () => {
    expect(createPriorityScheduler().pickNext([], { tick: 1, quantumTicks: 4 })).toBeNull();
  });

  it("is built by the factory", () => {
    expect(createScheduler("PRIORITY").algorithm).toBe("PRIORITY");
  });
});

describe("priority dispatch", () => {
  it("runs the most important ready process first", () => {
    const kernel = createKernel({ defaultScheduler: "PRIORITY" });
    kernel.boot();
    okPid(kernel, "notepad", LONG_BURST); // priority 4
    const urgent = okPid(kernel, "calculator", LONG_BURST); // priority 2

    kernel.tick();

    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(urgent);
    expect(eventsOf(kernel, "process:dispatched").map((event) => event.payload.pid)).toEqual([
      urgent,
    ]);
  });

  it("preempts the running process when a higher priority becomes ready", () => {
    const kernel = createKernel({ defaultScheduler: "PRIORITY" });
    kernel.boot();
    const low = okPid(kernel, "notepad", LONG_BURST); // priority 4
    kernel.tick();
    const high = okPid(kernel, "calculator", LONG_BURST); // priority 2

    kernel.tick();

    expect(
      eventsOf(kernel, "process:preempted").map((event) => [
        event.tick,
        event.payload.pid,
        event.payload.reason,
      ]),
    ).toEqual([[2, low, "higher-priority"]]);
    expect(
      eventsOf(kernel, "process:dispatched").map((event) => [event.tick, event.payload.pid]),
    ).toEqual([
      [1, low],
      [2, high],
    ]);
    expect(kernel.getSnapshot().kernel.cpuTimeline.map((slice) => slice.pid)).toEqual([low, high]);
  });

  it("does not preempt on an equal priority", () => {
    const kernel = createKernel({ defaultScheduler: "PRIORITY" });
    kernel.boot();
    const first = okPid(kernel, "terminal", LONG_BURST); // priority 3
    kernel.tick();
    okPid(kernel, "terminal", LONG_BURST); // same priority, later arrival
    kernel.tick();

    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(first);
    const running = kernel.getSnapshot().kernel.processes.find((process) => process.pid === first);
    expect(running?.cpuTicks).toBe(2);
  });

  it("never slices by quantum while Priority is active", () => {
    const kernel = createKernel({ defaultScheduler: "PRIORITY" });
    kernel.boot();
    const pid = okPid(kernel, "terminal", LONG_BURST);

    for (let step = 0; step < 12; step += 1) {
      kernel.tick();
    }

    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(pid);
    expect(
      kernel.getSnapshot().kernel.processes.find((process) => process.pid === pid)?.cpuTicks,
    ).toBe(12);
  });

  it("documents starvation: a stream of higher-priority work can starve low priority", () => {
    const kernel = createKernel({ defaultScheduler: "PRIORITY" });
    kernel.boot();
    okPid(kernel, "terminal", { burstTicks: 1000, idleTicks: 0 }); // priority 3
    const low = okPid(kernel, "files", { burstTicks: 100, idleTicks: 0 }); // priority 5

    for (let step = 0; step < 20; step += 1) {
      kernel.tick();
    }

    const starved = kernel.getSnapshot().kernel.processes.find((process) => process.pid === low);

    expect(starved?.state).toBe("READY");
    expect(starved?.cpuTicks).toBe(0);
  });
});

describe("live scheduler switch", () => {
  it("emits scheduler:changed and logs the switch", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    kernel.tick();

    kernel.setScheduler("PRIORITY");

    const changed = eventsOf(kernel, "scheduler:changed");

    expect(changed).toHaveLength(1);
    expect(changed[0]?.payload).toEqual({
      from: "ROUND_ROBIN",
      to: "PRIORITY",
    });
    expect(
      kernel
        .getEvents()
        .filter(
          (event) =>
            event.type === "kernel:log" &&
            event.payload.source === "scheduler" &&
            event.payload.message.includes("switched from ROUND_ROBIN"),
        ),
    ).toHaveLength(1);
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("PRIORITY");
  });

  it("re-evaluates immediately when switching to Priority", () => {
    const kernel = createKernel();
    kernel.boot();
    const low = okPid(kernel, "notepad", LONG_BURST); // priority 4
    kernel.tick();
    okPid(kernel, "calculator", LONG_BURST); // priority 2, waiting

    kernel.setScheduler("PRIORITY");

    expect(
      eventsOf(kernel, "process:preempted").map((event) => [
        event.payload.pid,
        event.payload.reason,
      ]),
    ).toEqual([[low, "scheduler-switch"]]);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBeNull();
    expect(
      eventsOf(kernel, "process:state-changed").some(
        (event) =>
          event.payload.pid === low &&
          event.payload.from === "RUNNING" &&
          event.payload.to === "READY" &&
          event.payload.reason === "scheduler-switch",
      ),
    ).toBe(true);
  });

  it("keeps the current process when Priority finds nothing more important", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "calculator", LONG_BURST); // priority 2
    kernel.tick();
    okPid(kernel, "notepad", LONG_BURST); // priority 4, lower

    kernel.setScheduler("PRIORITY");

    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(pid);
  });

  it("does not force a preemption when switching away from Priority", () => {
    const kernel = createKernel({ defaultScheduler: "PRIORITY" });
    kernel.boot();
    const high = okPid(kernel, "calculator", LONG_BURST); // priority 2
    okPid(kernel, "notepad", LONG_BURST); // priority 4
    kernel.tick();

    kernel.setScheduler("ROUND_ROBIN");

    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(high);
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("ROUND_ROBIN");
  });

  it("applies Round Robin at the next scheduling point after a switch", () => {
    const kernel = createKernel({ defaultScheduler: "PRIORITY" });
    kernel.boot();
    const high = okPid(kernel, "calculator", LONG_BURST);
    kernel.tick();
    kernel.setScheduler("ROUND_ROBIN");

    kernel.tick(); // still one tick into a fresh-enough quantum

    expect(eventsOf(kernel, "process:preempted")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.scheduler.currentPid).toBe(high);
  });

  it("ignores a switch to an algorithm that has not landed yet", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(() => {
      kernel.setScheduler("SJF");
    }).not.toThrow();

    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("ROUND_ROBIN");
    expect(
      kernel
        .getEvents()
        .filter(
          (event) =>
            event.type === "kernel:log" &&
            event.payload.level === "warn" &&
            event.payload.message.includes("K-008"),
        ),
    ).toHaveLength(1);
  });

  it("does nothing when the algorithm is already active", () => {
    const kernel = createKernel();
    kernel.boot();

    kernel.setScheduler("ROUND_ROBIN");

    expect(eventsOf(kernel, "scheduler:changed")).toHaveLength(0);
  });

  it("restores the configured algorithm on reset", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.setScheduler("PRIORITY");
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("PRIORITY");

    kernel.reset();

    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("ROUND_ROBIN");
  });
});
