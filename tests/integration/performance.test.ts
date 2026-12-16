import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { CPU_TIMELINE_LIMIT, EVENT_HISTORY_LIMIT, MAX_PROCESSES } from "../../src/shared/constants";

/**
 * Performance guardrail from K-022 / FEATURE F-094.
 *
 * Budget: one simulated tick must stay under 16 ms on CI-class hardware, which
 * matches a 60 Hz frame. The kernel is a small deterministic simulation, so the
 * measured average is normally well under 1 ms; the 16 ms assertion keeps a
 * generous CI margin while still catching accidental quadratic work.
 *
 * This benchmark measures real elapsed time with `performance.now()` only. The
 * kernel itself never reads a wall clock (verified by `tests/kernel/tick.test.ts`)
 * and no functional test depends on elapsed time.
 */
const TICK_BUDGET_MS = 16;
const BENCHMARK_TICKS = 1000;
const CHECKPOINT_INTERVAL = 100;

describe("performance guardrails", () => {
  it("stays under the 16 ms tick budget through a 1000-tick fork bomb", () => {
    // 64 frames fit 64 one-page chaos processes, so the fork-bomb scenario
    // saturates the process limit and keeps the full table busy for the run.
    const kernel = createKernel({ memoryTotalMB: 4096, swapTotalMB: 0 });
    kernel.boot();
    expect(kernel.injectChaos("fork-bomb")).toEqual({ ok: true });

    const tickDurations = new Float64Array(BENCHMARK_TICKS);

    for (let index = 0; index < BENCHMARK_TICKS; index += 1) {
      const started = performance.now();
      kernel.tick();
      tickDurations[index] = performance.now() - started;

      if ((index + 1) % CHECKPOINT_INTERVAL === 0) {
        const snapshot = kernel.getSnapshot().kernel;
        expect(snapshot.processes.length).toBeLessThanOrEqual(MAX_PROCESSES);
        expect(snapshot.cpuTimeline.length).toBeLessThanOrEqual(CPU_TIMELINE_LIMIT);
        expect(kernel.getEvents().length).toBeLessThanOrEqual(EVENT_HISTORY_LIMIT);
      }
    }

    const snapshot = kernel.getSnapshot().kernel;
    const events = kernel.getEvents();

    // Successfully completed all 1000 ticks with the scenario still active.
    expect(snapshot.tick).toBe(BENCHMARK_TICKS);
    expect(snapshot.processes).toHaveLength(MAX_PROCESSES);
    expect(snapshot.stats.processesCreated).toBe(MAX_PROCESSES);

    // Every long-session structure is capped.
    expect(events).toHaveLength(EVENT_HISTORY_LIMIT);
    expect(events[0]?.seq).toBe(snapshot.lastEventSeq - EVENT_HISTORY_LIMIT + 1);
    expect(events.at(-1)?.seq).toBe(snapshot.lastEventSeq);
    expect(snapshot.cpuTimeline).toHaveLength(CPU_TIMELINE_LIMIT);
    expect(snapshot.cpuTimeline.at(-1)?.tick).toBe(BENCHMARK_TICKS);

    const sorted = [...tickDurations].sort((left, right) => left - right);
    const totalMs = tickDurations.reduce((sum, duration) => sum + duration, 0);
    const averageMs = totalMs / BENCHMARK_TICKS;
    const p95Ms = sorted[Math.floor(BENCHMARK_TICKS * 0.95)] ?? 0;

    // Record the measurements for the PR/log; assertions are the actual gate.
    expect(totalMs).toBeLessThan(TICK_BUDGET_MS * BENCHMARK_TICKS);
    expect(averageMs).toBeLessThan(TICK_BUDGET_MS);
    expect(p95Ms).toBeLessThan(TICK_BUDGET_MS);
  });

  it("keeps process, event, and timeline structures bounded across a churn session", () => {
    const kernel = createKernel({ doneRetentionTicks: 5 });
    kernel.boot();

    // Each tick creates one short-lived process and kills it. DONE rows must
    // be reaped by the retention window instead of accumulating forever.
    for (let index = 0; index < 200; index += 1) {
      const spawned = kernel.spawnApp("terminal");

      if (!spawned.ok) {
        throw new Error("expected spawn to succeed");
      }

      expect(kernel.closeApp(spawned.pid).ok).toBe(true);
      kernel.tick();

      const snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.processes.length).toBeLessThanOrEqual(6);
      expect(snapshot.cpuTimeline.length).toBeLessThanOrEqual(CPU_TIMELINE_LIMIT);
      expect(kernel.getEvents().length).toBeLessThanOrEqual(EVENT_HISTORY_LIMIT);
      expect(snapshot.memory.usedFrames).toBe(0);
    }

    // Five quiet ticks clear the retention window left at the end of the churn.
    for (let index = 0; index < 5; index += 1) {
      kernel.tick();
    }

    const snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.tick).toBe(205);
    expect(snapshot.processes).toHaveLength(0);
    expect(snapshot.memory.freeFrames).toBe(16);
    expect(snapshot.stats.processesCreated).toBe(200);
    expect(snapshot.stats.processesCompleted).toBe(200);
    expect(kernel.getEvents()).toHaveLength(EVENT_HISTORY_LIMIT);
  });
});
