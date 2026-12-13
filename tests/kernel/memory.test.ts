import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createKernel, type KernelFacade } from "../../src/kernel/kernel";
import { createMemoryManager } from "../../src/kernel/memory/memory-manager";
import type {
  AppKind,
  KernelEventOf,
  KernelEventType,
  Pid,
  SpawnOptions,
} from "../../src/shared/contracts";

const FRAME_MB = 64;

function createManager() {
  const bus = createEventBus(200);
  let tick = 0;
  const memory = createMemoryManager({
    config: {
      memoryTotalMB: 1024,
      frameSizeMB: FRAME_MB,
      swapTotalMB: 2048,
      defaultPageReplacement: "FIFO",
    },
    bus,
    now: () => tick,
  });

  return {
    bus,
    memory,
    advance: () => {
      tick += 1;
    },
  };
}

function eventsOf<T extends KernelEventType>(kernel: KernelFacade, type: T): KernelEventOf<T>[] {
  return kernel.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

function okPid(kernel: KernelFacade, kind: AppKind, options: SpawnOptions = {}): Pid {
  const result = kernel.spawnApp(kind, options);

  if (!result.ok) {
    throw new Error(`spawn failed: ${result.error.message}`);
  }

  return result.pid;
}

describe("frame allocator", () => {
  it("starts with every frame free and the contract totals", () => {
    const { memory } = createManager();
    const snapshot = memory.snapshot();

    expect(snapshot.frames).toHaveLength(16);
    expect(snapshot.freeFrames).toBe(16);
    expect(snapshot.usedFrames).toBe(0);
    expect(snapshot.totalMB).toBe(1024);
    expect(snapshot.frameSizeMB).toBe(FRAME_MB);
    expect(snapshot.swapFreeSlots).toBe(32);
    expect(snapshot.internalFragmentationMB).toBe(0);
    expect(snapshot.externalFragmentationMB).toBe(0);
    expect(memory.invariants()).toEqual([]);
  });

  it("rounds a request up to whole frames and reports internal fragmentation", () => {
    const { bus, memory } = createManager();
    const result = memory.allocate(1, 100);

    expect(result).toMatchObject({
      ok: true,
      allocatedMB: 128,
      frames: [0, 1],
      internalFragmentationMB: 28,
    });
    expect(memory.snapshot()).toMatchObject({
      usedFrames: 2,
      freeFrames: 14,
      internalFragmentationMB: 28,
    });

    const allocated = bus.getEvents().filter((event) => event.type === "memory:allocated");

    expect(allocated).toHaveLength(1);
    expect(allocated[0]?.payload).toMatchObject({
      pid: 1,
      requestedMB: 100,
      allocatedMB: 128,
      frames: [0, 1],
    });
    expect(memory.invariants()).toEqual([]);
  });

  it("gives each page its own frame and updates the process page counts", () => {
    const { memory } = createManager();
    memory.allocate(1, 64);
    memory.allocate(2, 128);

    expect(memory.pageStats(1)).toEqual({ residentPages: 1, swappedPages: 0 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 2, swappedPages: 0 });

    const used = memory.snapshot().frames.filter((frame) => frame.ownerPid !== null);

    expect(used.map((frame) => frame.index)).toEqual([0, 1, 2]);
    expect(memory.invariants()).toEqual([]);
  });

  it("releases every frame of a process and emits the freed indices", () => {
    const { bus, memory } = createManager();
    memory.allocate(1, 128);
    memory.allocate(2, 64);

    const freed = memory.free(1);

    expect(freed).toEqual({ freedMB: 128, frames: [0, 1] });
    expect(memory.snapshot()).toMatchObject({ usedFrames: 1, freeFrames: 15 });
    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 0 });

    const event = bus.getEvents().find((candidate) => candidate.type === "memory:freed");

    expect(event?.payload).toMatchObject({ pid: 1, freedMB: 128, frames: [0, 1] });
    expect(memory.invariants()).toEqual([]);
  });

  it("returns OUT_OF_MEMORY when a request exceeds physical memory", () => {
    const { bus, memory } = createManager();

    const failed = memory.allocate(1, 1024 + FRAME_MB); // 17 frames, only 16 exist

    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error.code).toBe("OUT_OF_MEMORY");
    }
    expect(memory.snapshot().usedFrames).toBe(0);
    expect(memory.snapshot().freeFrames).toBe(16);
    expect(bus.getEvents().filter((event) => event.type === "memory:allocated")).toHaveLength(0);
    expect(memory.invariants()).toEqual([]);
  });

  it("evicts pages from other processes to satisfy an allocation", () => {
    const { memory } = createManager();
    memory.allocate(1, 512);
    memory.allocate(2, 512);
    expect(memory.snapshot().freeFrames).toBe(0);

    const result = memory.allocate(3, FRAME_MB);

    expect(result.ok).toBe(true);
    expect(memory.snapshot().usedFrames).toBe(16);
    expect(memory.pageStats(1)).toEqual({ residentPages: 7, swappedPages: 1 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 8, swappedPages: 0 });
    expect(memory.invariants()).toEqual([]);
  });

  it("never leaves a partial allocation when the request does not fit", () => {
    const { memory } = createManager();
    memory.allocate(1, 960); // 15 frames

    const failed = memory.allocate(2, 1024 + FRAME_MB); // 17 frames, impossible

    expect(failed.ok).toBe(false);
    expect(memory.snapshot().usedFrames).toBe(15);
    expect(memory.pageStats(2)).toEqual({ residentPages: 0, swappedPages: 0 });
    expect(memory.snapshot().frames.filter((frame) => frame.ownerPid === 2)).toHaveLength(0);
    expect(memory.invariants()).toEqual([]);
  });

  it("rejects invalid and duplicate allocations", () => {
    const { memory } = createManager();

    expect(memory.allocate(1, -1)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(memory.allocate(1, Number.NaN)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });

    expect(memory.allocate(1, 64).ok).toBe(true);
    expect(memory.allocate(1, 64)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(memory.snapshot().usedFrames).toBe(1);
  });

  it("sums internal fragmentation across processes", () => {
    const { memory } = createManager();
    memory.allocate(1, 100); // 2 frames, 28 MB slack
    memory.allocate(2, 70); // 2 frames, 58 MB slack

    expect(memory.snapshot().internalFragmentationMB).toBe(86);
    expect(memory.invariants()).toEqual([]);
  });

  it("treats a zero-megabyte request as an empty page table", () => {
    const { bus, memory } = createManager();
    const result = memory.allocate(1, 0);

    expect(result).toMatchObject({
      ok: true,
      allocatedMB: 0,
      frames: [],
      internalFragmentationMB: 0,
    });
    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 0 });

    memory.free(1);

    expect(bus.getEvents().filter((event) => event.type === "memory:freed")).toHaveLength(0);
    expect(memory.invariants()).toEqual([]);
  });

  it("resets frames, tables, and counters", () => {
    const { memory } = createManager();
    memory.allocate(1, 256);

    memory.reset();

    expect(memory.snapshot()).toMatchObject({
      usedFrames: 0,
      freeFrames: 16,
      internalFragmentationMB: 0,
      pageFaults: 0,
    });
    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 0 });
    expect(memory.invariants()).toEqual([]);
  });
});

describe("kernel memory wiring", () => {
  it("allocates frames when an app spawns and projects resident pages", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "terminal"); // 96 MB -> 2 frames

    const snapshot = kernel.getSnapshot().kernel;
    const process = snapshot.processes.find((candidate) => candidate.pid === pid);

    expect(snapshot.memory.usedFrames).toBe(2);
    expect(snapshot.memory.freeFrames).toBe(14);
    expect(snapshot.memory.internalFragmentationMB).toBe(32);
    expect(process?.residentPages).toBe(2);
    expect(eventsOf(kernel, "memory:allocated")[0]?.payload).toMatchObject({
      pid,
      requestedMB: 96,
      allocatedMB: 128,
      frames: [0, 1],
    });
  });

  it("frees a process's frames when it is closed", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "notepad", { memoryMB: 130 }); // 3 frames, 62 MB slack
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(3);

    kernel.closeApp(pid);

    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(0);
    expect(kernel.getSnapshot().kernel.memory.internalFragmentationMB).toBe(0);
    expect(eventsOf(kernel, "memory:freed")[0]?.payload).toMatchObject({
      pid,
      freedMB: 192,
      frames: [0, 1, 2],
    });
  });

  it("evicts another process's oldest page when frames run out", () => {
    const kernel = createKernel();
    kernel.boot();

    for (let index = 0; index < 8; index += 1) {
      okPid(kernel, "task-manager"); // 96 MB -> 2 frames each = 16
    }

    const ninth = kernel.spawnApp("task-manager");

    expect(ninth.ok).toBe(true);
    expect(kernel.getSnapshot().kernel.processes).toHaveLength(9);
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(16);
    // The oldest-loaded pages (PID 1, lowest frames) are the FIFO victims.
    expect(kernel.getSnapshot().kernel.processes[0]?.swappedPages).toBe(2);
    expect(kernel.getSnapshot().kernel.processes[0]?.residentPages).toBe(0);
  });

  it("rejects a spawn that can never fit in physical memory", () => {
    const kernel = createKernel();
    kernel.boot();

    const rejected = kernel.spawnApp("task-manager", { memoryMB: 1024 + FRAME_MB });

    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.error.code).toBe("OUT_OF_MEMORY");
    }
    expect(kernel.getSnapshot().kernel.processes).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(0);
    expect(eventsOf(kernel, "process:created")).toHaveLength(0);
  });

  it("frees all memory on kernel reset", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal");
    okPid(kernel, "notepad");
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(4);

    kernel.reset();

    const memory = kernel.getSnapshot().kernel.memory;

    expect(memory.usedFrames).toBe(0);
    expect(memory.freeFrames).toBe(16);
    expect(memory.internalFragmentationMB).toBe(0);
    expect(memory.frames.every((frame) => frame.ownerPid === null)).toBe(true);
  });

  it("keeps the memory snapshot internally consistent", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal");
    okPid(kernel, "files");
    okPid(kernel, "calculator");

    const memory = kernel.getSnapshot().kernel.memory;

    expect(memory.freeFrames + memory.usedFrames).toBe(memory.frames.length);
    expect(memory.frames.filter((frame) => frame.ownerPid !== null)).toHaveLength(
      memory.usedFrames,
    );
    expect(memory.internalFragmentationMB).toBeGreaterThanOrEqual(0);
    expect(memory.externalFragmentationMB).toBe(0);
    expect(memory.swapUsedMB / FRAME_MB).toBe(32 - memory.swapFreeSlots);
  });
});
