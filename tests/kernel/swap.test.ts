import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createKernel } from "../../src/kernel/kernel";
import { createMemoryManager } from "../../src/kernel/memory/memory-manager";
import type {
  AppKind,
  KernelEventOf,
  KernelEventType,
  Pid,
  SpawnOptions,
} from "../../src/shared/contracts";

const FRAME_MB = 64;
const SLOT_COUNT = 32;

function createManager() {
  const bus = createEventBus(2000);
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

function eventsOfType<T extends KernelEventType>(
  bus: ReturnType<typeof createEventBus>,
  type: T,
): KernelEventOf<T>[] {
  return bus.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

describe("swap slots", () => {
  it("swaps an evicted page out to the lowest free slot and emits the event", () => {
    const { bus, memory } = createManager();
    memory.allocate(1, FRAME_MB); // frame 0
    memory.allocate(2, FRAME_MB); // frame 1

    memory.allocate(3, 15 * FRAME_MB); // full: evicts PID 1 page 0

    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 1 });
    expect(memory.snapshot()).toMatchObject({
      swapUsedMB: FRAME_MB,
      swapFreeSlots: SLOT_COUNT - 1,
      swapsOut: 1,
      swapsIn: 0,
    });
    expect(memory.snapshot().frames[0]).toMatchObject({ ownerPid: 3 });

    const swaps = eventsOfType(bus, "memory:page-swapped-out");

    expect(swaps).toHaveLength(1);
    expect(swaps[0]?.payload).toEqual({
      pid: 1,
      virtualPage: 0,
      frame: 0,
      swapSlot: 0,
      policy: "FIFO",
    });
    expect(memory.invariants()).toEqual([]);
  });

  it("round-trips a page through swap on the next fault", () => {
    const { bus, memory, advance } = createManager();
    memory.allocate(1, FRAME_MB); // frame 0
    memory.allocate(2, 16 * FRAME_MB); // needs all 16, evicts PID 1 page 0 to slot 0

    advance();
    const result = memory.access(1, 0);

    expect(result).toMatchObject({
      ok: true,
      fault: true,
      frame: 0,
      evicted: { pid: 2, virtualPage: 15, frame: 0 },
    });
    expect(memory.pageStats(1)).toEqual({ residentPages: 1, swappedPages: 0 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 15, swappedPages: 1 });
    expect(memory.snapshot()).toMatchObject({
      pageFaults: 1,
      swapsOut: 2,
      swapsIn: 1,
      swapUsedMB: FRAME_MB,
      swapFreeSlots: SLOT_COUNT - 1,
    });

    const swappedOut = eventsOfType(bus, "memory:page-swapped-out");
    const faults = eventsOfType(bus, "memory:page-fault");
    const swappedIn = eventsOfType(bus, "memory:page-swapped-in");

    expect(swappedOut.map((event) => event.payload)).toEqual([
      { pid: 1, virtualPage: 0, frame: 0, swapSlot: 0, policy: "FIFO" },
      { pid: 2, virtualPage: 15, frame: 0, swapSlot: 1, policy: "FIFO" },
    ]);
    expect(faults).toHaveLength(1);
    expect(faults[0]?.payload).toEqual({
      pid: 1,
      virtualPage: 0,
      frame: 0,
      evicted: { pid: 2, virtualPage: 15, frame: 0 },
    });
    expect(swappedIn).toHaveLength(1);
    expect(swappedIn[0]?.payload).toEqual({
      pid: 1,
      virtualPage: 0,
      frame: 0,
      swapSlot: 0,
    });
    expect(memory.invariants()).toEqual([]);
  });

  it("reuses a slot after the page is swapped back in", () => {
    const { bus, memory, advance } = createManager();
    memory.allocate(1, FRAME_MB); // frame 0
    memory.allocate(2, 15 * FRAME_MB); // frames 1..15
    memory.allocate(3, FRAME_MB); // evicts PID 1 to slot 0

    advance();
    memory.access(1, 0); // evicts PID 2 page 0 to slot 1, frees slot 0
    memory.allocate(4, FRAME_MB); // evicts PID 3 to the now-free slot 0

    const slots = eventsOfType(bus, "memory:page-swapped-out").map(
      (event) => event.payload.swapSlot,
    );

    expect(slots).toEqual([0, 1, 0]);
    expect(memory.snapshot().swapFreeSlots).toBe(SLOT_COUNT - 2);
    expect(memory.invariants()).toEqual([]);
  });

  it("refuses an allocation when every slot is occupied, without partial state", () => {
    const { memory } = createManager();

    // 16 processes fill the frames; the next 32 each evict one page into a slot.
    for (let pid = 1; pid <= 16 + SLOT_COUNT; pid += 1) {
      const allocated = memory.allocate(pid, FRAME_MB);
      expect(allocated.ok).toBe(true);
    }

    expect(memory.snapshot()).toMatchObject({
      usedFrames: 16,
      freeFrames: 0,
      swapUsedMB: 2048,
      swapFreeSlots: 0,
      swapsOut: SLOT_COUNT,
    });

    const failed = memory.allocate(49, FRAME_MB);

    expect(failed).toMatchObject({ ok: false, error: { code: "OUT_OF_MEMORY" } });
    expect(memory.pageStats(49)).toEqual({ residentPages: 0, swappedPages: 0 });
    expect(memory.snapshot()).toMatchObject({
      usedFrames: 16,
      swapFreeSlots: 0,
      swapsOut: SLOT_COUNT,
    });
    expect(memory.invariants()).toEqual([]);
  });

  it("reports a fault that cannot evict because swap is full", () => {
    const { bus, memory } = createManager();

    for (let pid = 1; pid <= 16 + SLOT_COUNT; pid += 1) {
      memory.allocate(pid, FRAME_MB);
    }

    const before = bus.getEvents().length;
    const result = memory.access(1, 0); // PID 1 page 0 sits in slot 0

    expect(result).toMatchObject({ ok: false, error: { code: "OUT_OF_MEMORY" } });
    expect(memory.snapshot()).toMatchObject({
      pageFaults: 0,
      swapsOut: SLOT_COUNT,
      swapsIn: 0,
      swapFreeSlots: 0,
    });
    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 1 });
    expect(
      bus
        .getEvents()
        .slice(before)
        .filter((event) => event.type === "memory:page-fault"),
    ).toHaveLength(0);
    expect(memory.invariants()).toEqual([]);
  });

  it("releases a process's swap slots when it is freed", () => {
    const { memory } = createManager();
    memory.allocate(1, FRAME_MB); // frame 0
    memory.allocate(2, 16 * FRAME_MB); // evicts PID 1 to slot 0
    expect(memory.snapshot().swapFreeSlots).toBe(SLOT_COUNT - 1);

    const freed = memory.free(1);

    expect(freed.freedMB).toBe(FRAME_MB);
    expect(memory.snapshot()).toMatchObject({ swapUsedMB: 0, swapFreeSlots: SLOT_COUNT });
    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 0 });
    expect(memory.invariants()).toEqual([]);
  });

  it("records the live policy on the swap-out event", () => {
    const { bus, memory } = createManager();
    memory.allocate(1, FRAME_MB);
    memory.allocate(2, 15 * FRAME_MB);
    memory.setPolicy("LRU");

    memory.allocate(3, FRAME_MB);

    expect(eventsOfType(bus, "memory:page-swapped-out")[0]?.payload.policy).toBe("LRU");
    expect(memory.invariants()).toEqual([]);
  });

  it("keeps counters and snapshot totals in agreement", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, 4 * FRAME_MB);
    memory.allocate(2, 16 * FRAME_MB); // evicts four PID 1 pages: slots 0..3

    advance();
    memory.access(1, 1); // swaps one page back in (slot 1 freed)

    const snapshot = memory.snapshot();

    expect(snapshot.swapUsedMB / FRAME_MB).toBe(SLOT_COUNT - snapshot.swapFreeSlots);
    expect(snapshot.swapsOut).toBe(5);
    expect(snapshot.swapsIn).toBe(1);
    expect(snapshot.swapUsedMB / FRAME_MB).toBe(snapshot.swapsOut - snapshot.swapsIn);
    expect(memory.invariants()).toEqual([]);
  });
});

describe("kernel swap wiring", () => {
  it("swaps pages out when a spawn cannot find free frames", () => {
    const kernel = createKernel();
    kernel.boot();

    for (let index = 0; index < 8; index += 1) {
      okPid(kernel, "task-manager"); // 2 frames each = 16
    }

    okPid(kernel, "task-manager"); // ninth spawn evicts two pages

    const snapshot = kernel.getSnapshot().kernel;
    const swaps = kernel.getEvents().filter((event) => event.type === "memory:page-swapped-out");

    expect(snapshot.memory.swapUsedMB).toBe(2 * FRAME_MB);
    expect(snapshot.memory.swapFreeSlots).toBe(SLOT_COUNT - 2);
    expect(snapshot.processes[0]?.swappedPages).toBe(2);
    expect(swaps).toHaveLength(2);
    expect(swaps.map((event) => event.payload)).toEqual([
      { pid: 1, virtualPage: 0, frame: 0, swapSlot: 0, policy: "FIFO" },
      { pid: 1, virtualPage: 1, frame: 1, swapSlot: 1, policy: "FIFO" },
    ]);
  });

  it("releases swap slots when a swapped process is closed", () => {
    const kernel = createKernel();
    kernel.boot();

    for (let index = 0; index < 8; index += 1) {
      okPid(kernel, "task-manager");
    }

    okPid(kernel, "task-manager");
    expect(kernel.getSnapshot().kernel.memory.swapUsedMB).toBe(2 * FRAME_MB);

    kernel.closeApp(1);

    expect(kernel.getSnapshot().kernel.memory).toMatchObject({
      swapUsedMB: 0,
      swapFreeSlots: SLOT_COUNT,
    });
    expect(
      kernel.getSnapshot().kernel.memory.frames.filter((frame) => frame.ownerPid === 1),
    ).toHaveLength(0);
  });
});
