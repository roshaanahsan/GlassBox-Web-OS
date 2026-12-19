import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createKernel } from "../../src/kernel/kernel";
import { createMemoryManager } from "../../src/kernel/memory/memory-manager";
import type { PageReplacementPolicy } from "../../src/shared/contracts";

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

describe("LRU page replacement", () => {
  it("evicts the least recently used page instead of the oldest loaded page", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, FRAME_MB); // frame 0, loaded at tick 0
    memory.allocate(2, FRAME_MB); // frame 1, loaded at tick 0

    advance();
    memory.access(1, 0); // PID 1 becomes the most recently used page
    memory.setPolicy("LRU");
    advance();

    memory.allocate(3, 15 * FRAME_MB); // only one frame must be evicted

    // FIFO would have evicted PID 1 (frame 0, oldest load). LRU evicts PID 2.
    expect(memory.pageStats(1)).toEqual({ residentPages: 1, swappedPages: 0 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 0, swappedPages: 1 });
    expect(memory.snapshot().frames[1]).toMatchObject({ ownerPid: 3 });
    expect(memory.invariants()).toEqual([]);
  });

  it("breaks equal access ticks by frame index", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, 1024); // every page loaded at tick 0 with the same tick
    memory.setPolicy("LRU");
    advance();

    memory.allocate(2, FRAME_MB);

    expect(memory.snapshot().frames[0]).toMatchObject({ ownerPid: 2 });
    expect(memory.pageStats(1)).toEqual({ residentPages: 15, swappedPages: 1 });
    expect(memory.invariants()).toEqual([]);
  });

  it("switches policy without evicting anything immediately", () => {
    const { bus, memory } = createManager();
    memory.allocate(1, 8 * FRAME_MB);
    memory.allocate(2, 8 * FRAME_MB);
    const eventsBefore = bus.getEvents().length;

    memory.setPolicy("LRU");

    const snapshot = memory.snapshot();

    expect(snapshot.policy).toBe("LRU");
    expect(snapshot.usedFrames).toBe(16);
    expect(snapshot.freeFrames).toBe(0);
    expect(memory.pageStats(1)).toEqual({ residentPages: 8, swappedPages: 0 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 8, swappedPages: 0 });
    expect(bus.getEvents().filter((event) => event.type === "memory:page-fault")).toHaveLength(0);

    const changed = bus
      .getEvents()
      .slice(eventsBefore)
      .filter((event) => event.type === "memory:policy-changed");

    expect(changed).toHaveLength(1);
    expect(changed[0]?.payload).toEqual({ from: "FIFO", to: "LRU" });

    const log = bus
      .getEvents()
      .filter((event) => event.type === "kernel:log")
      .find((event) => event.payload.message.includes("Page replacement"));

    expect(log?.payload.message).toContain("FIFO");
    expect(log?.payload.message).toContain("LRU");
    expect(memory.invariants()).toEqual([]);
  });

  it("switching back to FIFO uses load time again", () => {
    const { memory, advance } = createManager();
    memory.allocate(1, FRAME_MB);
    memory.allocate(2, FRAME_MB);
    advance();
    memory.access(1, 0);

    memory.setPolicy("LRU");
    memory.setPolicy("FIFO");
    advance();
    memory.allocate(3, 15 * FRAME_MB);

    // Back on FIFO: PID 1 is evicted because frame 0 has the oldest load tick.
    expect(memory.pageStats(1)).toEqual({ residentPages: 0, swappedPages: 1 });
    expect(memory.pageStats(2)).toEqual({ residentPages: 1, swappedPages: 0 });
    expect(memory.invariants()).toEqual([]);
  });

  it("rejects an unknown policy without changing state", () => {
    const { bus, memory } = createManager();

    memory.setPolicy("CLOCK" as PageReplacementPolicy);

    expect(memory.snapshot().policy).toBe("FIFO");
    expect(bus.getEvents().filter((event) => event.type === "memory:policy-changed")).toHaveLength(
      0,
    );
    const warning = bus
      .getEvents()
      .filter((event) => event.type === "kernel:log")
      .find((event) => event.payload.message.includes("Ignored page-replacement policy"));

    expect(warning?.payload.level).toBe("warn");
    expect(memory.invariants()).toEqual([]);
  });

  it("treats a switch to the current policy as a no-op", () => {
    const { bus, memory } = createManager();
    const before = bus.getEvents().length;

    memory.setPolicy("FIFO");

    expect(bus.getEvents()).toHaveLength(before);
    expect(memory.snapshot().policy).toBe("FIFO");
  });

  it("returns to the configured policy on reset", () => {
    const { memory } = createManager();
    memory.setPolicy("LRU");

    memory.reset();

    expect(memory.snapshot().policy).toBe("FIFO");
    expect(memory.snapshot().usedFrames).toBe(0);
    expect(memory.invariants()).toEqual([]);
  });
});

describe("kernel page-policy wiring", () => {
  it("persists the live policy and emits the change event", () => {
    const kernel = createKernel();
    kernel.boot();

    kernel.setPageReplacement("LRU");

    expect(kernel.getSnapshot().kernel.memory.policy).toBe("LRU");

    const changed = kernel.getEvents().filter((event) => event.type === "memory:policy-changed");

    expect(changed).toHaveLength(1);
    expect(changed[0]?.payload).toEqual({ from: "FIFO", to: "LRU" });
    const log = kernel
      .getEvents()
      .filter((event) => event.type === "kernel:log")
      .find((event) => event.payload.message.includes("Page replacement policy switched"));

    expect(log?.payload.message).toContain("FIFO");
    expect(log?.payload.message).toContain("LRU");
  });

  it("ignores an invalid policy and does not duplicate an unchanged one", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.setPageReplacement("LRU");

    kernel.setPageReplacement("CLOCK" as PageReplacementPolicy);
    kernel.setPageReplacement("LRU");

    expect(kernel.getSnapshot().kernel.memory.policy).toBe("LRU");
    expect(
      kernel.getEvents().filter((event) => event.type === "memory:policy-changed"),
    ).toHaveLength(1);
  });

  it("resets to the configured policy", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.setPageReplacement("LRU");

    kernel.reset();

    expect(kernel.getSnapshot().kernel.memory.policy).toBe("FIFO");
  });
});
