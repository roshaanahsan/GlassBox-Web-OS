/**
 * Round Robin scheduler — F-033, INTERFACES.md §6.
 *
 * Pure FIFO selection over the kernel's ready queue. The strategy has no
 * preemption opinion: the kernel expires the quantum and re-queues the process
 * at the tail, so the next `pickNext` naturally returns the next arrival.
 *
 * `ready` is passed in queue order. This file must not sort or filter beyond
 * the state guard, because reordering would silently change the rotation.
 */

import type { SchedulableProcess, Scheduler } from "./scheduler";

export function createRoundRobinScheduler(): Scheduler {
  return {
    algorithm: "ROUND_ROBIN",

    pickNext(ready: readonly SchedulableProcess[]): SchedulableProcess | null {
      for (const process of ready) {
        if (process.state === "READY") {
          return process;
        }
      }

      return null;
    },

    /** The quantum is the kernel's rule, not a strategy opinion. */
    shouldPreempt(): boolean {
      return false;
    },

    reset(): void {
      // Stateless: the ready queue lives in the process manager.
    },
  };
}
