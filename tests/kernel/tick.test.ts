import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { createClock } from "../../src/kernel/clock";
import { createKernel, TICK_PHASES } from "../../src/kernel/kernel";
import type {
  KernelEvent,
  KernelEventOf,
  RuntimeSnapshot,
} from "../../src/shared/contracts";

function tickSummaries(
  events: readonly KernelEvent[],
): KernelEventOf<"kernel:tick">[] {
  return events.filter(
    (event): event is KernelEventOf<"kernel:tick"> => event.type === "kernel:tick",
  );
}

function listKernelSources(directory: string): string[] {
  const sources: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      sources.push(...listKernelSources(path));
    } else if (entry.name.endsWith(".ts")) {
      sources.push(path);
    }
  }

  return sources;
}

describe("createClock", () => {
  it("starts un-booted at tick 0 and refuses to advance", () => {
    const clock = createClock();

    expect(clock.booted).toBe(false);
    expect(clock.tick).toBe(0);
    expect(clock.advance()).toBe(false);
    expect(clock.tick).toBe(0);
  });

  it("boots once, advances integers, and resets to tick 0 while booted", () => {
    const clock = createClock();

    expect(clock.boot()).toBe(true);
    expect(clock.boot()).toBe(false);
    expect(clock.advance()).toBe(true);
    expect(clock.advance()).toBe(true);
    expect(clock.tick).toBe(2);

    clock.reset();

    expect(clock.booted).toBe(true);
    expect(clock.tick).toBe(0);
  });
});

describe("kernel tick lifecycle", () => {
  it("does not advance or emit before boot", () => {
    const kernel = createKernel();
    const before = kernel.getSnapshot();

    kernel.tick();

    expect(kernel.getSnapshot()).toBe(before);
    expect(before.kernel.tick).toBe(0);
    expect(kernel.getEvents()).toHaveLength(0);
  });

  it("emits one kernel:tick per tick with increasing tick numbers", () => {
    const kernel = createKernel();
    kernel.boot();

    for (let index = 0; index < 10; index += 1) {
      kernel.tick();
    }

    const summaries = tickSummaries(kernel.getEvents());

    expect(summaries).toHaveLength(10);
    expect(summaries.map((summary) => summary.payload.tick)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(summaries.map((summary) => summary.tick)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);

    const seqs = summaries.map((summary) => summary.seq);
    expect(seqs).toEqual([...seqs].sort((left, right) => left - right));
    expect(new Set(seqs).size).toBe(seqs.length);

    expect(kernel.getSnapshot().kernel.tick).toBe(10);
    expect(kernel.getEvents().at(-1)?.type).toBe("kernel:tick");
  });

  it("emits kernel:tick last and reports the events emitted during the tick", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.tick();

    const events = kernel.getEvents();
    const summary = tickSummaries(events).at(-1);

    if (summary === undefined) {
      throw new Error("expected a kernel:tick summary");
    }

    expect(events.at(-1)).toBe(summary);
    expect(summary.payload).toEqual({
      tick: 1,
      runningPid: null,
      eventCount: 0,
    });
    expect(kernel.getSnapshot().kernel.lastEventSeq).toBe(summary.seq);
  });

  it("keeps the documented tick phase order", () => {
    expect(TICK_PHASES).toEqual([
      "resolve-completions",
      "freeze-check",
      "scheduler",
      "execute",
      "post-tick",
      "deadlock-check",
      "stats-timeline",
      "publish",
    ]);
  });

  it("records one idle CPU slice per tick and caps the timeline", () => {
    const kernel = createKernel({ cpuTimelineLimit: 2 });
    kernel.boot();

    kernel.tick();
    kernel.tick();
    kernel.tick();

    const snapshot = kernel.getSnapshot().kernel;

    expect(snapshot.cpuTimeline).toEqual([
      { tick: 2, pid: null },
      { tick: 3, pid: null },
    ]);
    expect(snapshot.stats.cpuIdleTicks).toBe(3);
    expect(snapshot.stats.cpuBusyTicks).toBe(0);
  });

  it("notifies subscribers once per tick after the snapshot is ready", () => {
    const kernel = createKernel();
    const seen: RuntimeSnapshot[] = [];
    const listener = vi.fn(() => {
      seen.push(kernel.getSnapshot());
    });

    kernel.subscribe(listener);
    kernel.boot();
    listener.mockClear();
    seen.length = 0;

    kernel.tick();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(seen[0]?.kernel.tick).toBe(1);
    expect(seen[0]?.kernel.cpuTimeline).toHaveLength(1);
  });

  it("resets to a snapshot identical to a fresh boot except seq", () => {
    const fresh = createKernel();
    fresh.boot();
    const freshSnapshot = fresh.getSnapshot().kernel;

    const kernel = createKernel();
    kernel.boot();
    kernel.tick();
    kernel.tick();
    kernel.tick();
    kernel.reset("user");

    const resetSnapshot = kernel.getSnapshot().kernel;

    const { lastEventSeq: freshSeq, ...freshRest } = freshSnapshot;
    const { lastEventSeq: resetSeq, ...resetRest } = resetSnapshot;

    expect(freshSeq).not.toBe(resetSeq);
    expect(resetRest).toEqual(freshRest);
    expect(resetSnapshot.booted).toBe(true);
    expect(resetSnapshot.tick).toBe(0);
    expect(kernel.getEvents().map((event) => event.type)).toEqual([
      "kernel:reset",
      "kernel:booted",
    ]);
  });

  it("keeps seq monotonic across reset", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.tick();

    const lastBeforeReset = kernel.getEvents().at(-1)?.seq ?? 0;
    kernel.reset();

    const events = kernel.getEvents();

    expect(events.map((event) => event.type)).toEqual([
      "kernel:reset",
      "kernel:booted",
    ]);
    expect(events[0]?.seq).toBeGreaterThan(lastBeforeReset);
  });

  it("uses no wall clock, timers, or randomness", () => {
    const kernelDir = fileURLToPath(new URL("../../src/kernel", import.meta.url));
    const forbidden =
      /\b(Date\.now|performance\.now|Math\.random|setTimeout|setInterval|requestAnimationFrame)\s*\(/;

    for (const file of listKernelSources(kernelDir)) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(forbidden);
    }
  });
});
