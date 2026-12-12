/**
 * Scheduler factory — INTERFACES.md §6.
 *
 * K-006 ships Round Robin. K-007 adds Priority. SJF arrives in K-008; a
 * unimplemented algorithm still throws at construction instead of silently
 * running another policy under the wrong name, so a misconfigured kernel fails
 * loudly rather than lying in the snapshot.
 *
 * `setScheduler` catches that throw for user-driven switches so a select that
 * names a future policy cannot crash the UI; see `kernel.ts`.
 */

import { createPriorityScheduler } from "./priority";
import { createRoundRobinScheduler } from "./round-robin";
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
      throw new Error('Scheduler "SJF" is not implemented yet; it arrives in K-008.');
  }
}
