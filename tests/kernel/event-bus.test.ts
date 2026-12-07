import { describe, expect, it, vi } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createLogger } from "../../src/kernel/events/logger";
import type { KernelEvent } from "../../src/shared/contracts";

function emitLog(
  bus: ReturnType<typeof createEventBus>,
  message = "hello",
): KernelEvent {
  return bus.emit(7, "kernel:log", { level: "info", source: "test", message });
}

function sequence(events: readonly KernelEvent[]): number[] {
  return events.map((event) => event.seq);
}

describe("createEventBus", () => {
  it("assigns monotonically increasing sequence numbers starting at 1", () => {
    const bus = createEventBus(10);

    const first = emitLog(bus, "first");
    const second = emitLog(bus, "second");

    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(bus.lastSeq).toBe(2);
    expect(sequence(bus.getEvents())).toEqual([1, 2]);
  });

  it("keeps history bounded by the configured limit", () => {
    const bus = createEventBus(3);

    for (let index = 0; index < 5; index += 1) {
      emitLog(bus, `event-${index}`);
    }

    expect(bus.getEvents()).toHaveLength(3);
    expect(sequence(bus.getEvents())).toEqual([3, 4, 5]);
  });

  it("returns the newest events in chronological order when a limit is requested", () => {
    const bus = createEventBus(10);

    for (let index = 0; index < 5; index += 1) {
      emitLog(bus, `event-${index}`);
    }

    expect(sequence(bus.getEvents(2))).toEqual([4, 5]);
    expect(sequence(bus.getEvents(10))).toEqual([1, 2, 3, 4, 5]);
  });

  it("returns an empty list for a non-positive or invalid limit", () => {
    const bus = createEventBus(10);
    emitLog(bus);

    expect(bus.getEvents(0)).toEqual([]);
    expect(bus.getEvents(-1)).toEqual([]);
    expect(bus.getEvents(Number.NaN)).toEqual([]);
  });

  it("notifies subscribers synchronously in emission order", () => {
    const bus = createEventBus(10);
    const seen: string[] = [];

    bus.subscribe((event) => {
      seen.push(event.type);
    });

    emitLog(bus, "first");
    emitLog(bus, "second");

    expect(seen).toEqual(["kernel:log", "kernel:log"]);
  });

  it("unsubscribing one listener does not affect the others", () => {
    const bus = createEventBus(10);
    const first = vi.fn();
    const second = vi.fn();

    const unsubscribeFirst = bus.subscribe(first);
    bus.subscribe(second);

    unsubscribeFirst();
    emitLog(bus);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("freezes emitted events and payloads", () => {
    const bus = createEventBus(10);
    const event = emitLog(bus);

    expect(Object.isFrozen(event)).toBe(true);
    expect(Object.isFrozen(event.payload)).toBe(true);
  });

  it("clears buffered history without reusing sequence numbers", () => {
    const bus = createEventBus(10);
    emitLog(bus);
    emitLog(bus);

    bus.clear();

    expect(bus.getEvents()).toEqual([]);
    expect(bus.lastSeq).toBe(2);

    const next = emitLog(bus);

    expect(next.seq).toBe(3);
    expect(sequence(bus.getEvents())).toEqual([3]);
  });

  it("rejects an invalid history limit", () => {
    expect(() => createEventBus(0)).toThrow(/history limit/);
    expect(() => createEventBus(1.5)).toThrow(/history limit/);
  });

  it("logger emits kernel:log events stamped with the current tick", () => {
    const bus = createEventBus(10);
    const logger = createLogger(bus, () => 5);

    logger.warn("scheduler", "test message");

    expect(bus.getEvents()).toHaveLength(1);
    expect(bus.getEvents()[0]).toMatchObject({
      tick: 5,
      type: "kernel:log",
      payload: { level: "warn", source: "scheduler", message: "test message" },
    });
  });
});
