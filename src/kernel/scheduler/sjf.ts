/**
 * Shortest Job First scheduler — F-035, INTERFACES.md §6, ARCHITECTURE.md §6.5.
 *
 * SJF, not SRTF: the kernel's dispatch phase only asks `pickNext` when the CPU
 * is free, and `shouldPreempt` is always false, so a running process keeps the
 * CPU until it blocks or finishes. Selection uses the *remaining* burst, not
 * the original profile burst, so a process that has already run part of its
 * work is preferred over a fresh one with a longer job.
 *
 * Ties break by arrival tick, then PID, which keeps the choice deterministic
 * and independent of ready-queue insertion order.
 */

import type { SchedulableProcess, Scheduler, SchedulerContext } from "./scheduler";

function precedes(candidate: SchedulableProcess, current: SchedulableProcess): boolean {
  if (candidate.remainingTicks !== current.remainingTicks) {
    return candidate.remainingTicks < current.remainingTicks;
  }

  if (candidate.arrivalTick !== current.arrivalTick) {
    return candidate.arrivalTick < current.arrivalTick;
  }

  return candidate.pid < current.pid;
}

export function createSjfScheduler(): Scheduler {
  return {
    algorithm: "SJF",

    pickNext(
      ready: readonly SchedulableProcess[],
      context: SchedulerContext,
    ): SchedulableProcess | null {
      void context;

      let best: SchedulableProcess | null = null;

      for (const process of ready) {
        if (process.state !== "READY") {
          continue;
        }

        if (best === null || precedes(process, best)) {
          best = process;
        }
      }

      return best;
    },

    /** SJF is non-preemptive; the kernel's dispatch phase does the selection. */
    shouldPreempt(): boolean {
      return false;
    },

    reset(): void {
      // Stateless: the ready queue lives in the process manager.
    },
  };
}
