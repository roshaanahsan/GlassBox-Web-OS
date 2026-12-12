/**
 * Scheduler factory — INTERFACES.md §6.
 *
 * K-006 ships Round Robin, K-007 adds Priority, and K-008 completes the set
 * with SJF. `setScheduler` still guards the construction call, so if a future
 * algorithm string ever reaches this factory before its strategy exists the
 * kernel logs a warning instead of throwing into the UI; see `kernel.ts`.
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
