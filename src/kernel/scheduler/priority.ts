/**
 * Priority scheduler — F-034, INTERFACES.md §6, ARCHITECTURE.md §6.5.
 *
 * Lowest numeric priority wins (0 highest, 9 lowest). Ties break by arrival
 * tick, then PID, so selection is deterministic and never depends on object
 * key order or ready-queue insertion order.
 *
 * The strategy is stateless: the kernel owns the ready queue. `shouldPreempt`
 * only answers whether some *other* ready process is strictly more important;
 * the kernel decides when to apply that answer and which event reason to use.
 */

import type { SchedulableProcess, Scheduler, SchedulerContext } from "./scheduler";

function outranks(candidate: SchedulableProcess, current: SchedulableProcess): boolean {
  if (candidate.priority !== current.priority) {
    return candidate.priority < current.priority;
  }

  if (candidate.arrivalTick !== current.arrivalTick) {
    return candidate.arrivalTick < current.arrivalTick;
  }

  return candidate.pid < current.pid;
}

export function createPriorityScheduler(): Scheduler {
  return {
    algorithm: "PRIORITY",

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

        if (best === null || outranks(process, best)) {
          best = process;
        }
      }

      return best;
    },

    /**
     * True only when a ready process outranks the running one. A tie never
     * preempts: the incumbent keeps the CPU until it blocks or finishes, which
     * is what makes priority scheduling stable under equal priorities.
     */
    shouldPreempt(current, ready, context): boolean {
      void context;

      for (const process of ready) {
        if (process.pid === current.pid || process.state !== "READY") {
          continue;
        }

        if (outranks(process, current)) {
          return true;
        }
      }

      return false;
    },

    reset(): void {
      // Stateless: the ready queue lives in the process manager.
    },
  };
}
