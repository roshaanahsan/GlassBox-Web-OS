import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createKernel } from "../../src/kernel/kernel";
import { createMemoryManager } from "../../src/kernel/memory/memory-manager";
import type { AppKind, Pid, SpawnOptions } from "../../src/shared/contracts";

const FRAME_MB = 64;

function createManager() {
  const bus = createEventBus(500);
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
    advance: (ticks = 1) => {
      tick += ticks;
    },
  };
}

function okPid(
  kernel: ReturnType<typeof createKernel>,
  kind: AppKind,
  options: SpawnOptions = {},
): Pid {
  const result = kernel.spawnApp(kind, options);

  if (!result.ok) {
    throw new Error(`spawn failed: ${result.error.message}`);
  }

  return result.pid;
}

describe("page access", () => {
  it("updates LRU metadata on a resident hit without emitting an event", () => {
    const { bus, memory, advance } = createManager();
    memory.allocate(1, 2 * FRAME_MB);
    const eventsBefore = bus.getEvents().length;

    advance();
    const result = memory.access(1, 0);

    expect(result).toEqual<typeof result>({ ok: true, fault: false, frame: 0, evicted: null });
    expect(bus.getEvents()).toHaveLength(eventsBefore);
    const frames = memory.snapshot().frames;

    expect(frames[0]).toMatchObject({ ownerPid: 1, virtualPage: 0, lastAccessTick: 1 });
    expect(frames[1]).toMatchObject({ ownerPid: 1, virtualPage: 1, lastAccessTick: 0 });
    expect(memory.invariants()).toEqual([]);
  });

  it("rejects unknown processes, out-of-range pages, and non-integer pages", () => {
    const { bus, memory } = createManager();

    expect(memory.access(9, 0)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });

    memory.allocate(1, 2 * FRAME_MB);

    expect(memory.access(1, 2)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(memory.access(1, -1)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(memory.access(1, 0.5)).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(bus.getEvents().filter((event) => event.type === "memory:page-fault")).toHaveLength(0);
    expect(memory.snapshot().pageFaults).toBe(0);
    expect(memory.invariants()).toEqual([]);
  });
});

describe("FIFO page replacement", () => {
  it("evicts the oldest-loaded page and breaks ties by frame index", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, 1024); // every frame loaded at tick 0
    advance();

    const result = memory.allocate(2, FRAME_MB);

    expect(result).toMatchObject({ ok: true, frames: [0] });
    expect(memory.pageStats(1)).toEqual({ residentPages: 15, swappedPages: 1 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 1, swappedPages: 0 });
    expect(memory.snapshot().frames[0]).toMatchObject({ ownerPid: 2, virtualPage: 0 });
    expect(memory.invariants()).toEqual([]);
  });

  it("uses load time, not the most recent access", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, FRAME_MB);
    memory.allocate(2, FRAME_MB);

    advance();
    memory.access(1, 0); // PID 1 is the most recently used page...
    advance();
    memory.allocate(3, 15 * FRAME_MB); // ...but FIFO still evicts it.

    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 1 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 1, swappedPages: 0 });
    expect(memory.invariants()).toEqual([]);
  });

  it("never evicts a page owned by the faulting process", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, 2 * FRAME_MB); // frames 0, 1
    memory.allocate(2, 14 * FRAME_MB); // frames 2..15
    advance();

    memory.allocate(3, FRAME_MB); // evicts PID 1 page 0 from frame 0
    expect(memory.pageStats(1)).toEqual({ residentPages: 1, swappedPages: 1 });

    const result = memory.access(1, 0);

    expect(result).toMatchObject({
      ok: true,
      fault: true,
      frame: 2,
      evicted: { pid: 2, virtualPage: 0, frame: 2 },
    });
    expect(memory.invariants()).toEqual([]);
  });
});

describe("a process that owns every frame", () => {
  it("replaces its own oldest page when it keeps growing", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, 16 * FRAME_MB);
    advance();

    expect(memory.grow(1, FRAME_MB).ok).toBe(true);
    expect(memory.pageStats(1)).toEqual({ residentPages: 16, swappedPages: 1 });
    expect(memory.invariants()).toEqual([]);

    const fault = memory.access(1, 0);

    expect(fault).toMatchObject({ ok: true, fault: true, evicted: { pid: 1, virtualPage: 1 } });
    expect(memory.invariants()).toEqual([]);
  });
});

describe("page faults", () => {
  it("loads a non-resident page into a free frame and emits one fault", () => {
    const { bus, memory, advance } = createManager();
    memory.allocate(1, FRAME_MB); // frame 0
    memory.allocate(2, 16 * FRAME_MB); // needs all 16, evicts PID 1 page 0
    memory.free(2); // frames are free again; PID 1 page 0 stays non-resident
    advance();

    const result = memory.access(1, 0);

    expect(result).toEqual<typeof result>({
      ok: true,
      fault: true,
      frame: 0,
      evicted: null,
    });
    expect(memory.snapshot().pageFaults).toBe(1);
    expect(memory.pageStats(1)).toEqual({ residentPages: 1, swappedPages: 0 });

    const faults = bus.getEvents().filter((event) => event.type === "memory:page-fault");

    expect(faults).toHaveLength(1);
    expect(faults[0]?.payload).toEqual({
      pid: 1,
      virtualPage: 0,
      frame: 0,
      evicted: null,
    });
    expect(memory.invariants()).toEqual([]);
  });

  it("evicts a victim when no frame is free and reports it in the event", () => {
    const { bus, memory, advance } = createManager();
    memory.allocate(1, FRAME_MB); // frame 0
    memory.allocate(2, FRAME_MB); // frame 1
    memory.allocate(3, 14 * FRAME_MB); // frames 2..15
    advance();

    memory.allocate(4, FRAME_MB); // evicts PID 1 page 0; frames are full again
    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 1 });

    const result = memory.access(1, 0);

    expect(result).toMatchObject({
      ok: true,
      fault: true,
      frame: 1,
      evicted: { pid: 2, virtualPage: 0, frame: 1 },
    });
    expect(memory.pageStats(1)).toEqual({ residentPages: 1, swappedPages: 0 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 0, swappedPages: 1 });
    expect(memory.snapshot().pageFaults).toBe(1);
    expect(memory.snapshot().frames[1]).toMatchObject({ ownerPid: 1, virtualPage: 0 });

    const faults = bus.getEvents().filter((event) => event.type === "memory:page-fault");

    expect(faults).toHaveLength(1);
    expect(faults[0]?.payload).toEqual({
      pid: 1,
      virtualPage: 0,
      frame: 1,
      evicted: { pid: 2, virtualPage: 0, frame: 1 },
    });
    expect(memory.invariants()).toEqual([]);
  });

  it("counts resident hits separately from faults", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, 2 * FRAME_MB);
    advance();

    memory.access(1, 0);
    memory.access(1, 1);
    expect(memory.snapshot().pageFaults).toBe(0);

    memory.allocate(2, 15 * FRAME_MB); // full: evicts one page from PID 1
    const faulted = memory.access(1, 0);

    expect(faulted).toMatchObject({ ok: true, fault: true });
    expect(memory.snapshot().pageFaults).toBe(1);
  });
});

describe("kernel memory access wiring", () => {
  it("respects each process's access interval", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = okPid(kernel, "terminal"); // 96 MB -> 2 frames, access every 2 ticks

    kernel.tick(); // accessCounter 1: no access
    expect(kernel.getSnapshot().kernel.memory.frames[0]?.lastAccessTick).toBe(0);

    kernel.tick(); // accessCounter 2: page (pid + 1) % 2 = 0
    const frames = kernel.getSnapshot().kernel.memory.frames;

    expect(pid).toBe(1);
    expect(frames[0]).toMatchObject({ ownerPid: pid, virtualPage: 0, lastAccessTick: 2 });
    expect(frames[1]).toMatchObject({ ownerPid: pid, virtualPage: 1, lastAccessTick: 0 });
  });

  it("keeps the memory snapshot coherent while processes run", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "terminal");
    okPid(kernel, "notepad");

    for (let index = 0; index < 12; index += 1) {
      kernel.tick();
    }

    const memory = kernel.getSnapshot().kernel.memory;

    expect(memory.freeFrames + memory.usedFrames).toBe(16);
    expect(memory.usedFrames).toBe(4);
    expect(memory.internalFragmentationMB).toBeGreaterThanOrEqual(0);
    expect(memory.externalFragmentationMB).toBe(0);
  });
});
