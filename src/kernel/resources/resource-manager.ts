/**
 * Single-instance resources, grants, releases, and FIFO wait queues —
 * FEATURES.md F-050/F-056, INTERFACES.md §7/§13, ARCHITECTURE.md §6.7.
 *
 * R1 Printer, R2 Scanner, and R3 Disk each have capacity 1. A request either
 * takes the free resource or parks the process at the tail of the wait queue
 * with `waitingFor.kind = "resource"`. Releasing a resource wakes the first
 * live waiter, which becomes the new holder and returns to READY.
 *
 * The manager owns holders and wait queues but never imports the process
 * manager. A small port updates the PCB and moves the process between READY
 * and WAITING, which keeps the dependency acyclic and lets tests drive the
 * queue logic without a real scheduler.
 */

import type {
  Pid,
  ResourceId,
  ResourceSnapshot,
  SyscallError,
  SyscallResult,
  Tick,
  WaitReason,
} from "../../shared/contracts";
import type { EventBus } from "../events/event-bus";
import { createLogger } from "../events/logger";

export interface ResourceProcessPort {
  /** True for a live PCB that is not `DONE` and still exists for this session. */
  isAlive(pid: Pid): boolean;
  /** Record the grant on the PCB without touching process state. */
  hold(pid: Pid, resourceId: ResourceId): void;
  /** Remove the grant from the PCB. */
  unhold(pid: Pid, resourceId: ResourceId): void;
  /** Set `waitingFor` and move READY/RUNNING to WAITING; false if not possible. */
  block(pid: Pid, reason: WaitReason): boolean;
  /** Clear a resource wait and move WAITING to READY with `resource-granted`. */
  wake(pid: Pid): boolean;
}

export interface ResourceManagerDeps {
  bus: EventBus;
  now: () => Tick;
  process: ResourceProcessPort;
}

export interface ResourceManager {
  request(pid: Pid, resourceId: ResourceId): SyscallResult<"requestResource">;
  release(pid: Pid, resourceId: ResourceId): SyscallResult<"releaseResource">;
  /** Release every resource a terminating process holds; returns the released IDs. */
  releaseAll(pid: Pid): ResourceId[];
  snapshot(): ResourceSnapshot[];
  /** True when any process is queued for a resource; cheap pre-check for deadlock. */
  hasWaiters(): boolean;
  waitersOf(resourceId: ResourceId): readonly Pid[];
  holderOf(resourceId: ResourceId): Pid | null;
  reset(): void;
  invariants(): string[];
}

interface ResourceState {
  id: ResourceId;
  name: string;
  capacity: number;
  holders: Pid[];
  waiters: Pid[];
}

const RESOURCE_DEFINITIONS: ReadonlyArray<{ id: ResourceId; name: string }> = [
  { id: "R1", name: "Printer" },
  { id: "R2", name: "Scanner" },
  { id: "R3", name: "Disk" },
];

function fail(code: SyscallError["code"], message: string): { ok: false; error: SyscallError } {
  return { ok: false, error: { code, message } };
}

export function createResourceManager(deps: ResourceManagerDeps): ResourceManager {
  const { bus, now, process } = deps;
  const logger = createLogger(bus, now);
  let resources = createResources();

  function createResources(): ResourceState[] {
    return RESOURCE_DEFINITIONS.map((definition) => ({
      ...definition,
      capacity: 1,
      holders: [],
      waiters: [],
    }));
  }

  function find(resourceId: ResourceId): ResourceState | undefined {
    return resources.find((resource) => resource.id === resourceId);
  }

  function grant(resource: ResourceState, pid: Pid): void {
    resource.holders.push(pid);
    process.hold(pid, resource.id);
  }

  function dropHolder(resource: ResourceState, pid: Pid): void {
    resource.holders = resource.holders.filter((holder) => holder !== pid);
    process.unhold(pid, resource.id);
  }

  /**
   * Give the resource to the first waiter that is still alive. Dead waiters are
   * skipped without an event; the grant goes to exactly one process.
   */
  function wakeNextWaiter(resource: ResourceState): void {
    while (resource.waiters.length > 0) {
      const waiterPid = resource.waiters.shift();

      if (waiterPid === undefined || !process.isAlive(waiterPid)) {
        continue;
      }

      if (!process.wake(waiterPid)) {
        // A process that cannot be woken must not hold the resource.
        continue;
      }

      grant(resource, waiterPid);
      bus.emit(now(), "resource:granted", { pid: waiterPid, resourceId: resource.id });
      logger.info(
        "resource",
        `Granted ${resource.id} ${resource.name} to waiting PID ${waiterPid}.`,
      );
      return;
    }
  }

  function request(pid: Pid, resourceId: ResourceId): SyscallResult<"requestResource"> {
    const resource = find(resourceId);

    if (resource === undefined) {
      return fail("INVALID_ARGUMENT", `Unknown resource "${String(resourceId)}".`);
    }

    if (!process.isAlive(pid)) {
      return fail("NOT_FOUND", `No live process with PID ${pid}.`);
    }

    if (resource.holders.includes(pid)) {
      return fail("INVALID_STATE", `PID ${pid} already holds ${resource.id}.`);
    }

    if (resource.waiters.includes(pid)) {
      return fail("INVALID_STATE", `PID ${pid} is already waiting for ${resource.id}.`);
    }

    if (resource.holders.length < resource.capacity) {
      grant(resource, pid);
      bus.emit(now(), "resource:requested", {
        pid,
        resourceId: resource.id,
        granted: true,
        waiting: false,
      });
      bus.emit(now(), "resource:granted", { pid, resourceId: resource.id });
      logger.info("resource", `Granted ${resource.id} ${resource.name} to PID ${pid}.`);

      return { ok: true, data: { granted: true, waiting: false }, outcome: "completed" };
    }

    const holderPid = resource.holders[0] ?? null;
    const queuePosition = resource.waiters.length;

    resource.waiters.push(pid);

    const reason: WaitReason = {
      kind: "resource",
      resourceId: resource.id,
      holderPid,
      queuePosition,
    };

    if (!process.block(pid, reason)) {
      resource.waiters.pop();
      return fail("INVALID_STATE", `PID ${pid} cannot block while waiting for ${resource.id}.`);
    }

    bus.emit(now(), "resource:requested", {
      pid,
      resourceId: resource.id,
      granted: false,
      waiting: true,
    });
    logger.info(
      "resource",
      `PID ${pid} queued for ${resource.id} ${resource.name} behind PID ${String(holderPid)} (position ${queuePosition}).`,
    );

    return { ok: true, data: { granted: false, waiting: true }, outcome: "blocked" };
  }

  function release(pid: Pid, resourceId: ResourceId): SyscallResult<"releaseResource"> {
    const resource = find(resourceId);

    if (resource === undefined) {
      return fail("INVALID_ARGUMENT", `Unknown resource "${String(resourceId)}".`);
    }

    if (!resource.holders.includes(pid)) {
      return fail("INVALID_STATE", `PID ${pid} does not hold ${resource.id}.`);
    }

    dropHolder(resource, pid);
    bus.emit(now(), "resource:released", { pid, resourceId: resource.id });
    logger.info("resource", `PID ${pid} released ${resource.id} ${resource.name}.`);
    wakeNextWaiter(resource);

    return { ok: true, data: { released: true }, outcome: "completed" };
  }

  function releaseAll(pid: Pid): ResourceId[] {
    const released: ResourceId[] = [];

    for (const resource of resources) {
      if (resource.holders.includes(pid)) {
        dropHolder(resource, pid);
        bus.emit(now(), "resource:released", { pid, resourceId: resource.id });
        logger.info(
          "resource",
          `PID ${pid} released ${resource.id} ${resource.name} on termination.`,
        );
        released.push(resource.id);
        wakeNextWaiter(resource);
      }

      // A dead waiter must not be granted a resource later.
      resource.waiters = resource.waiters.filter((waiter) => waiter !== pid);
    }

    return released;
  }

  function reset(): void {
    resources = createResources();
  }

  function snapshot(): ResourceSnapshot[] {
    return resources.map((resource) => ({
      id: resource.id,
      name: resource.name,
      capacity: resource.capacity,
      holders: [...resource.holders],
      waiters: [...resource.waiters],
    }));
  }

  function hasWaiters(): boolean {
    return resources.some((resource) => resource.waiters.length > 0);
  }

  function waitersOf(resourceId: ResourceId): readonly Pid[] {
    return find(resourceId)?.waiters ?? [];
  }

  function holderOf(resourceId: ResourceId): Pid | null {
    return find(resourceId)?.holders[0] ?? null;
  }

  function invariants(): string[] {
    const violations: string[] = [];

    for (const resource of resources) {
      if (resource.holders.length > resource.capacity) {
        violations.push(
          `${resource.id} has ${resource.holders.length} holders, capacity is ${resource.capacity}.`,
        );
      }

      if (new Set(resource.waiters).size !== resource.waiters.length) {
        violations.push(`${resource.id} has duplicate waiters.`);
      }

      for (const holder of resource.holders) {
        if (resource.waiters.includes(holder)) {
          violations.push(`${resource.id} holder PID ${holder} is also in its wait queue.`);
        }

        if (!process.isAlive(holder)) {
          violations.push(`${resource.id} is held by non-live PID ${holder}.`);
        }
      }

      for (const waiter of resource.waiters) {
        if (!process.isAlive(waiter)) {
          violations.push(`${resource.id} has a non-live waiter PID ${waiter}.`);
        }
      }
    }

    return violations;
  }

  return {
    request,
    release,
    releaseAll,
    snapshot,
    hasWaiters,
    waitersOf,
    holderOf,
    reset,
    invariants,
  };
}
