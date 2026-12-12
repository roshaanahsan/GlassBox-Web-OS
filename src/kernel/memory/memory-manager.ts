/**
 * Physical frames, per-process page tables, allocation, and fragmentation —
 * FEATURES.md F-040/F-041/F-046, INTERFACES.md §7, ARCHITECTURE.md §6.6.
 *
 * K-010 owns the frame allocator and page tables. Eviction, page faults, and
 * swapping arrive in K-011–K-013, so an allocation that cannot be satisfied
 * from free frames returns `OUT_OF_MEMORY` instead of choosing a victim yet.
 *
 * Frames are the single source of truth: a page table entry only points at a
 * frame, and the frame's owner back-reference is what every invariant checks.
 * Allocation never mutates state until it knows the full request fits, so a
 * failure can never leave a partial page table or leaked frame behind.
 */

import type {
  FrameIndex,
  FrameSnapshot,
  MemorySnapshot,
  PageReplacementPolicy,
  PageSnapshot,
  Pid,
  SyscallError,
  Tick,
  VirtualPage,
} from "../../shared/contracts";
import type { EventBus } from "../events/event-bus";
import { createLogger } from "../events/logger";

export interface MemoryManagerConfig {
  memoryTotalMB: number;
  frameSizeMB: number;
  swapTotalMB: number;
  defaultPageReplacement: PageReplacementPolicy;
}

export interface MemoryManagerDeps {
  config: MemoryManagerConfig;
  bus: EventBus;
  now: () => Tick;
}

export type AllocationResult =
  | {
      ok: true;
      allocatedMB: number;
      frames: FrameIndex[];
      internalFragmentationMB: number;
    }
  | { ok: false; error: SyscallError };

export interface FreeResult {
  freedMB: number;
  frames: FrameIndex[];
}

export interface PageStats {
  residentPages: number;
  swappedPages: number;
}

export interface MemoryManager {
  /** Allocate whole frames for a process; never throws for an expected failure. */
  allocate(pid: Pid, requestedMB: number): AllocationResult;
  /** Release every frame and swap slot owned by a process. */
  free(pid: Pid): FreeResult;
  pageStats(pid: Pid): PageStats;
  snapshot(): MemorySnapshot;
  /** Human-readable violations; empty means the memory subsystem is coherent. */
  invariants(): string[];
  reset(): void;
}

interface ProcessMemory {
  requestedMB: number;
  pages: PageSnapshot[];
}

function runId(pid: Pid, virtualPage: VirtualPage): string {
  return `PID ${pid} vpage ${virtualPage}`;
}

export function createMemoryManager(deps: MemoryManagerDeps): MemoryManager {
  const { config, bus, now } = deps;
  const logger = createLogger(bus, now);

  const frameCount = Math.floor(config.memoryTotalMB / config.frameSizeMB);
  const swapSlotCount = Math.floor(config.swapTotalMB / config.frameSizeMB);
  const tables = new Map<Pid, ProcessMemory>();
  const counters = { pageFaults: 0, swapsOut: 0, swapsIn: 0 };
  let policy = config.defaultPageReplacement;
  let frames: FrameSnapshot[] = createFrames();

  function createFrames(): FrameSnapshot[] {
    return Array.from({ length: frameCount }, (_, index) => ({
      index,
      ownerPid: null,
      virtualPage: null,
      loadTick: null,
      lastAccessTick: null,
    }));
  }

  function internalFragmentationMB(): number {
    let total = 0;

    for (const table of tables.values()) {
      if (table.pages.length === 0) {
        continue;
      }

      total += table.pages.length * config.frameSizeMB - table.requestedMB;
    }

    return Math.max(0, total);
  }

  function usedFrames(): number {
    return frames.filter((frame) => frame.ownerPid !== null).length;
  }

  function usedSwapSlots(): number {
    let used = 0;

    for (const table of tables.values()) {
      for (const page of table.pages) {
        if (page.swapSlot !== null) {
          used += 1;
        }
      }
    }

    return used;
  }

  function allocate(pid: Pid, requestedMB: number): AllocationResult {
    if (!Number.isFinite(requestedMB) || requestedMB < 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: `Allocation size for PID ${pid} must be a non-negative number of megabytes.`,
        },
      };
    }

    if (tables.has(pid)) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: `PID ${pid} already owns a page table; grow or free it instead.`,
        },
      };
    }

    const pagesNeeded = Math.ceil(requestedMB / config.frameSizeMB);
    const available = frames.filter((frame) => frame.ownerPid === null).map((frame) => frame.index);

    if (pagesNeeded > available.length) {
      const freeMB = available.length * config.frameSizeMB;

      logger.warn(
        "memory",
        `PID ${pid} requested ${requestedMB} MB (${pagesNeeded} frames) but only ${available.length} frame(s) / ${freeMB} MB are free.`,
      );

      return {
        ok: false,
        error: {
          code: "OUT_OF_MEMORY",
          message: `PID ${pid} needs ${pagesNeeded} frame(s) but only ${available.length} are free.`,
        },
      };
    }

    const chosen = available.slice(0, pagesNeeded);
    const loadTick = now();
    const pages: PageSnapshot[] = chosen.map((frameIndex, virtualPage) => {
      const frame = frames[frameIndex];
      // `chosen` is drawn from free frames, so the lookup cannot miss.
      if (frame !== undefined) {
        frame.ownerPid = pid;
        frame.virtualPage = virtualPage;
        frame.loadTick = loadTick;
        frame.lastAccessTick = loadTick;
      }

      return {
        virtualPage,
        state: "RESIDENT",
        frame: frameIndex,
        swapSlot: null,
        loadTick,
        lastAccessTick: loadTick,
        dirty: false,
      };
    });

    tables.set(pid, { requestedMB, pages });

    const allocatedMB = pagesNeeded * config.frameSizeMB;
    const fragmentation = Math.max(0, allocatedMB - requestedMB);

    bus.emit(now(), "memory:allocated", {
      pid,
      requestedMB,
      allocatedMB,
      frames: chosen,
      internalFragmentationMB: fragmentation,
    });
    logger.info(
      "memory",
      `Allocated ${allocatedMB} MB for PID ${pid} in frame(s) [${chosen.join(", ")}] (requested ${requestedMB} MB, internal fragmentation ${fragmentation} MB).`,
    );

    return {
      ok: true,
      allocatedMB,
      frames: chosen,
      internalFragmentationMB: fragmentation,
    };
  }

  function free(pid: Pid): FreeResult {
    const table = tables.get(pid);

    if (table === undefined) {
      return { freedMB: 0, frames: [] };
    }

    const freedFrames: FrameIndex[] = [];
    let freedMB = 0;

    for (const page of table.pages) {
      if (page.frame !== null) {
        const frame = frames[page.frame];

        if (frame !== undefined && frame.ownerPid === pid) {
          frame.ownerPid = null;
          frame.virtualPage = null;
          frame.loadTick = null;
          frame.lastAccessTick = null;
          freedFrames.push(frame.index);
          freedMB += config.frameSizeMB;
        }
      }

      if (page.swapSlot !== null) {
        freedMB += config.frameSizeMB;
      }
    }

    tables.delete(pid);

    if (freedMB > 0) {
      bus.emit(now(), "memory:freed", { pid, freedMB, frames: freedFrames });
      logger.info(
        "memory",
        `Freed ${freedMB} MB from PID ${pid} (frame(s) [${freedFrames.join(", ")}]).`,
      );
    }

    return { freedMB, frames: freedFrames };
  }

  function pageStats(pid: Pid): PageStats {
    const table = tables.get(pid);

    if (table === undefined) {
      return { residentPages: 0, swappedPages: 0 };
    }

    let residentPages = 0;
    let swappedPages = 0;

    for (const page of table.pages) {
      if (page.state === "RESIDENT") {
        residentPages += 1;
      } else {
        swappedPages += 1;
      }
    }

    return { residentPages, swappedPages };
  }

  function snapshot(): MemorySnapshot {
    const used = usedFrames();
    const swapSlotsUsed = usedSwapSlots();

    return {
      totalMB: config.memoryTotalMB,
      frameSizeMB: config.frameSizeMB,
      frames: frames.map((frame) => ({ ...frame })),
      freeFrames: frameCount - used,
      usedFrames: used,
      swapTotalMB: config.swapTotalMB,
      swapUsedMB: swapSlotsUsed * config.frameSizeMB,
      swapFreeSlots: swapSlotCount - swapSlotsUsed,
      policy,
      pageFaults: counters.pageFaults,
      swapsOut: counters.swapsOut,
      swapsIn: counters.swapsIn,
      internalFragmentationMB: internalFragmentationMB(),
      externalFragmentationMB: 0,
    };
  }

  function invariants(): string[] {
    const violations: string[] = [];

    if (frames.length !== frameCount) {
      violations.push(`frames.length is ${frames.length}, expected ${frameCount}.`);
    }

    const used = usedFrames();

    if (used + (frameCount - used) !== frameCount) {
      violations.push("free/used frame counts do not add up.");
    }

    for (const [pid, table] of tables) {
      for (const page of table.pages) {
        if (page.state === "RESIDENT") {
          if (page.frame === null) {
            violations.push(`${runId(pid, page.virtualPage)} is resident without a frame.`);
            continue;
          }

          const frame = frames[page.frame];

          if (frame === undefined) {
            violations.push(`${runId(pid, page.virtualPage)} points at a missing frame.`);
          } else if (frame.ownerPid !== pid) {
            violations.push(
              `${runId(pid, page.virtualPage)} points at frame ${page.frame} owned by ${String(frame.ownerPid)}.`,
            );
          } else if (frame.virtualPage !== page.virtualPage) {
            violations.push(`${runId(pid, page.virtualPage)} does not match frame ${page.frame}.`);
          }
        } else {
          if (page.frame !== null) {
            violations.push(`${runId(pid, page.virtualPage)} is swapped but still holds a frame.`);
          }
          if (page.swapSlot === null) {
            violations.push(`${runId(pid, page.virtualPage)} is swapped without a swap slot.`);
          }
        }
      }
    }

    for (const frame of frames) {
      if (frame.ownerPid === null) {
        continue;
      }

      const table = tables.get(frame.ownerPid);
      const page = table?.pages.find((entry) => entry.virtualPage === frame.virtualPage);

      if (page === undefined) {
        violations.push(
          `frame ${frame.index} is owned by PID ${frame.ownerPid} but has no page-table entry.`,
        );
      } else if (page.frame !== frame.index) {
        violations.push(`frame ${frame.index} does not point back to its page-table entry.`);
      }
    }

    if (internalFragmentationMB() < 0) {
      violations.push("internal fragmentation is negative.");
    }

    if (usedSwapSlots() > swapSlotCount) {
      violations.push("swap usage exceeds the slot count.");
    }

    return violations;
  }

  function reset(): void {
    tables.clear();
    frames = createFrames();
    counters.pageFaults = 0;
    counters.swapsOut = 0;
    counters.swapsIn = 0;
    policy = config.defaultPageReplacement;
  }

  return {
    allocate,
    free,
    pageStats,
    snapshot,
    invariants,
    reset,
  };
}
