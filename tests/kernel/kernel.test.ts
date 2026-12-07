import { describe, expect, it, vi } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { CONTRACT_VERSION, KERNEL_VERSION, SPEED_DEFAULT } from "../../src/shared/constants";
import type { RuntimeSnapshot } from "../../src/shared/contracts";

function eventTypes(snapshot: { getEvents: () => readonly { type: string }[] }): string[] {
  return snapshot.getEvents().map((event) => event.type);
}

describe("createKernel", () => {
  it("starts un-booted with an empty, consistent skeleton snapshot", () => {
    const kernel = createKernel();
    const snapshot = kernel.getSnapshot();

    expect(snapshot.paused).toBe(false);
    expect(snapshot.speed).toBe(SPEED_DEFAULT);
    expect(snapshot.kernel.booted).toBe(false);
    expect(snapshot.kernel.tick).toBe(0);
    expect(snapshot.kernel.version).toBe(KERNEL_VERSION);
    expect(snapshot.kernel.contractVersion).toBe(CONTRACT_VERSION);
    expect(snapshot.kernel.processes).toEqual([]);
    expect(snapshot.kernel.lastEventSeq).toBe(0);
    expect(snapshot.kernel.memory.frames).toHaveLength(16);
    expect(snapshot.kernel.resources.map((resource) => resource.id)).toEqual([
      "R1",
      "R2",
      "R3",
    ]);
  });

  it("returns the same snapshot reference until state changes", () => {
    const kernel = createKernel();

    expect(kernel.getSnapshot()).toBe(kernel.getSnapshot());
  });

  it("boots once and emits kernel:booted", () => {
    const kernel = createKernel();
    const before = kernel.getSnapshot();

    kernel.boot();

    const after = kernel.getSnapshot();
    const events = kernel.getEvents();

    expect(after).not.toBe(before);
    expect(after.kernel.booted).toBe(true);
    expect(after.kernel.lastEventSeq).toBe(1);
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("kernel:booted");
    expect(events[0]?.payload).toEqual({
      version: KERNEL_VERSION,
      contractVersion: CONTRACT_VERSION,
    });
  });

  it("treats a second boot as a no-op", () => {
    const kernel = createKernel();

    kernel.boot();
    kernel.boot();

    expect(kernel.getEvents()).toHaveLength(1);
  });

  it("resets to the initial state and emits kernel:reset then kernel:booted", () => {
    const kernel = createKernel();
    kernel.boot();

    kernel.reset();

    const snapshot = kernel.getSnapshot();
    const events = kernel.getEvents();

    expect(snapshot.kernel.booted).toBe(true);
    expect(snapshot.kernel.tick).toBe(0);
    expect(snapshot.kernel.lastEventSeq).toBe(3);
    expect(eventTypes(kernel)).toEqual(["kernel:reset", "kernel:booted"]);
    expect(events[0]?.seq).toBe(2);
    expect(events[1]?.seq).toBe(3);
    expect(events[0]?.payload).toEqual({ reason: "user" });
  });

  it("accepts a test reset reason", () => {
    const kernel = createKernel();
    kernel.boot();

    kernel.reset("test");

    expect(kernel.getEvents()[0]?.payload).toEqual({ reason: "test" });
  });

  it("notifies snapshot subscribers only after the new snapshot is ready", () => {
    const kernel = createKernel();
    const seen: RuntimeSnapshot[] = [];
    const listener = vi.fn(() => {
      seen.push(kernel.getSnapshot());
    });

    kernel.subscribe(listener);
    kernel.boot();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(seen[0]?.kernel.booted).toBe(true);
  });

  it("stops notifying after a snapshot listener unsubscribes", () => {
    const kernel = createKernel();
    const listener = vi.fn();

    const unsubscribe = kernel.subscribe(listener);
    unsubscribe();
    kernel.boot();

    expect(listener).not.toHaveBeenCalled();
  });

  it("delivers events to event subscribers and supports unsubscribe", () => {
    const kernel = createKernel();
    const first = vi.fn();
    const second = vi.fn();

    const unsubscribeFirst = kernel.subscribeEvents(first);
    kernel.subscribeEvents(second);

    unsubscribeFirst();
    kernel.boot();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("reflects configuration overrides in the snapshot", () => {
    const kernel = createKernel({
      frameSizeMB: 64,
      memoryTotalMB: 256,
      swapTotalMB: 128,
      defaultQuantumTicks: 2,
      defaultScheduler: "PRIORITY",
    });
    const snapshot = kernel.getSnapshot();

    expect(snapshot.kernel.memory.frames).toHaveLength(4);
    expect(snapshot.kernel.memory.freeFrames).toBe(4);
    expect(snapshot.kernel.memory.swapFreeSlots).toBe(2);
    expect(snapshot.kernel.scheduler.algorithm).toBe("PRIORITY");
    expect(snapshot.kernel.scheduler.quantumTicks).toBe(2);
  });

  it("returns NOT_IMPLEMENTED from skeleton actions", () => {
    const kernel = createKernel();

    expect(kernel.spawnApp("terminal")).toMatchObject({
      ok: false,
      error: { code: "NOT_IMPLEMENTED" },
    });
    expect(kernel.closeApp(1)).toMatchObject({
      ok: false,
      error: { code: "NOT_IMPLEMENTED" },
    });
    expect(kernel.syscall(1, "getpid", {})).toMatchObject({
      ok: false,
      error: { code: "NOT_IMPLEMENTED" },
    });
    expect(kernel.injectChaos("fork-bomb")).toMatchObject({
      ok: false,
      error: { code: "NOT_IMPLEMENTED" },
    });
  });
});
