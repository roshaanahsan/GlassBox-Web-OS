/**
 * Kernel statistics and CPU timeline — FEATURES.md F-037/F-071/F-081,
 * INTERFACES.md §10–§11.
 *
 * Counters that can be derived from events subscribe to the bus, so future
 * subsystems (memory, deadlock, OOM) increase them just by emitting the contract
 * event — this module never reaches into their state. CPU busy/idle ticks and
 * completion averages need data the events do not carry, so the facade calls
 * `recordCpuSlice` and `recordCompletion` at the exact tick they happen.
 *
 * The recorder is pure bookkeeping: it never reads the clock, never emits, and
 * owns no process state. `reset()` is the only way back to zero, matching the
 * kernel reset contract.
 */

import type { CpuSlice, KernelEvent, KernelStatsSnapshot, Pid, Tick } from "../../shared/contracts";
import type { EventBus } from "../events/event-bus";

const ZERO_STATS: KernelStatsSnapshot = {
  processesCreated: 0,
  processesCompleted: 0,
  contextSwitches: 0,
  cpuBusyTicks: 0,
  cpuIdleTicks: 0,
  pageFaults: 0,
  swapsOut: 0,
  swapsIn: 0,
  oomKills: 0,
  deadlocksDetected: 0,
  deadlocksRecovered: 0,
  averageWaitTicks: 0,
  averageTurnaroundTicks: 0,
};

export interface StatsDeps {
  bus: EventBus;
  cpuTimelineLimit: number;
}

export interface StatsRecorder {
  /** Immutable copy for the runtime snapshot. */
  snapshot(): KernelStatsSnapshot;
  /** Immutable copy of the capped CPU timeline. */
  timeline(): CpuSlice[];
  /** One slice per simulated tick; also feeds the busy/idle counters. */
  recordCpuSlice(tick: Tick, pid: Pid | null): void;
  /** Called once per terminated process (normal exit, kill, OOM, deadlock). */
  recordCompletion(waitTicks: number, turnaroundTicks: number): void;
  reset(): void;
}

export function createStats(deps: StatsDeps): StatsRecorder {
  const { bus, cpuTimelineLimit } = deps;

  let stats: KernelStatsSnapshot = { ...ZERO_STATS };
  let timeline: CpuSlice[] = [];
  let waitTotalTicks = 0;
  let turnaroundTotalTicks = 0;

  /** Event-derived counters. Anything not listed here is recorded explicitly. */
  function countEvent(event: KernelEvent): void {
    switch (event.type) {
      case "process:created":
        stats.processesCreated += 1;
        break;
      case "process:dispatched":
        stats.contextSwitches += 1;
        break;
      case "process:killed":
        if (event.payload.killedBy === "oom") {
          stats.oomKills += 1;
        }
        break;
      case "memory:page-fault":
        stats.pageFaults += 1;
        break;
      case "memory:page-swapped-out":
        stats.swapsOut += 1;
        break;
      case "memory:page-swapped-in":
        stats.swapsIn += 1;
        break;
      case "deadlock:detected":
        stats.deadlocksDetected += 1;
        break;
      case "deadlock:recovered":
        stats.deadlocksRecovered += 1;
        break;
      default:
        break;
    }
  }

  bus.subscribe(countEvent);

  function snapshot(): KernelStatsSnapshot {
    return { ...stats };
  }

  function timelineCopy(): CpuSlice[] {
    return [...timeline];
  }

  function recordCpuSlice(tick: Tick, pid: Pid | null): void {
    timeline.push({ tick, pid });

    const overflow = timeline.length - cpuTimelineLimit;

    if (overflow > 0) {
      timeline = timeline.slice(overflow);
    }

    if (pid === null) {
      stats.cpuIdleTicks += 1;
    } else {
      stats.cpuBusyTicks += 1;
    }
  }

  function recordCompletion(waitTicks: number, turnaroundTicks: number): void {
    stats.processesCompleted += 1;
    waitTotalTicks += waitTicks;
    turnaroundTotalTicks += turnaroundTicks;

    // Division by a positive count: never NaN, and 0 until the first completion.
    stats.averageWaitTicks = waitTotalTicks / stats.processesCompleted;
    stats.averageTurnaroundTicks = turnaroundTotalTicks / stats.processesCompleted;
  }

  function reset(): void {
    stats = { ...ZERO_STATS };
    timeline = [];
    waitTotalTicks = 0;
    turnaroundTotalTicks = 0;
  }

  return {
    snapshot,
    timeline: timelineCopy,
    recordCpuSlice,
    recordCompletion,
    reset,
  };
}
