import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { findDeadlock } from "../../src/kernel/resources/deadlock";
import { buildWaitForGraph } from "../../src/kernel/resources/wait-for-graph";
import type { WaitForGraph } from "../../src/kernel/resources/wait-for-graph";
import type {
  KernelEventOf,
  KernelEventType,
  Pid,
  ResourceId,
  ResourceSnapshot,
} from "../../src/shared/contracts";

function snapshotOf(
  rows: Array<{ id: ResourceId; holders: Pid[]; waiters: Pid[] }>,
): ResourceSnapshot[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.id,
    capacity: 1,
    holders: row.holders,
    waiters: row.waiters,
  }));
}

function graphOf(edges: Array<[Pid, Pid]>, resources: Array<[Pid, ResourceId]> = []): WaitForGraph {
  return {
    edges: new Map(edges),
    resources: new Map(resources),
    nodes: edges.map(([pid]) => pid).sort((left, right) => left - right),
  };
}

function eventsOfType<T extends KernelEventType>(
  kernel: ReturnType<typeof createKernel>,
  type: T,
): KernelEventOf<T>[] {
  return kernel.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

/** True when the snapshot's resource tables are internally consistent. */
function resourcesConsistent(kernel: ReturnType<typeof createKernel>): boolean {
  for (const resource of kernel.getSnapshot().kernel.resources) {
    if (resource.holders.length > resource.capacity) {
      return false;
    }

    if (new Set(resource.waiters).size !== resource.waiters.length) {
      return false;
    }

    if (resource.waiters.some((waiter) => resource.holders.includes(waiter))) {
      return false;
    }
  }

  return true;
}

function processOf(kernel: ReturnType<typeof createKernel>, pid: Pid) {
  const process = kernel.getSnapshot().kernel.processes.find((row) => row.pid === pid);

  if (process === undefined) {
    throw new Error(`PID ${pid} is not in the snapshot.`);
  }

  return process;
}

describe("wait-for graph", () => {
  it("builds one edge per waiting process from the live holder", () => {
    const graph = buildWaitForGraph(
      snapshotOf([
        { id: "R1", holders: [7], waiters: [8, 9] },
        { id: "R2", holders: [8], waiters: [] },
        { id: "R3", holders: [], waiters: [] },
      ]),
    );

    expect([...graph.edges.entries()]).toEqual([
      [8, 7],
      [9, 7],
    ]);
    expect([...graph.resources.entries()]).toEqual([
      [8, "R1"],
      [9, "R1"],
    ]);
    expect(graph.nodes).toEqual([8, 9]);
  });

  it("ignores waiters on a free resource and sorts nodes ascending", () => {
    const graph = buildWaitForGraph(
      snapshotOf([
        { id: "R3", holders: [3], waiters: [10] },
        { id: "R1", holders: [], waiters: [5] },
        { id: "R2", holders: [2], waiters: [4] },
      ]),
    );

    expect(graph.nodes).toEqual([4, 10]);
    expect(graph.edges.get(4)).toBe(2);
    expect(graph.edges.get(10)).toBe(3);
  });

  it("returns an empty graph when nothing waits", () => {
    const graph = buildWaitForGraph(
      snapshotOf([
        { id: "R1", holders: [1], waiters: [] },
        { id: "R2", holders: [], waiters: [] },
      ]),
    );

    expect(graph.nodes).toEqual([]);
    expect(findDeadlock(graph)).toBeNull();
  });
});

describe("deadlock detection", () => {
  it("reports a two-process cycle with its resources", () => {
    const cycle = findDeadlock(
      graphOf(
        [
          [1, 2],
          [2, 1],
        ],
        [
          [1, "R2"],
          [2, "R1"],
        ],
      ),
    );

    expect(cycle).toEqual({ cycle: [1, 2], resources: ["R2", "R1"] });
  });

  it("reports a three-process cycle", () => {
    const cycle = findDeadlock(
      graphOf(
        [
          [1, 2],
          [2, 3],
          [3, 1],
        ],
        [
          [1, "R1"],
          [2, "R2"],
          [3, "R3"],
        ],
      ),
    );

    expect(cycle).toEqual({ cycle: [1, 2, 3], resources: ["R1", "R2", "R3"] });
  });

  it("reports a self-wait as a one-process cycle", () => {
    const cycle = findDeadlock(graphOf([[4, 4]], [[4, "R1"]]));

    expect(cycle).toEqual({ cycle: [4], resources: ["R1"] });
  });

  it("does not report a cycle when the holder is not waiting", () => {
    const cycle = findDeadlock(graphOf([[2, 1]], [[2, "R1"]]));

    expect(cycle).toBeNull();
  });

  it("skips an acyclic component and finds the later cycle", () => {
    const cycle = findDeadlock(
      graphOf(
        [
          [1, 2],
          [3, 4],
          [4, 3],
        ],
        [
          [1, "R1"],
          [3, "R2"],
          [4, "R3"],
        ],
      ),
    );

    expect(cycle).toEqual({ cycle: [3, 4], resources: ["R2", "R3"] });
  });

  it("returns the same cycle regardless of edge insertion order", () => {
    const edges: Array<[Pid, Pid]> = [
      [1, 2],
      [2, 3],
      [3, 1],
    ];
    const resources: Array<[Pid, ResourceId]> = [
      [1, "R1"],
      [2, "R2"],
      [3, "R3"],
    ];

    const forward = findDeadlock(graphOf(edges, resources));
    const reversed = findDeadlock(graphOf([...edges].reverse(), resources));

    expect(forward).toEqual(reversed);
    expect(forward).toEqual({ cycle: [1, 2, 3], resources: ["R1", "R2", "R3"] });
  });
});

/**
 * Drive the kernel until two processes wait on each other:
 * PID 1 holds R1 and wants R2, PID 2 holds R2 and wants R1.
 *
 * The default scheduler is Round Robin with a one-tick quantum, so each tick
 * alternates the RUNNING process and every request is made from the processor
 * that is actually running.
 */
function driveIntoDeadlock(kernel: ReturnType<typeof createKernel>) {
  const first = kernel.spawnApp("calculator", { burstTicks: 100 });
  const second = kernel.spawnApp("calculator", { burstTicks: 100 });

  if (!first.ok || !second.ok) {
    throw new Error("The test processes failed to spawn.");
  }

  kernel.tick(); // PID 1 RUNNING
  expect(processOf(kernel, first.pid).state).toBe("RUNNING");
  expect(kernel.syscall(first.pid, "requestResource", { resourceId: "R1" })).toMatchObject({
    ok: true,
    data: { granted: true, waiting: false },
  });

  kernel.tick(); // PID 2 RUNNING
  expect(processOf(kernel, second.pid).state).toBe("RUNNING");
  expect(kernel.syscall(second.pid, "requestResource", { resourceId: "R2" })).toMatchObject({
    ok: true,
    data: { granted: true, waiting: false },
  });

  kernel.tick(); // PID 1 RUNNING again
  expect(processOf(kernel, first.pid).state).toBe("RUNNING");
  expect(kernel.syscall(first.pid, "requestResource", { resourceId: "R2" })).toMatchObject({
    ok: true,
    data: { granted: false, waiting: true },
    outcome: "blocked",
  });

  kernel.tick(); // PID 2 RUNNING again; this request closes the cycle
  expect(processOf(kernel, second.pid).state).toBe("RUNNING");
  expect(kernel.syscall(second.pid, "requestResource", { resourceId: "R1" })).toMatchObject({
    ok: true,
    data: { granted: false, waiting: true },
    outcome: "blocked",
  });

  return { first, second };
}

function createDeadlockKernel() {
  const kernel = createKernel({ defaultQuantumTicks: 1 });
  kernel.boot();
  const processes = driveIntoDeadlock(kernel);
  return { kernel, ...processes };
}

describe("kernel deadlock wiring", () => {
  it("detects the cycle at the request that closes it", () => {
    const { kernel, first, second } = createDeadlockKernel();
    const detected = eventsOfType(kernel, "deadlock:detected");

    expect(detected).toHaveLength(1);
    expect(detected[0]?.payload).toEqual({
      cycle: [first.pid, second.pid],
      resources: ["R2", "R1"],
      freezeUntilTick: 7,
    });

    const state = kernel.getSnapshot().kernel.deadlock;
    expect(state).toMatchObject({
      detected: true,
      cycle: [first.pid, second.pid],
      resources: ["R2", "R1"],
      detectedAtTick: 4,
      freezeUntilTick: 7,
      victimPid: null,
      recoveredAtTick: null,
    });
    expect(kernel.getSnapshot().kernel.stats.deadlocksDetected).toBe(1);
    expect(resourcesConsistent(kernel)).toBe(true);
  });

  it("does not report a waiter when its holder is not waiting", () => {
    const kernel = createKernel({ defaultQuantumTicks: 1 });
    kernel.boot();
    const first = kernel.spawnApp("calculator", { burstTicks: 100 });
    const second = kernel.spawnApp("calculator", { burstTicks: 100 });

    if (!first.ok || !second.ok) {
      throw new Error("The test processes failed to spawn.");
    }

    kernel.tick();
    kernel.syscall(first.pid, "requestResource", { resourceId: "R1" });
    kernel.tick();
    kernel.syscall(second.pid, "requestResource", { resourceId: "R1" });

    expect(processOf(kernel, second.pid).waitingFor).toMatchObject({
      kind: "resource",
      resourceId: "R1",
      holderPid: first.pid,
    });
    expect(eventsOfType(kernel, "deadlock:detected")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.deadlock.detected).toBe(false);
  });

  it("freezes execution for three ticks and keeps emitting idle slices", () => {
    const { kernel, first, second } = createDeadlockKernel();
    const firstCpu = processOf(kernel, first.pid).cpuTicks;
    const secondCpu = processOf(kernel, second.pid).cpuTicks;
    const dispatchedBefore = eventsOfType(kernel, "process:dispatched").length;

    kernel.tick(); // 5
    kernel.tick(); // 6
    kernel.tick(); // 7 — the recovery tick is still frozen

    const snapshot = kernel.getSnapshot();
    expect(snapshot.kernel.tick).toBe(7);
    expect(processOf(kernel, first.pid).cpuTicks).toBe(firstCpu);
    expect(processOf(kernel, second.pid).cpuTicks).toBe(secondCpu);
    expect(eventsOfType(kernel, "process:dispatched")).toHaveLength(dispatchedBefore);
    expect(snapshot.kernel.cpuTimeline.slice(-3)).toEqual([
      { tick: 5, pid: null },
      { tick: 6, pid: null },
      { tick: 7, pid: null },
    ]);

    const frozenTicks = eventsOfType(kernel, "kernel:tick").filter(
      (event) => event.tick >= 5 && event.tick <= 7,
    );
    expect(frozenTicks.map((event) => event.payload.runningPid)).toEqual([null, null, null]);
    expect(resourcesConsistent(kernel)).toBe(true);
  });

  it("is deterministic across identical runs", () => {
    const first = createDeadlockKernel();
    const second = createDeadlockKernel();

    expect(second.kernel.getSnapshot().kernel.deadlock.cycle).toEqual(
      first.kernel.getSnapshot().kernel.deadlock.cycle,
    );
    expect(second.kernel.getSnapshot().kernel.deadlock.resources).toEqual(
      first.kernel.getSnapshot().kernel.deadlock.resources,
    );
  });

  it("clears the deadlock state on reset", () => {
    const { kernel } = createDeadlockKernel();

    kernel.reset();

    expect(kernel.getSnapshot().kernel.deadlock).toEqual({
      detected: false,
      cycle: [],
      resources: [],
      detectedAtTick: null,
      freezeUntilTick: null,
      victimPid: null,
      recoveredAtTick: null,
    });
    expect(kernel.getSnapshot().kernel.resources.every((row) => row.holders.length === 0)).toBe(
      true,
    );
  });
});
