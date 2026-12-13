/**
 * Physical frames, per-process page tables, allocation, faults, and
 * fragmentation — FEATURES.md F-040–F-043/F-046, INTERFACES.md §7,
 * ARCHITECTURE.md §6.6.
 *
 * K-010 owns the frame allocator and page tables; K-011 adds simulated page
 * access, page faults, and policy-driven eviction. Swap slots arrive in K-013,
 * so an evicted page becomes a non-resident placeholder (`SWAPPED` with no
 * slot) that reloads on demand without carrying its old contents. The page
 * table therefore never lies about residency, and K-013 only has to fill in
 * the slot accounting.
 *
 * Frames are the single source of truth: a page table entry only points at a
 * frame, and the frame's owner back-reference is what every invariant checks.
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
import { createPageReplacement } from "./page-replacement";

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

export interface EvictedPage {
  pid: Pid;
  virtualPage: VirtualPage;
  frame: FrameIndex;
}

export type AccessResult =
  | {
      ok: true;
      /** True when the page was not resident and had to be loaded. */
      fault: boolean;
      frame: FrameIndex;
      evicted: EvictedPage | null;
    }
  | { ok: false; error: SyscallError };

export interface PageStats {
  residentPages: number;
  swappedPages: number;
}

export interface MemoryManager {
  /** Allocate whole frames for a process; never throws for an expected failure. */
  allocate(pid: Pid, requestedMB: number): AllocationResult;
  /** Simulate a page access, raising a fault when the page is not resident. */
  access(pid: Pid, virtualPage: VirtualPage): AccessResult;
  /**
   * Switch the replacement policy. Nothing is evicted at switch time; the new
   * policy applies to the next victim selection. Invalid policies are logged
   * and ignored rather than thrown, because the observer API returns `void`.
   */
  setPolicy(policy: PageReplacementPolicy): void;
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

  /**
   * Evict one page owned by a process other than `excludePid`, using the active
   * replacement strategy. The victim loses its frame and becomes a non-resident
   * placeholder until K-013 attaches a swap slot. The caller owns the freed
   * frame and any events; this helper only keeps the page table and frames
   * consistent.
   */
  function evictPage(excludePid: Pid): EvictedPage | null {
    const candidates = frames.filter((frame) => frame.ownerPid !== excludePid);
    const victimIndex = createPageReplacement(policy).selectVictim(candidates, { tick: now() });

    if (victimIndex === null) {
      return null;
    }

    const frame = frames[victimIndex];

    if (frame === undefined || frame.ownerPid === null || frame.virtualPage === null) {
      return null;
    }

    const victim: EvictedPage = {
      pid: frame.ownerPid,
      virtualPage: frame.virtualPage,
      frame: frame.index,
    };
    const table = tables.get(victim.pid);
    const page = table?.pages.find((entry) => entry.virtualPage === victim.virtualPage);

    if (page !== undefined) {
      page.state = "SWAPPED";
      page.frame = null;
      page.loadTick = null;
      // No swap slot until K-013 wires the swap area.
      page.swapSlot = null;
    }

    frame.ownerPid = null;
    frame.virtualPage = null;
    frame.loadTick = null;
    frame.lastAccessTick = null;

    logger.warn(
      "memory",
      `Evicted PID ${victim.pid} page ${victim.virtualPage} from frame ${victim.frame}.`,
    );

    return victim;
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

    if (pagesNeeded > frameCount) {
      logger.warn(
        "memory",
        `PID ${pid} requested ${requestedMB} MB (${pagesNeeded} frames) but physical memory only has ${frameCount} frames.`,
      );

      return {
        ok: false,
        error: {
          code: "OUT_OF_MEMORY",
          message: `PID ${pid} needs ${pagesNeeded} frame(s); only ${frameCount} exist.`,
        },
      };
    }

    const chosen = frames
      .filter((frame) => frame.ownerPid === null)
      .slice(0, pagesNeeded)
      .map((frame) => frame.index);

    // ARCHITECTURE.md §6.6: when no frame is free, evict via the policy. K-011
    // has no swap yet, so the victim becomes a reloadable placeholder.
    while (chosen.length < pagesNeeded) {
      const victim = evictPage(pid);

      if (victim === null) {
        return {
          ok: false,
          error: {
            code: "OUT_OF_MEMORY",
            message: `PID ${pid} needs ${pagesNeeded} frame(s) but no victim could be evicted.`,
          },
        };
      }

      chosen.push(victim.frame);
    }

    const loadTick = now();
    const pages: PageSnapshot[] = chosen.map((frameIndex, virtualPage) => {
      const frame = frames[frameIndex];
      // Every chosen frame is free by now: it was either unused or just
      // vacated by eviction.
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

  function access(pid: Pid, virtualPage: VirtualPage): AccessResult {
    const table = tables.get(pid);

    if (table === undefined) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: `PID ${pid} has no page table.`,
        },
      };
    }

    if (!Number.isInteger(virtualPage) || virtualPage < 0 || virtualPage >= table.pages.length) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: `PID ${pid} has no virtual page ${virtualPage}; it owns ${table.pages.length} page(s).`,
        },
      };
    }

    const page = table.pages[virtualPage];

    if (page === undefined) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: `PID ${pid} has no virtual page ${virtualPage}.`,
        },
      };
    }

    const tick = now();

    if (page.state === "RESIDENT" && page.frame !== null) {
      // A resident hit updates LRU/FIFO metadata but is deliberately silent:
      // a busy process must not flood the event log.
      page.lastAccessTick = tick;
      const frame = frames[page.frame];

      if (frame !== undefined) {
        frame.lastAccessTick = tick;
      }

      return { ok: true, fault: false, frame: page.frame, evicted: null };
    }

    let frameIndex = frames.find((frame) => frame.ownerPid === null)?.index ?? null;
    let evicted: EvictedPage | null = null;

    if (frameIndex === null) {
      evicted = evictPage(pid);
      frameIndex = evicted?.frame ?? null;
    }

    if (frameIndex === null) {
      logger.warn(
        "memory",
        `Page fault for PID ${pid} page ${virtualPage} could not be satisfied: no free frame and no evictable victim.`,
      );

      return {
        ok: false,
        error: {
          code: "OUT_OF_MEMORY",
          message: `PID ${pid} faulted on page ${virtualPage} with no frame available.`,
        },
      };
    }

    const frame = frames[frameIndex];

    if (frame === undefined) {
      return {
        ok: false,
        error: {
          code: "OUT_OF_MEMORY",
          message: `Frame ${frameIndex} vanished while loading PID ${pid} page ${virtualPage}.`,
        },
      };
    }

    page.state = "RESIDENT";
    page.frame = frameIndex;
    page.swapSlot = null;
    page.loadTick = tick;
    page.lastAccessTick = tick;
    page.dirty = false;
    frame.ownerPid = pid;
    frame.virtualPage = virtualPage;
    frame.loadTick = tick;
    frame.lastAccessTick = tick;

    counters.pageFaults += 1;

    const eviction = evicted === null ? null : { ...evicted };

    bus.emit(tick, "memory:page-fault", {
      pid,
      virtualPage,
      frame: frameIndex,
      evicted: eviction,
    });
    logger.info(
      "memory",
      `Page fault: PID ${pid} page ${virtualPage} loaded into frame ${frameIndex}${
        eviction === null
          ? ""
          : ` after evicting PID ${eviction.pid} page ${eviction.virtualPage} from frame ${eviction.frame}`
      }.`,
    );

    return { ok: true, fault: true, frame: frameIndex, evicted: eviction };
  }

  function setPolicy(next: PageReplacementPolicy): void {
    if (next !== "FIFO" && next !== "LRU") {
      logger.warn(
        "memory",
        `Ignored page-replacement policy "${String(next)}"; expected FIFO or LRU.`,
      );
      return;
    }

    if (next === policy) {
      return;
    }

    const from = policy;
    policy = next;
    bus.emit(now(), "memory:policy-changed", { from, to: next });
    logger.info(
      "memory",
      `Page replacement policy switched from ${from} to ${next} at tick ${now()}.`,
    );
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
          // K-011 evicts without a swap slot; K-013 makes a slot mandatory.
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
    access,
    setPolicy,
    free,
    pageStats,
    snapshot,
    invariants,
    reset,
  };
}
