/**
 * Scheduler factory — INTERFACES.md §6.
 *
 * K-006 ships Round Robin only. Priority arrives in K-007 and SJF in K-008; a
 * unimplemented algorithm throws at construction instead of silently running
 * Round Robin under the wrong name, so a misconfigured kernel fails loudly
 * rather than lying in the snapshot.
 */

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
      throw new Error(
        'Scheduler "PRIORITY" is not implemented yet; it arrives in K-007.',
      );
    case "SJF":
      throw new Error(
        'Scheduler "SJF" is not implemented yet; it arrives in K-008.',
      );
  }
}
