/**
 * Executable form of INTERFACES.md §16 (invariants).
 *
 * The snapshot intentionally hides internal page tables and swap-slot tables,
 * so invariants about resident pages are checked through their observable
 * projection: frame ownership, unique (PID, virtual page) pairs, page bounds,
 * and per-process resident/swapped page counts.
 *
 * Violations are collected and reported in one assertion so a failing scenario
 * lists every broken invariant with its exact context, while hot scenario
 * loops stay fast (one expect per snapshot plus one per event history).
 */

import { expect } from "vitest";

import { CPU_TIMELINE_LIMIT } from "../../src/shared/constants";
import type { KernelClient, KernelSnapshot } from "../../src/shared/contracts";

const RESOURCE_IDS = ["R1", "R2", "R3"] as const;

export interface KernelInvariantOptions {
  /**
   * Transitional tolerance for the canned mock scenario fixtures only. Two
   * fixture rows in `src/mocks/scenarios.ts` (UI-owned) drift from the strict
   * page accounting: memory-pressure PID 6 reports 3 pages for 128 MB, and
   * recovery's DONE PID 6 still reports 1 resident page. Tracked as K2U-005.
   * Live kernels and every kernel scenario always use the strict default.
   */
  allowMockFixturePageDrift?: boolean;
}

class Violations {
  readonly messages: string[] = [];

  check(condition: unknown, message: string): void {
    if (!condition) {
      this.messages.push(message);
    }
  }

  assert(label: string): void {
    if (this.messages.length > 0) {
      expect(this.messages, `${label} invariant violation(s)`).toEqual([]);
    }
  }
}

export function assertKernelInvariants(
  snapshot: KernelSnapshot,
  options: KernelInvariantOptions = {},
): void {
  const allowMockFixturePageDrift = options.allowMockFixturePageDrift ?? false;
  const violations = new Violations();
  const { processes, scheduler, memory, resources, deadlock } = snapshot;
  const byPid = new Map(processes.map((process) => [process.pid, process]));

  violations.check(snapshot.booted === true, "booted must be true");
  violations.check(
    Number.isInteger(snapshot.tick) && snapshot.tick >= 0,
    `tick ${snapshot.tick} must be a non-negative integer`,
  );
  violations.check(
    Number.isInteger(snapshot.lastEventSeq) && snapshot.lastEventSeq >= 0,
    `lastEventSeq ${snapshot.lastEventSeq} must be a non-negative integer`,
  );

  // Snapshot processes are listed in ascending PID order.
  for (let index = 1; index < processes.length; index += 1) {
    violations.check(
      (processes[index - 1]?.pid ?? -1) < (processes[index]?.pid ?? -1),
      "processes must be in strictly ascending PID order",
    );
  }

  // §16.2: at most one process is RUNNING, and it is the scheduler's current one.
  const running = processes.filter((process) => process.state === "RUNNING");
  violations.check(running.length <= 1, `${running.length} processes are RUNNING`);

  // §16.1: currentPid is null or refers to a RUNNING process.
  if (scheduler.currentPid !== null) {
    const current = byPid.get(scheduler.currentPid);
    violations.check(
      current !== undefined,
      `scheduler.currentPid ${scheduler.currentPid} must exist`,
    );
    violations.check(
      current?.state === "RUNNING",
      `scheduler.currentPid ${scheduler.currentPid} must be RUNNING`,
    );
  }

  violations.check(
    running[0]?.pid === (scheduler.currentPid ?? undefined),
    `RUNNING PID ${running[0]?.pid ?? "none"} must equal currentPid ${scheduler.currentPid ?? "none"}`,
  );

  // §16.3: every readyQueue pid is READY and appears once.
  const readyQueue = scheduler.readyQueue;
  violations.check(
    new Set(readyQueue).size === readyQueue.length,
    "readyQueue must not contain duplicate PIDs",
  );

  for (const pid of readyQueue) {
    violations.check(byPid.get(pid)?.state === "READY", `readyQueue PID ${pid} must be READY`);
  }

  // §16.7 and §16.8: frame and swap arithmetic.
  violations.check(memory.frameSizeMB > 0, "frameSizeMB must be positive");
  violations.check(
    memory.frames.length === memory.totalMB / memory.frameSizeMB,
    `frames length ${memory.frames.length} must equal totalMB / frameSizeMB`,
  );
  const ownedFrames = memory.frames.filter((frame) => frame.ownerPid !== null).length;
  violations.check(
    memory.usedFrames === ownedFrames,
    `usedFrames ${memory.usedFrames} must equal owned frames ${ownedFrames}`,
  );
  violations.check(
    memory.freeFrames === memory.frames.length - memory.usedFrames,
    `freeFrames ${memory.freeFrames} must equal frames - usedFrames`,
  );
  violations.check(
    memory.freeFrames + memory.usedFrames === memory.frames.length,
    "freeFrames + usedFrames must equal the frame count",
  );
  violations.check(
    memory.swapUsedMB % memory.frameSizeMB === 0,
    `swapUsedMB ${memory.swapUsedMB} must be a multiple of frameSizeMB`,
  );
  violations.check(
    memory.swapUsedMB + memory.swapFreeSlots * memory.frameSizeMB === memory.swapTotalMB,
    `swapUsedMB + swapFreeSlots * frameSizeMB must equal swapTotalMB ${memory.swapTotalMB}`,
  );

  // §16.13 (and the contract's documented paging rule).
  violations.check(
    memory.internalFragmentationMB >= 0,
    "internalFragmentationMB must be non-negative",
  );
  violations.check(memory.externalFragmentationMB === 0, "externalFragmentationMB must be 0");

  // §16.5 and §16.6 through the frame-table projection.
  const framePages = new Set<string>();
  const framesPerPid = new Map<number, number>();

  for (const frame of memory.frames) {
    if (frame.ownerPid === null) {
      violations.check(
        frame.virtualPage === null && frame.loadTick === null && frame.lastAccessTick === null,
        `free frame ${frame.index} must have null page metadata`,
      );
      continue;
    }

    const owner = byPid.get(frame.ownerPid);
    violations.check(
      owner !== undefined,
      `frame ${frame.index} owner ${frame.ownerPid} must exist`,
    );
    // §16.4: a DONE process owns no frames.
    violations.check(
      owner?.state !== "DONE",
      `frame ${frame.index} is owned by DONE PID ${frame.ownerPid}`,
    );
    violations.check(frame.virtualPage !== null, `frame ${frame.index} must name its virtual page`);
    violations.check(frame.loadTick !== null, `frame ${frame.index} must have a loadTick`);
    violations.check(
      frame.lastAccessTick !== null,
      `frame ${frame.index} must have a lastAccessTick`,
    );

    const key = `${frame.ownerPid}:${frame.virtualPage}`;
    violations.check(!framePages.has(key), `page ${key} must map to exactly one frame`);
    framePages.add(key);

    const pageCount = Math.ceil((owner?.memoryRequestedMB ?? 0) / memory.frameSizeMB);
    violations.check(
      (frame.virtualPage ?? -1) >= 0 && (frame.virtualPage ?? pageCount) < pageCount,
      `frame ${frame.index} virtualPage ${frame.virtualPage} out of range for PID ${frame.ownerPid} (${pageCount} pages)`,
    );

    framesPerPid.set(frame.ownerPid, (framesPerPid.get(frame.ownerPid) ?? 0) + 1);
  }

  let liveRequestedMB = 0;
  let liveSwappedPages = 0;

  for (const process of processes) {
    const pid = process.pid;
    violations.check(
      process.memoryRequestedMB >= 0,
      `PID ${pid} memoryRequestedMB must be non-negative`,
    );
    violations.check(process.residentPages >= 0, `PID ${pid} residentPages must be non-negative`);
    violations.check(process.swappedPages >= 0, `PID ${pid} swappedPages must be non-negative`);
    violations.check(
      new Set(process.heldResources).size === process.heldResources.length,
      `PID ${pid} heldResources must not contain duplicates`,
    );

    if (process.state === "DONE") {
      // §16.4: no frames, swap slots, open files, or held resources.
      violations.check(
        process.heldResources.length === 0,
        `DONE PID ${pid} must hold no resources`,
      );
      violations.check(process.openFileCount === 0, `DONE PID ${pid} must have no open files`);
      violations.check(process.waitingFor === null, `DONE PID ${pid} must not be waiting`);

      if (!allowMockFixturePageDrift) {
        violations.check(process.residentPages === 0, `DONE PID ${pid} must have 0 resident pages`);
        violations.check(process.swappedPages === 0, `DONE PID ${pid} must have 0 swapped pages`);
      }

      violations.check((framesPerPid.get(pid) ?? 0) === 0, `DONE PID ${pid} must own no frames`);
      continue;
    }

    const pages = process.residentPages + process.swappedPages;
    const requestedPages = Math.ceil(process.memoryRequestedMB / memory.frameSizeMB);

    // Every resident page maps to a frame owned by this PID; every virtual
    // page is either resident or swapped.
    violations.check(
      process.residentPages === (framesPerPid.get(pid) ?? 0),
      `PID ${pid} residentPages ${process.residentPages} must equal owned frames ${framesPerPid.get(pid) ?? 0}`,
    );

    if (!allowMockFixturePageDrift) {
      violations.check(
        pages === requestedPages,
        `PID ${pid} resident+swapped pages ${pages} must equal requested pages ${requestedPages}`,
      );
    }

    violations.check(
      process.memoryRequestedMB <= pages * memory.frameSizeMB,
      `PID ${pid} memoryRequestedMB ${process.memoryRequestedMB} exceeds ${pages} pages`,
    );

    liveRequestedMB += process.memoryRequestedMB;
    liveSwappedPages += process.swappedPages;

    for (const resourceId of process.heldResources) {
      const resource = resources.find((entry) => entry.id === resourceId);
      violations.check(resource !== undefined, `held resource ${resourceId} must exist`);
      violations.check(
        resource?.holders.includes(pid) === true,
        `resource ${resourceId} holders must contain PID ${pid}`,
      );
    }
  }

  violations.check(
    liveSwappedPages === memory.swapUsedMB / memory.frameSizeMB,
    `swapped page sum ${liveSwappedPages} must equal swapUsedMB / frameSizeMB`,
  );

  // §16.14: requested memory fits in allocated pages plus pending requests.
  // The synchronous kernel queues no pending memory requests, so pending is 0.
  const allocatedPages = memory.usedFrames + memory.swapUsedMB / memory.frameSizeMB;
  violations.check(
    liveRequestedMB <= allocatedPages * memory.frameSizeMB,
    `live requested memory ${liveRequestedMB} MB exceeds allocated ${allocatedPages * memory.frameSizeMB} MB`,
  );

  // §16.11: R1, R2, R3 appear exactly once.
  violations.check(
    resources.length === RESOURCE_IDS.length &&
      RESOURCE_IDS.every((id) => resources.some((resource) => resource.id === id)),
    "resources must contain R1, R2, R3 exactly once",
  );

  for (const resource of resources) {
    violations.check(
      resource.holders.length <= resource.capacity,
      `resource ${resource.id} holders exceed capacity ${resource.capacity}`,
    );
    violations.check(
      new Set(resource.holders).size === resource.holders.length,
      `resource ${resource.id} holders must not contain duplicates`,
    );
    violations.check(
      new Set(resource.waiters).size === resource.waiters.length,
      `resource ${resource.id} waiters must not contain duplicates`,
    );

    for (const pid of resource.holders) {
      const holder = byPid.get(pid);
      violations.check(
        holder !== undefined && holder.state !== "DONE",
        `resource ${resource.id} holder ${pid} must be live`,
      );
      violations.check(
        holder?.heldResources.includes(resource.id) === true,
        `resource ${resource.id} holder ${pid} must list it in heldResources`,
      );
      violations.check(
        !resource.waiters.includes(pid),
        `resource ${resource.id} holder ${pid} must not also be a waiter`,
      );
    }

    for (const pid of resource.waiters) {
      const waiter = byPid.get(pid);
      violations.check(
        waiter !== undefined && waiter.state !== "DONE",
        `resource ${resource.id} waiter ${pid} must be live`,
      );
    }
  }

  // §16.12: a deadlock cycle only contains WAITING processes and resources
  // held within the cycle.
  if (deadlock.detected) {
    violations.check(deadlock.cycle.length > 0, "deadlock cycle must not be empty");
    violations.check(
      new Set(deadlock.cycle).size === deadlock.cycle.length,
      "deadlock cycle PIDs must be unique",
    );
    violations.check(deadlock.resources.length > 0, "deadlock resources must not be empty");

    for (const pid of deadlock.cycle) {
      const process = byPid.get(pid);
      violations.check(process !== undefined, `deadlock cycle PID ${pid} must exist`);
      violations.check(process?.state === "WAITING", `deadlock cycle PID ${pid} must be WAITING`);
      violations.check(
        process?.waitingFor?.kind === "resource",
        `deadlock cycle PID ${pid} must wait on a resource`,
      );

      if (process?.waitingFor?.kind === "resource") {
        violations.check(
          deadlock.resources.includes(process.waitingFor.resourceId),
          `deadlock PID ${pid} waits on ${process.waitingFor.resourceId} outside the reported resources`,
        );
        violations.check(
          process.waitingFor.holderPid !== null &&
            deadlock.cycle.includes(process.waitingFor.holderPid),
          `deadlock PID ${pid} waits on holder ${process.waitingFor.holderPid} outside the cycle`,
        );
      }
    }

    for (const resourceId of deadlock.resources) {
      const resource = resources.find((entry) => entry.id === resourceId);
      violations.check(resource !== undefined, `deadlock resource ${resourceId} must exist`);
      violations.check(
        resource?.holders.length === 1,
        `deadlock resource ${resourceId} must have exactly one holder`,
      );
      violations.check(
        deadlock.cycle.includes(resource?.holders[0] as number),
        `deadlock resource ${resourceId} holder must be inside the cycle`,
      );
      violations.check(
        deadlock.cycle.some((pid) => {
          const waiting = byPid.get(pid)?.waitingFor;
          return waiting?.kind === "resource" && waiting.resourceId === resourceId;
        }),
        `deadlock resource ${resourceId} must be waited on inside the cycle`,
      );
    }
  } else {
    violations.check(deadlock.cycle.length === 0, "safe state must have an empty deadlock cycle");
    violations.check(deadlock.resources.length === 0, "safe state must have no deadlock resources");
  }

  // §16.10: capped CPU timeline with strictly increasing ticks.
  const timeline = snapshot.cpuTimeline;
  violations.check(
    timeline.length <= CPU_TIMELINE_LIMIT,
    `cpuTimeline length ${timeline.length} exceeds ${CPU_TIMELINE_LIMIT}`,
  );

  for (let index = 0; index < timeline.length; index += 1) {
    const slice = timeline[index];

    if (slice === undefined) {
      violations.check(false, `cpuTimeline[${index}] must exist`);
      continue;
    }

    violations.check(
      Number.isInteger(slice.tick) && slice.tick >= 0 && slice.tick <= snapshot.tick,
      `cpuTimeline[${index}] tick ${slice.tick} must be within 0..${snapshot.tick}`,
    );

    if (index > 0) {
      violations.check(
        slice.tick > (timeline[index - 1]?.tick ?? Infinity),
        `cpuTimeline ticks must strictly increase at index ${index}`,
      );
    }
  }

  violations.check(
    snapshot.stats.cpuBusyTicks + snapshot.stats.cpuIdleTicks >= 0,
    "cpuBusyTicks + cpuIdleTicks must be non-negative",
  );

  violations.assert("kernel snapshot §16");
}

export function assertObserverInvariants(kernel: KernelClient): void {
  const snapshot = kernel.getSnapshot().kernel;
  const events = kernel.getEvents();
  const violations = new Violations();
  let previousSeq = 0;
  let previousTick = 0;

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];

    if (event === undefined) {
      violations.check(false, `event[${index}] must exist`);
      continue;
    }

    violations.check(
      Number.isInteger(event.seq) && event.seq > 0,
      `event[${index}] seq ${event.seq} must be a positive integer`,
    );
    violations.check(
      Number.isInteger(event.tick) && event.tick >= 0 && event.tick <= snapshot.tick,
      `event[${index}] tick ${event.tick} must be within 0..${snapshot.tick}`,
    );
    violations.check(event.payload !== undefined, `event[${index}] payload must be defined`);

    if (index > 0) {
      // §16.9: seq is strictly increasing; ticks are non-decreasing because
      // several events can share one tick.
      violations.check(
        event.seq > previousSeq,
        `event seq ${event.seq} must be greater than previous ${previousSeq}`,
      );
      violations.check(
        event.tick >= previousTick,
        `event tick ${event.tick} must not decrease from ${previousTick}`,
      );
    }

    previousSeq = event.seq;
    previousTick = event.tick;
  }

  if (events.length > 0) {
    violations.check(
      snapshot.lastEventSeq === previousSeq,
      `lastEventSeq ${snapshot.lastEventSeq} must equal newest event seq ${previousSeq}`,
    );
  } else {
    violations.check(snapshot.lastEventSeq === 0, "empty history must have lastEventSeq 0");
  }

  violations.assert("observer §16.9");
  assertKernelInvariants(snapshot);
}

export interface InvariantMonitor {
  /** Assert §16 and §16.9 monotonicity against the previous observation. */
  check(): void;
  /** Call after an intentional `reset()` so tick 0 is a new baseline. */
  resetBaseline(): void;
}

/**
 * Stateful wrapper used by scenario tests after every tick: in addition to the
 * snapshot/event checks it verifies that tick and lastEventSeq never move
 * backwards between observations.
 */
export function createInvariantMonitor(kernel: KernelClient): InvariantMonitor {
  let lastTick = -1;
  let lastEventSeq = 0;

  function baseline(): void {
    const snapshot = kernel.getSnapshot().kernel;
    lastTick = snapshot.tick;
    lastEventSeq = snapshot.lastEventSeq;
  }

  baseline();

  return {
    check(): void {
      assertObserverInvariants(kernel);

      const snapshot = kernel.getSnapshot().kernel;
      const violations: string[] = [];

      if (snapshot.tick < lastTick) {
        violations.push(`tick ${snapshot.tick} moved backwards from ${lastTick}`);
      }

      if (snapshot.lastEventSeq < lastEventSeq) {
        violations.push(
          `lastEventSeq ${snapshot.lastEventSeq} moved backwards from ${lastEventSeq}`,
        );
      }

      if (violations.length > 0) {
        expect(violations, "observer §16.9 monotonicity violation(s)").toEqual([]);
      }

      lastTick = snapshot.tick;
      lastEventSeq = snapshot.lastEventSeq;
    },
    resetBaseline: baseline,
  };
}
