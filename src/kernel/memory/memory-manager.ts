/**
 * Physical frames, per-process page tables, allocation, faults, swapping, and
 * fragmentation — FEATURES.md F-040–F-046, INTERFACES.md §7,
 * ARCHITECTURE.md §6.6.
 *
 * Owns the frame allocator, per-process page tables, simulated page access,
 * page faults, policy-driven eviction, and the 32-slot swap area. An evicted
 * page keeps its slot and reloads from swap on its next access. When the swap
 * area is full the manager refuses the eviction and reports `OUT_OF_MEMORY`;
 * choosing and killing an OOM victim belongs to the kernel facade, not the
 * memory manager.
 *
 * Frames and swap slots are the single source of truth: a page table entry
 * only points at one of them, and their owner back-references are what every
 * invariant checks. Allocation pre-checks both capacities before mutating
 * anything, so a failure can never leave a partial page table, leaked frame,
 * or orphaned slot behind.
 */

import type {
  FrameIndex,
  FrameSnapshot,
  MemorySnapshot,
  PageReplacementPolicy,
  PageSnapshot,
  Pid,
  SwapSlot,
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
  /** Grow a process's memory request, allocating whole frames as needed. */
  grow(pid: Pid, additionalMB: number): AllocationResult;
  /** Shrink a process's memory request, freeing trailing pages. */
  shrink(pid: Pid, mb: number): FreeResult;
  pageStats(pid: Pid): PageStats;
  /** Lightweight frame/swap availability counts for hot paths such as OOM. */
  freeCounts(): { freeFrames: number; swapFreeSlots: number };
  snapshot(): MemorySnapshot;
  /** Human-readable violations; empty means the memory subsystem is coherent. */
  invariants(): string[];
  reset(): void;
}

interface ProcessMemory {
  requestedMB: number;
  pages: PageSnapshot[];
}

interface SwapSlotOwner {
  pid: Pid;
  virtualPage: VirtualPage;
}

/** Fault-event shape plus the slot the victim was moved to. */
interface Eviction extends EvictedPage {
  swapSlot: SwapSlot;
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
  let swapSlots: Array<SwapSlotOwner | null> = createSwapSlots();

  function createFrames(): FrameSnapshot[] {
    return Array.from({ length: frameCount }, (_, index) => ({
      index,
      ownerPid: null,
      virtualPage: null,
      loadTick: null,
      lastAccessTick: null,
    }));
  }

  function createSwapSlots(): Array<SwapSlotOwner | null> {
    return Array.from<SwapSlotOwner | null>({ length: swapSlotCount }).fill(null);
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
    return swapSlots.filter((slot) => slot !== null).length;
  }

  function freeSwapSlots(): number {
    return swapSlotCount - usedSwapSlots();
  }

  function firstFreeSwapSlot(): SwapSlot | null {
    const index = swapSlots.findIndex((slot) => slot === null);

    return index < 0 ? null : index;
  }

  /**
   * Evict one page for `requesterPid`, using the active replacement strategy,
   * into a free swap slot. Other processes' pages go first; when the requester
   * owns every resident page it replaces one of its own, so a lone process can
   * still outgrow physical memory. If the swap area is full the
   * eviction is refused before any state changes, so callers can report
   * `OUT_OF_MEMORY` without rolling back. The caller owns the freed frame; this
   * helper keeps the page table, frame, and slot back-references consistent.
   */
  function evictPage(requesterPid: Pid): Eviction | null {
    const others = frames.filter(
      (frame) => frame.ownerPid !== null && frame.ownerPid !== requesterPid,
    );
    const candidates = others.length > 0 ? others : frames;
    const victimIndex = createPageReplacement(policy).selectVictim(candidates, { tick: now() });

    if (victimIndex === null) {
      return null;
    }

    const frame = frames[victimIndex];

    if (frame === undefined || frame.ownerPid === null || frame.virtualPage === null) {
      return null;
    }

    const slot = firstFreeSwapSlot();

    if (slot === null) {
      logger.warn(
        "memory",
        `Cannot evict PID ${frame.ownerPid} page ${frame.virtualPage}: the swap area is full.`,
      );
      return null;
    }

    const table = tables.get(frame.ownerPid);
    const page = table?.pages.find((entry) => entry.virtualPage === frame.virtualPage);

    if (page === undefined) {
      // A frame without a page-table entry is an invariant violation; refuse to
      // touch it rather than create an orphaned swap slot.
      return null;
    }

    const victim: Eviction = {
      pid: frame.ownerPid,
      virtualPage: frame.virtualPage,
      frame: frame.index,
      swapSlot: slot,
    };

    page.state = "SWAPPED";
    page.frame = null;
    page.loadTick = null;
    page.swapSlot = slot;
    swapSlots[slot] = { pid: victim.pid, virtualPage: victim.virtualPage };

    frame.ownerPid = null;
    frame.virtualPage = null;
    frame.loadTick = null;
    frame.lastAccessTick = null;

    counters.swapsOut += 1;
    bus.emit(now(), "memory:page-swapped-out", {
      pid: victim.pid,
      virtualPage: victim.virtualPage,
      frame: victim.frame,
      swapSlot: slot,
      policy,
    });
    logger.warn(
      "memory",
      `${policy} evicted PID ${victim.pid} page ${victim.virtualPage} from frame ${victim.frame} to swap slot ${slot}.`,
    );

    return victim;
  }

  type FrameReservation = { ok: true; frames: FrameIndex[] } | { ok: false; error: SyscallError };

  /**
   * Reserve `pagesNeeded` whole frames for a process, evicting by policy when
   * none are free. All capacity checks happen before an eviction, so a refused
   * reservation never leaves victims swapped out or a partial table behind.
   */
  function reserveFrames(pid: Pid, pagesNeeded: number): FrameReservation {
    if (pagesNeeded > frameCount) {
      logger.warn(
        "memory",
        `PID ${pid} needs ${pagesNeeded} frame(s) but physical memory only has ${frameCount} frames.`,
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
    const victimsNeeded = pagesNeeded - chosen.length;

    if (victimsNeeded > freeSwapSlots()) {
      logger.warn(
        "memory",
        `PID ${pid} needs ${victimsNeeded} eviction(s) but only ${freeSwapSlots()} swap slot(s) are free.`,
      );

      return {
        ok: false,
        error: {
          code: "OUT_OF_MEMORY",
          message: `PID ${pid} needs ${pagesNeeded} frame(s); only ${chosen.length} are free and swap cannot hold ${victimsNeeded} victim(s).`,
        },
      };
    }

    // ARCHITECTURE.md §6.6: when no frame is free, evict via the policy.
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

    return { ok: true, frames: chosen };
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
    const reservation = reserveFrames(pid, pagesNeeded);

    if (!reservation.ok) {
      return { ok: false, error: reservation.error };
    }

    const chosen = reservation.frames;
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

  function grow(pid: Pid, additionalMB: number): AllocationResult {
    if (!Number.isFinite(additionalMB) || additionalMB <= 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: "Growth size must be a positive number of megabytes.",
        },
      };
    }

    const table = tables.get(pid);

    if (table === undefined) {
      return {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: `PID ${pid} has no page table to grow.`,
        },
      };
    }

    const newRequestedMB = table.requestedMB + additionalMB;
    const targetPages = Math.ceil(newRequestedMB / config.frameSizeMB);
    const additionalPages = targetPages - table.pages.length;
    const newFrames: FrameIndex[] = [];

    if (additionalPages > 0) {
      const reservation = reserveFrames(pid, additionalPages);

      if (!reservation.ok) {
        return { ok: false, error: reservation.error };
      }

      const loadTick = now();

      for (let index = 0; index < additionalPages; index += 1) {
        const virtualPage = table.pages.length;
        const frameIndex = reservation.frames[index];

        if (frameIndex !== undefined) {
          const frame = frames[frameIndex];

          if (frame !== undefined) {
            frame.ownerPid = pid;
            frame.virtualPage = virtualPage;
            frame.loadTick = loadTick;
            frame.lastAccessTick = loadTick;
          }

          newFrames.push(frameIndex);
        }

        table.pages.push({
          virtualPage,
          state: "RESIDENT",
          frame: frameIndex ?? null,
          swapSlot: null,
          loadTick,
          lastAccessTick: loadTick,
          dirty: false,
        });
      }
    }

    table.requestedMB = newRequestedMB;

    const allocatedMB = additionalPages * config.frameSizeMB;
    const internalFragmentationMB = Math.max(0, targetPages * config.frameSizeMB - newRequestedMB);

    if (additionalPages > 0) {
      bus.emit(now(), "memory:allocated", {
        pid,
        requestedMB: additionalMB,
        allocatedMB,
        frames: [...newFrames],
        internalFragmentationMB,
      });
      logger.info(
        "memory",
        `Grew PID ${pid} by ${additionalMB} MB in frame(s) [${newFrames.join(", ")}].`,
      );
    }

    return {
      ok: true,
      allocatedMB,
      frames: newFrames,
      internalFragmentationMB,
    };
  }

  function shrink(pid: Pid, mb: number): FreeResult {
    const table = tables.get(pid);

    if (table === undefined || !Number.isFinite(mb) || mb <= 0) {
      return { freedMB: 0, frames: [] };
    }

    const amount = Math.min(mb, table.requestedMB);
    const newRequestedMB = Math.max(0, table.requestedMB - amount);
    const targetPages = Math.ceil(newRequestedMB / config.frameSizeMB);
    const freedFrames: FrameIndex[] = [];
    let freedMB = 0;

    while (table.pages.length > targetPages) {
      const page = table.pages.pop();

      if (page === undefined) {
        break;
      }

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
        swapSlots[page.swapSlot] = null;
        freedMB += config.frameSizeMB;
      }
    }

    table.requestedMB = newRequestedMB;

    if (freedMB > 0) {
      bus.emit(now(), "memory:freed", { pid, freedMB, frames: [...freedFrames] });
      logger.info(
        "memory",
        `Shrank PID ${pid} by ${mb} MB; freed ${freedMB} MB from frame(s) [${freedFrames.join(", ")}].`,
      );
    }

    return { freedMB, frames: freedFrames };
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
    let evicted: Eviction | null = null;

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

    // Capture the slot before the page table entry is overwritten: swapped
    // pages always have one, and the null check keeps resident faults safe.
    const previousSlot = page.swapSlot;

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

    if (previousSlot !== null) {
      swapSlots[previousSlot] = null;
      counters.swapsIn += 1;
    }

    const eviction =
      evicted === null
        ? null
        : { pid: evicted.pid, virtualPage: evicted.virtualPage, frame: evicted.frame };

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

    if (previousSlot !== null) {
      bus.emit(tick, "memory:page-swapped-in", {
        pid,
        virtualPage,
        frame: frameIndex,
        swapSlot: previousSlot,
      });
      logger.info(
        "memory",
        `Page swapped in: PID ${pid} page ${virtualPage} from slot ${previousSlot} into frame ${frameIndex}.`,
      );
    }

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
        swapSlots[page.swapSlot] = null;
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

  function freeCounts(): { freeFrames: number; swapFreeSlots: number } {
    return {
      freeFrames: frameCount - usedFrames(),
      swapFreeSlots: swapSlotCount - usedSwapSlots(),
    };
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

          if (page.swapSlot !== null) {
            violations.push(`${runId(pid, page.virtualPage)} is resident but still holds a slot.`);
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
            violations.push(`${runId(pid, page.virtualPage)} is swapped without a slot.`);
            continue;
          }

          if (page.swapSlot < 0 || page.swapSlot >= swapSlotCount) {
            violations.push(
              `${runId(pid, page.virtualPage)} points at invalid slot ${page.swapSlot}.`,
            );
            continue;
          }

          const owner = swapSlots[page.swapSlot];

          if (
            owner === undefined ||
            owner === null ||
            owner.pid !== pid ||
            owner.virtualPage !== page.virtualPage
          ) {
            violations.push(
              `${runId(pid, page.virtualPage)} does not match slot ${page.swapSlot}.`,
            );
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

    if (swapSlots.length !== swapSlotCount) {
      violations.push(`swapSlots.length is ${swapSlots.length}, expected ${swapSlotCount}.`);
    }

    for (const [slot, owner] of swapSlots.entries()) {
      if (owner === null) {
        continue;
      }

      const page = tables.get(owner.pid)?.pages[owner.virtualPage];

      if (page === undefined) {
        violations.push(`swap slot ${slot} points at a missing page.`);
      } else if (page.state !== "SWAPPED" || page.swapSlot !== slot) {
        violations.push(`swap slot ${slot} does not point back to its page-table entry.`);
      }
    }

    if (internalFragmentationMB() < 0) {
      violations.push("internal fragmentation is negative.");
    }

    return violations;
  }

  function reset(): void {
    tables.clear();
    frames = createFrames();
    swapSlots = createSwapSlots();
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
    grow,
    shrink,
    pageStats,
    freeCounts,
    snapshot,
    invariants,
    reset,
  };
}
