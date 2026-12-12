import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createKernel, type KernelFacade } from "../../src/kernel/kernel";
import { createStats } from "../../src/kernel/stats/stats";
import { CPU_TIMELINE_LIMIT, DONE_RETENTION_TICKS } from "../../src/shared/constants";
import type {
  AppKind,
  KernelEventOf,
  KernelEventType,
  Pid,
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

const LONG_BURST: SpawnOptions = { burstTicks: 100, idleTicks: 0 };

describe("stats counters", () => {
  it("counts created processes and dispatches from events", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "notepad", LONG_BURST);

    for (let step = 0; step < 6; step += 1) {
      kernel.tick();
    }

    const stats = kernel.getSnapshot().kernel.stats;

    expect(stats.processesCreated).toBe(2);
    expect(stats.contextSwitches).toBe(eventsOf(kernel, "process:dispatched").length);
  });

  it("keeps busy and idle ticks equal to the clock", () => {
    const kernel = createKernel();
    kernel.boot();
    expect(kernel.getSnapshot().kernel.stats.cpuBusyTicks).toBe(0);

    for (let step = 0; step < 3; step += 1) {
      kernel.tick();
    }

    // Three idle ticks before anything is spawned.
    expect(kernel.getSnapshot().kernel.stats.cpuIdleTicks).toBe(3);

    okPid(kernel, "terminal", LONG_BURST);
    kernel.tick();

    const stats = kernel.getSnapshot().kernel.stats;

    expect(stats.cpuBusyTicks).toBe(1);
    expect(stats.cpuIdleTicks).toBe(3);
    expect(stats.cpuBusyTicks + stats.cpuIdleTicks).toBe(kernel.getSnapshot().kernel.tick);
  });

  it("does not count events for a failed spawn", () => {
    const kernel = createKernel({ maxProcesses: 1 });
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    const rejected = kernel.spawnApp("notepad");

    expect(rejected.ok).toBe(false);
    expect(kernel.getSnapshot().kernel.stats.processesCreated).toBe(1);
  });
});

describe("completion averages", () => {
  it("starts at zero and is never NaN before a completion", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.tick();

    const stats = kernel.getSnapshot().kernel.stats;

    expect(stats.processesCompleted).toBe(0);
    expect(stats.averageWaitTicks).toBe(0);
    expect(stats.averageTurnaroundTicks).toBe(0);
    expect(Number.isNaN(stats.averageWaitTicks)).toBe(false);
    expect(Number.isNaN(stats.averageTurnaroundTicks)).toBe(false);
  });

  it("accumulates wait and turnaround over completed processes", () => {
    const kernel = createKernel();
    kernel.boot();
    const first = okPid(kernel, "terminal", LONG_BURST);
    kernel.tick();
    const second = okPid(kernel, "notepad", LONG_BURST);
    kernel.tick();

    kernel.closeApp(second);
    kernel.closeApp(first);

    const stats = kernel.getSnapshot().kernel.stats;

    expect(stats.processesCompleted).toBe(2);
    // first waited 1 tick and ran; second waited 1 tick as well. Turnaround is
    // tick-at-termination minus arrival tick for each.
    expect(stats.averageWaitTicks).toBe(1);
    expect(stats.averageTurnaroundTicks).toBe(1.5);
  });

  it("keeps its counters after DONE processes are reaped", () => {
    const kernel = createKernel({ doneRetentionTicks: 3 });
    kernel.boot();
    const pid = okPid(kernel, "terminal", LONG_BURST);
    kernel.tick();
    kernel.closeApp(pid);

    const before = kernel.getSnapshot().kernel.stats;

    for (let step = 0; step < DONE_RETENTION_TICKS; step += 1) {
      kernel.tick();
    }

    const after = kernel.getSnapshot().kernel.stats;

    expect(kernel.getSnapshot().kernel.processes).toHaveLength(0);
    expect(after.processesCompleted).toBe(before.processesCompleted);
    expect(after.averageWaitTicks).toBe(before.averageWaitTicks);
    expect(after.averageTurnaroundTicks).toBe(before.averageTurnaroundTicks);
  });
});

describe("cpu timeline", () => {
  it("caps at the configured limit and keeps ticks strictly increasing", () => {
    const kernel = createKernel();
    kernel.boot();

    for (let step = 0; step < CPU_TIMELINE_LIMIT + 5; step += 1) {
      kernel.tick();
    }

    const timeline = kernel.getSnapshot().kernel.cpuTimeline;

    expect(timeline).toHaveLength(CPU_TIMELINE_LIMIT);
    expect(timeline[0]?.tick).toBe(6);
    expect(timeline.at(-1)?.tick).toBe(CPU_TIMELINE_LIMIT + 5);

    for (let index = 1; index < timeline.length; index += 1) {
      expect(timeline[index]!.tick).toBe(timeline[index - 1]!.tick + 1);
    }
  });

  it("records the running PID for busy slices and null while idle", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "terminal", LONG_BURST);
    kernel.tick();
    kernel.tick();

    expect(kernel.getSnapshot().kernel.cpuTimeline).toEqual([
      { tick: 1, pid },
      { tick: 2, pid },
    ]);
  });
});

describe("narrative log", () => {
  it("logs exactly one line per dispatch and per preemption", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal", LONG_BURST);
    okPid(kernel, "terminal", LONG_BURST);

    for (let step = 0; step < 6; step += 1) {
      kernel.tick();
    }

    const logs = kernel
      .getEvents()
      .filter(
        (event): event is KernelEventOf<"kernel:log"> =>
          event.type === "kernel:log" && event.payload.source === "scheduler",
      );

    expect(logs.filter((event) => event.payload.message.includes("Dispatched PID"))).toHaveLength(
      eventsOf(kernel, "process:dispatched").length,
    );
    expect(logs.filter((event) => event.payload.message.includes("Preempted PID"))).toHaveLength(
      eventsOf(kernel, "process:preempted").length,
    );
  });

  it("logs burst completion and wake-up", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "terminal", { burstTicks: 1, idleTicks: 2 });

    for (let step = 0; step < 3; step += 1) {
      kernel.tick();
    }

    const messages = kernel
      .getEvents()
      .filter((event): event is KernelEventOf<"kernel:log"> => event.type === "kernel:log")
      .filter((event) => event.payload.source === "process")
      .map((event) => event.payload.message);

    expect(
      messages.some(
        (message) => message.includes(`PID ${pid}`) && message.includes("finished its burst"),
      ),
    ).toBe(true);
    expect(
      messages.some((message) => message.includes(`PID ${pid}`) && message.includes("woke")),
    ).toBe(true);
  });
});

describe("stats recorder", () => {
  it("counts subsystem events without reaching into their state", () => {
    const bus = createEventBus(100);
    const stats = createStats({ bus, cpuTimelineLimit: 10 });

    bus.emit(1, "process:dispatched", {
      pid: 1,
      algorithm: "ROUND_ROBIN",
      quantumTicks: 4,
    });
    bus.emit(2, "memory:page-fault", {
      pid: 1,
      virtualPage: 0,
      frame: 0,
      evicted: null,
    });
    bus.emit(3, "memory:page-swapped-out", {
      pid: 1,
      virtualPage: 0,
      frame: 0,
      swapSlot: 0,
      policy: "FIFO",
    });
    bus.emit(4, "memory:page-swapped-in", {
      pid: 1,
      virtualPage: 0,
      frame: 0,
      swapSlot: 0,
    });
    bus.emit(5, "process:killed", { pid: 2, killedBy: "oom", exitCode: 137 });
    bus.emit(6, "process:killed", { pid: 3, killedBy: "user", exitCode: 137 });
    bus.emit(7, "deadlock:detected", { cycle: [1, 2], resources: ["R1"], freezeUntilTick: 10 });
    bus.emit(8, "deadlock:recovered", { victimPid: 1, releasedResources: ["R1"], cycle: [1, 2] });

    expect(stats.snapshot()).toMatchObject({
      contextSwitches: 1,
      pageFaults: 1,
      swapsOut: 1,
      swapsIn: 1,
      oomKills: 1,
      deadlocksDetected: 1,
      deadlocksRecovered: 1,
    });
  });

  it("resets every counter and the timeline", () => {
    const bus = createEventBus(100);
    const stats = createStats({ bus, cpuTimelineLimit: 10 });

    stats.recordCpuSlice(1, 7);
    stats.recordCompletion(4, 9);
    bus.emit(2, "process:dispatched", {
      pid: 7,
      algorithm: "ROUND_ROBIN",
      quantumTicks: 4,
    });

    stats.reset();

    expect(stats.snapshot()).toMatchObject({
      processesCompleted: 0,
      contextSwitches: 0,
      cpuBusyTicks: 0,
      averageWaitTicks: 0,
      averageTurnaroundTicks: 0,
    });
    expect(stats.timeline()).toEqual([]);
  });
});
