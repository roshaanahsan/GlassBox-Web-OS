import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createKernel } from "../../src/kernel/kernel";
import { createResourceManager } from "../../src/kernel/resources/resource-manager";
import type { ResourceProcessPort } from "../../src/kernel/resources/resource-manager";
import type {
  KernelEventOf,
  KernelEventType,
  Pid,
  ProcessState,
  ResourceId,
  WaitReason,
} from "../../src/shared/contracts";

interface FakeProcess {
  state: ProcessState;
  held: ResourceId[];
  waitingFor: WaitReason | null;
}

function createHarness() {
  const bus = createEventBus(500);
  const processes = new Map<Pid, FakeProcess>();
  const tick = 0;

  const port: ResourceProcessPort = {
    isAlive: (pid) => {
      const process = processes.get(pid);
      return process !== undefined && process.state !== "DONE";
    },
    hold: (pid, resourceId) => {
      const process = processes.get(pid);

      if (process !== undefined && !process.held.includes(resourceId)) {
        process.held.push(resourceId);
      }
    },
    unhold: (pid, resourceId) => {
      const process = processes.get(pid);

      if (process !== undefined) {
        process.held = process.held.filter((held) => held !== resourceId);
      }
    },
    block: (pid, reason) => {
      const process = processes.get(pid);

      if (
        process === undefined ||
        process.state === "DONE" ||
        process.state === "WAITING" ||
        process.state === "NEW"
      ) {
        return false;
      }

      process.state = "WAITING";
      process.waitingFor = reason;
      return true;
    },
    wake: (pid) => {
      const process = processes.get(pid);

      if (process === undefined || process.state !== "WAITING") {
        return false;
      }

      process.state = "READY";
      process.waitingFor = null;
      return true;
    },
  };

  const resources = createResourceManager({ bus, now: () => tick, process: port });

  return {
    bus,
    processes,
    resources,
    add: (pid: Pid, state: ProcessState = "READY") => {
      processes.set(pid, { state, held: [], waitingFor: null });
      return processes.get(pid) as FakeProcess;
    },
  };
}

function eventsOfType<T extends KernelEventType>(
  bus: ReturnType<typeof createEventBus>,
  type: T,
): KernelEventOf<T>[] {
  return bus.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

describe("resource manager", () => {
  it("grants a free resource and records the holder", () => {
    const harness = createHarness();
    const process = harness.add(1);

    const result = harness.resources.request(1, "R1");

    expect(result).toEqual({
      ok: true,
      data: { granted: true, waiting: false },
      outcome: "completed",
    });
    expect(harness.resources.snapshot()).toEqual([
      { id: "R1", name: "Printer", capacity: 1, holders: [1], waiters: [] },
      { id: "R2", name: "Scanner", capacity: 1, holders: [], waiters: [] },
      { id: "R3", name: "Disk", capacity: 1, holders: [], waiters: [] },
    ]);
    expect(process.held).toEqual(["R1"]);
    expect(eventsOfType(harness.bus, "resource:requested")[0]?.payload).toEqual({
      pid: 1,
      resourceId: "R1",
      granted: true,
      waiting: false,
    });
    expect(eventsOfType(harness.bus, "resource:granted")[0]?.payload).toEqual({
      pid: 1,
      resourceId: "R1",
    });
    expect(harness.resources.invariants()).toEqual([]);
  });

  it("blocks a second requester with a resource wait reason", () => {
    const harness = createHarness();
    harness.add(1);
    const second = harness.add(2);
    harness.resources.request(1, "R1");

    const result = harness.resources.request(2, "R1");

    expect(result).toEqual({
      ok: true,
      data: { granted: false, waiting: true },
      outcome: "blocked",
    });
    expect(second.state).toBe("WAITING");
    expect(second.waitingFor).toEqual({
      kind: "resource",
      resourceId: "R1",
      holderPid: 1,
      queuePosition: 0,
    });
    expect(harness.resources.snapshot()[0]).toMatchObject({
      holders: [1],
      waiters: [2],
    });
    expect(eventsOfType(harness.bus, "resource:requested").at(-1)?.payload).toEqual({
      pid: 2,
      resourceId: "R1",
      granted: false,
      waiting: true,
    });
    expect(eventsOfType(harness.bus, "resource:granted")).toHaveLength(1);
    expect(harness.resources.invariants()).toEqual([]);
  });

  it("keeps the wait queue FIFO without duplicates", () => {
    const harness = createHarness();
    harness.add(1);
    harness.add(2);
    harness.add(3);
    harness.add(4);
    harness.resources.request(1, "R1");

    harness.resources.request(2, "R1");
    harness.resources.request(3, "R1");
    harness.resources.request(4, "R1");

    expect(harness.resources.snapshot()[0]?.waiters).toEqual([2, 3, 4]);

    const duplicate = harness.resources.request(3, "R1");

    expect(duplicate).toMatchObject({ ok: false, error: { code: "INVALID_STATE" } });
    expect(harness.processes.get(3)?.waitingFor).toMatchObject({ queuePosition: 1 });
    expect(harness.resources.snapshot()[0]?.waiters).toEqual([2, 3, 4]);
    expect(harness.resources.invariants()).toEqual([]);
  });

  it("releases the resource to the first waiter", () => {
    const harness = createHarness();
    const holder = harness.add(1);
    const firstWaiter = harness.add(2);
    harness.add(3);
    harness.resources.request(1, "R1");
    harness.resources.request(2, "R1");
    harness.resources.request(3, "R1");

    const result = harness.resources.release(1, "R1");

    expect(result).toEqual({
      ok: true,
      data: { released: true },
      outcome: "completed",
    });
    expect(holder.held).toEqual([]);
    expect(firstWaiter).toMatchObject({ state: "READY", held: ["R1"], waitingFor: null });
    expect(harness.resources.snapshot()[0]).toMatchObject({
      holders: [2],
      waiters: [3],
    });
    expect(eventsOfType(harness.bus, "resource:released")[0]?.payload).toEqual({
      pid: 1,
      resourceId: "R1",
    });
    expect(eventsOfType(harness.bus, "resource:granted").at(-1)?.payload).toEqual({
      pid: 2,
      resourceId: "R1",
    });
    expect(harness.resources.invariants()).toEqual([]);
  });

  it("returns a typed error when releasing a resource it does not hold", () => {
    const harness = createHarness();
    harness.add(2);

    const result = harness.resources.release(2, "R2");

    expect(result).toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });
    expect(eventsOfType(harness.bus, "resource:released")).toHaveLength(0);
    expect(harness.resources.invariants()).toEqual([]);
  });

  it("releases every resource on death and wakes each queue", () => {
    const harness = createHarness();
    const dying = harness.add(1);
    const firstWaiter = harness.add(2);
    harness.add(3);
    harness.resources.request(1, "R1");
    harness.resources.request(1, "R2");
    harness.resources.request(2, "R1");
    harness.resources.request(3, "R1");

    dying.state = "DONE";
    const released = harness.resources.releaseAll(1);

    expect(released).toEqual(["R1", "R2"]);
    expect(firstWaiter).toMatchObject({ state: "READY", held: ["R1"] });
    expect(harness.resources.snapshot()).toMatchObject([
      { id: "R1", holders: [2], waiters: [3] },
      { id: "R2", holders: [], waiters: [] },
      { id: "R3", holders: [], waiters: [] },
    ]);
    expect(eventsOfType(harness.bus, "resource:released").map((event) => event.payload)).toEqual([
      { pid: 1, resourceId: "R1" },
      { pid: 1, resourceId: "R2" },
    ]);
    expect(harness.resources.invariants()).toEqual([]);
  });

  it("removes a dying waiter without granting it anything", () => {
    const harness = createHarness();
    const holder = harness.add(1);
    const dyingWaiter = harness.add(2);
    harness.resources.request(1, "R1");
    harness.resources.request(2, "R1");

    dyingWaiter.state = "DONE";
    const released = harness.resources.releaseAll(2);

    expect(released).toEqual([]);
    expect(holder.held).toEqual(["R1"]);
    expect(harness.resources.snapshot()[0]).toMatchObject({ holders: [1], waiters: [] });
    expect(harness.resources.invariants()).toEqual([]);
  });

  it("validates resource ids, PIDs, and duplicate holds", () => {
    const harness = createHarness();
    harness.add(1);

    expect(harness.resources.request(99, "R1")).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(harness.resources.request(1, "R9" as ResourceId)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    harness.resources.request(1, "R1");
    expect(harness.resources.request(1, "R1")).toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });
    expect(harness.resources.holderOf("R1")).toBe(1);
    expect(harness.resources.waitersOf("R1")).toEqual([]);
  });

  it("restores the empty resources on reset", () => {
    const harness = createHarness();
    harness.add(1);
    harness.add(2);
    harness.resources.request(1, "R1");
    harness.resources.request(2, "R1");

    harness.resources.reset();

    expect(harness.resources.snapshot()).toEqual([
      { id: "R1", name: "Printer", capacity: 1, holders: [], waiters: [] },
      { id: "R2", name: "Scanner", capacity: 1, holders: [], waiters: [] },
      { id: "R3", name: "Disk", capacity: 1, holders: [], waiters: [] },
    ]);
    expect(harness.resources.invariants()).toEqual([]);
  });
});

describe("kernel resource wiring", () => {
  it("publishes the three resources in the snapshot and resets them", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(kernel.getSnapshot().kernel.resources).toEqual([
      { id: "R1", name: "Printer", capacity: 1, holders: [], waiters: [] },
      { id: "R2", name: "Scanner", capacity: 1, holders: [], waiters: [] },
      { id: "R3", name: "Disk", capacity: 1, holders: [], waiters: [] },
    ]);

    kernel.reset();

    expect(kernel.getSnapshot().kernel.resources).toHaveLength(3);
    expect(kernel.getSnapshot().kernel.resources.every((row) => row.holders.length === 0)).toBe(
      true,
    );
  });
});
