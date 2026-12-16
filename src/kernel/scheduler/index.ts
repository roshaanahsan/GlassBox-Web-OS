/**
 * Scheduler factory — INTERFACES.md §6.
 *
 * Returns a fresh Round Robin, Priority, or SJF strategy for the requested
 * algorithm. `setScheduler` guards the construction call and logs an unknown
 * policy name instead of throwing into the UI; see `kernel.ts`.
 */

import { createPriorityScheduler } from "./priority";
import { createRoundRobinScheduler } from "./round-robin";
import { createSjfScheduler } from "./sjf";
import type { Scheduler, SchedulerAlgorithm } from "./scheduler";

export type {
  SchedulableProcess,
  Scheduler,
  SchedulerAlgorithm,
  SchedulerContext,
} from "./scheduler";
export { toSchedulable } from "./scheduler";

export function createScheduler(algorithm: SchedulerAlgorithm): Scheduler {
  switch (algorithm) {
    case "ROUND_ROBIN":
      return createRoundRobinScheduler();
    case "PRIORITY":
      return createPriorityScheduler();
    case "SJF":
      return createSjfScheduler();
  }
}
