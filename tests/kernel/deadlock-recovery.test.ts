import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { selectDeadlockVictim } from "../../src/kernel/resources/deadlock";
import type {
  KernelEventOf,
  KernelEventType,
  Pid,
  ProcessSnapshot,
  ResourceId,
} from "../../src/shared/contracts";

function processSnapshot(overrides: Partial<ProcessSnapshot> & { pid: Pid }): ProcessSnapshot {
  return {
    parentPid: null,
    name: `PID ${overrides.pid}`,
    kind: "calculator",
    state: "WAITING",
    priority: 2,
    arrivalTick: 0,
    burstTicks: 10,
    remainingTicks: 10,
    quantumUsed: 0,
    memoryRequestedMB: 64,
    residentPages: 1,
    swappedPages: 0,
    cpuTicks: 0,
    waitTicks: 0,
    heldResources: [],
    waitingFor: null,
    openFileCount: 0,
    exitReason: null,
    exitCode: null,
    finishedAtTick: null,
    lastTransitionTick: 0,
    ...overrides,
  };
}

function eventsOfType<T extends KernelEventType>(
  kernel: ReturnType<typeof createKernel>,
  type: T,
): KernelEventOf<T>[] {
  return kernel.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

function processOf(kernel: ReturnType<typeof createKernel>, pid: Pid) {
  const process = kernel.getSnapshot().kernel.processes.find((row) => row.pid === pid);

  if (process === undefined) {
    throw new Error(`PID ${pid} is not in the snapshot.`);
  }

  return process;
}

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

/**
 * Drive a one-tick-quantum kernel into a two-process deadlock:
 * PID 1 holds R1 and waits for R2, PID 2 holds R2 and waits for R1.
 */
function driveIntoDeadlock(
  kernel: ReturnType<typeof createKernel>,
  options: {
    firstPriority?: number;
    secondPriority?: number;
    secondAlso?: ResourceId[];
  } = {},
) {
  const first = kernel.spawnApp("calculator", {
    burstTicks: 100,
    priority: options.firstPriority ?? 2,
  });
  const second = kernel.spawnApp("calculator", {
    burstTicks: 100,
    priority: options.secondPriority ?? 2,
  });

  if (!first.ok || !second.ok) {
    throw new Error("The test processes failed to spawn.");
  }

  kernel.tick();
  expect(processOf(kernel, first.pid).state).toBe("RUNNING");
  expect(kernel.syscall(first.pid, "requestResource", { resourceId: "R1" }).ok).toBe(true);

  kernel.tick();
  expect(processOf(kernel, second.pid).state).toBe("RUNNING");
  expect(kernel.syscall(second.pid, "requestResource", { resourceId: "R2" }).ok).toBe(true);

  for (const resourceId of options.secondAlso ?? []) {
    expect(kernel.syscall(second.pid, "requestResource", { resourceId }).ok).toBe(true);
  }

  kernel.tick();
  expect(processOf(kernel, first.pid).state).toBe("RUNNING");
  expect(kernel.syscall(first.pid, "requestResource", { resourceId: "R2" })).toMatchObject({
    ok: true,
    outcome: "blocked",
  });

  kernel.tick();
  expect(processOf(kernel, second.pid).state).toBe("RUNNING");
  expect(kernel.syscall(second.pid, "requestResource", { resourceId: "R1" })).toMatchObject({
    ok: true,
    outcome: "blocked",
  });

  return { first, second };
}

function createDeadlockedKernel(
  options: { firstPriority?: number; secondPriority?: number; secondAlso?: ResourceId[] } = {},
) {
  const kernel = createKernel({ defaultQuantumTicks: 1 });
  kernel.boot();
  const processes = driveIntoDeadlock(kernel, options);
  return { kernel, ...processes };
}

describe("deadlock victim selection", () => {
  it("picks the lowest priority (highest number) first", () => {
    const victim = selectDeadlockVictim(
      [1, 2, 3],
      [
        processSnapshot({ pid: 1, priority: 2 }),
        processSnapshot({ pid: 2, priority: 7 }),
        processSnapshot({ pid: 3, priority: 5 }),
      ],
    );

    expect(victim).toBe(2);
  });

  it("breaks a priority tie by youngest arrival", () => {
    const victim = selectDeadlockVictim(
      [1, 2, 3],
      [
        processSnapshot({ pid: 1, priority: 4, arrivalTick: 2 }),
        processSnapshot({ pid: 2, priority: 4, arrivalTick: 9 }),
        processSnapshot({ pid: 3, priority: 4, arrivalTick: 5 }),
      ],
    );

    expect(victim).toBe(2);
  });

  it("breaks a full tie by highest PID", () => {
    const victim = selectDeadlockVictim(
      [1, 2, 3],
      [
        processSnapshot({ pid: 1, priority: 4, arrivalTick: 0 }),
        processSnapshot({ pid: 2, priority: 4, arrivalTick: 0 }),
        processSnapshot({ pid: 3, priority: 4, arrivalTick: 0 }),
      ],
    );

    expect(victim).toBe(3);
  });

  it("ignores DONE processes and PIDs outside the cycle", () => {
    const victim = selectDeadlockVictim(
      [1, 2],
      [
        processSnapshot({ pid: 1, priority: 2 }),
        processSnapshot({ pid: 2, priority: 3, state: "DONE" }),
        processSnapshot({ pid: 9, priority: 9 }),
      ],
    );

    expect(victim).toBe(1);
  });

  it("returns null when no cycle process is alive", () => {
    expect(selectDeadlockVictim([], [processSnapshot({ pid: 1 })])).toBeNull();
    expect(selectDeadlockVictim([5], [processSnapshot({ pid: 5, state: "DONE" })])).toBeNull();
  });
});

describe("deadlock recovery", () => {
  it("recovers exactly at freezeUntilTick and kills the documented victim", () => {
    const { kernel, first, second } = createDeadlockedKernel();
    const detected = kernel.getSnapshot().kernel.deadlock;

    expect(detected.detected).toBe(true);
    expect(detected.detectedAtTick).toBe(4);
    expect(detected.freezeUntilTick).toBe(7);

    kernel.tick(); // 5
    kernel.tick(); // 6
    expect(kernel.getSnapshot().kernel.deadlock.detected).toBe(true);

    kernel.tick(); // 7 — recovery

    const recovered = kernel.getSnapshot().kernel.deadlock;
    expect(recovered).toMatchObject({
      detected: false,
      cycle: [],
      resources: [],
      detectedAtTick: null,
      freezeUntilTick: null,
      victimPid: second.pid,
      recoveredAtTick: 7,
    });

    const events = eventsOfType(kernel, "deadlock:recovered");
    expect(events).toHaveLength(1);
    expect(events[0]?.tick).toBe(7);
    expect(events[0]?.payload).toEqual({
      victimPid: second.pid,
      releasedResources: ["R2"],
      cycle: [first.pid, second.pid],
    });
    expect(kernel.getSnapshot().kernel.stats.deadlocksRecovered).toBe(1);
  });

  it("releases the victim's resources, wakes its waiter, and resumes scheduling", () => {
    const { kernel, first, second } = createDeadlockedKernel();

    kernel.tick(); // 5
    kernel.tick(); // 6
    kernel.tick(); // 7 recovery

    const victim = processOf(kernel, second.pid);
    expect(victim.state).toBe("DONE");
    expect(victim.exitReason).toBe("deadlock");

    // PID 1 was waiting for R2; the kill hands it R2 and makes it runnable.
    const survivor = processOf(kernel, first.pid);
    expect(survivor.state).toBe("READY");
    expect(survivor.waitingFor).toBeNull();
    expect(survivor.heldResources).toEqual(["R1", "R2"]);

    const resources = kernel.getSnapshot().kernel.resources;
    expect(resources.find((row) => row.id === "R1")).toMatchObject({
      holders: [first.pid],
      waiters: [],
    });
    expect(resources.find((row) => row.id === "R2")).toMatchObject({
      holders: [first.pid],
      waiters: [],
    });
    expect(resourcesConsistent(kernel)).toBe(true);

    kernel.tick(); // 8 — normal scheduling resumes

    const dispatched = eventsOfType(kernel, "process:dispatched").at(-1);
    expect(dispatched?.tick).toBe(8);
    expect(dispatched?.payload.pid).toBe(first.pid);
  });

  it("honours priority over arrival and PID when choosing the victim", () => {
    const { kernel, first, second } = createDeadlockedKernel({
      firstPriority: 5,
      secondPriority: 3,
    });

    kernel.tick();
    kernel.tick();
    kernel.tick();

    expect(kernel.getSnapshot().kernel.deadlock.victimPid).toBe(first.pid);
    expect(processOf(kernel, first.pid).state).toBe("DONE");
    expect(processOf(kernel, second.pid).state).toBe("READY");
  });

  it("releases every resource the victim held", () => {
    const { kernel, second } = createDeadlockedKernel({ secondAlso: ["R3"] });

    kernel.tick();
    kernel.tick();
    kernel.tick();

    const recovered = eventsOfType(kernel, "deadlock:recovered")[0];
    expect(recovered?.payload.victimPid).toBe(second.pid);
    expect(recovered?.payload.releasedResources).toEqual(["R2", "R3"]);
    expect(kernel.getSnapshot().kernel.resources.every((row) => row.waiters.length === 0)).toBe(
      true,
    );
  });
});

describe("forced deadlock scenario", () => {
  it("forms the opposite-order cycle and recovers deterministically", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(kernel.injectChaos("force-deadlock")).toEqual({ ok: true });
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(1);

    const [a, b] = kernel
      .getSnapshot()
      .kernel.processes.filter((row) => row.kind === "deadlock-a" || row.kind === "deadlock-b");
    expect(a?.kind).toBe("deadlock-a");
    expect(b?.kind).toBe("deadlock-b");

    let guard = 0;

    while (!kernel.getSnapshot().kernel.deadlock.detected && guard < 40) {
      kernel.tick();
      guard += 1;
    }

    const detected = kernel.getSnapshot().kernel.deadlock;
    expect(detected.detected).toBe(true);
    expect(detected.cycle).toEqual([a?.pid, b?.pid]);
    expect(detected.detectedAtTick).toBe(6);
    expect(detected.freezeUntilTick).toBe(9);

    guard = 0;

    while (kernel.getSnapshot().kernel.deadlock.recoveredAtTick === null && guard < 40) {
      kernel.tick();
      guard += 1;
    }

    const recovered = kernel.getSnapshot().kernel.deadlock;
    expect(recovered.recoveredAtTick).toBe(9);
    expect(recovered.victimPid).toBe(b?.pid);
    expect(processOf(kernel, b?.pid as Pid).state).toBe("DONE");
    expect(processOf(kernel, a?.pid as Pid).state).toBe("READY");
    expect(eventsOfType(kernel, "deadlock:recovered")[0]?.payload).toEqual({
      victimPid: b?.pid,
      releasedResources: ["R2"],
      cycle: [a?.pid, b?.pid],
    });

    kernel.tick(); // normal scheduling resumes with A holding R1 and R2
    expect(eventsOfType(kernel, "process:dispatched").at(-1)?.payload.pid).toBe(a?.pid);
  });

  it("is deterministic across full runs", () => {
    const run = () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.injectChaos("force-deadlock");

      for (let index = 0; index < 12; index += 1) {
        kernel.tick();
      }

      return kernel.getSnapshot().kernel.deadlock;
    };

    const first = run();
    const second = run();

    expect(second).toMatchObject({
      detected: first.detected,
      cycle: first.cycle,
      resources: first.resources,
      detectedAtTick: first.detectedAtTick,
      freezeUntilTick: first.freezeUntilTick,
      victimPid: first.victimPid,
      recoveredAtTick: first.recoveredAtTick,
    });
  });

  it("rejects a second injection while the scenario is active", () => {
    const kernel = createKernel();
    kernel.boot();
    const spawned = kernel.getSnapshot().kernel.processes.length;

    expect(kernel.injectChaos("force-deadlock")).toEqual({ ok: true });
    expect(kernel.injectChaos("force-deadlock")).toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });

    expect(kernel.getSnapshot().kernel.processes.length).toBe(spawned + 2);
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(1);
  });

  it("returns RESOURCE_BUSY without spawning when R1 or R2 is held", () => {
    const kernel = createKernel({ defaultQuantumTicks: 1 });
    kernel.boot();
    const holder = kernel.spawnApp("calculator", { burstTicks: 100 });

    if (!holder.ok) {
      throw new Error("The test process failed to spawn.");
    }

    kernel.tick();
    expect(kernel.syscall(holder.pid, "requestResource", { resourceId: "R1" }).ok).toBe(true);

    expect(kernel.injectChaos("force-deadlock")).toMatchObject({
      ok: false,
      error: { code: "RESOURCE_BUSY" },
    });
    expect(kernel.getSnapshot().kernel.processes).toHaveLength(1);
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(0);
  });

  it("can be triggered again after reset", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(kernel.injectChaos("force-deadlock")).toEqual({ ok: true });
    kernel.reset();

    expect(kernel.injectChaos("force-deadlock")).toEqual({ ok: true });
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(1);
    expect(kernel.getSnapshot().kernel.processes).toHaveLength(2);
  });
});
