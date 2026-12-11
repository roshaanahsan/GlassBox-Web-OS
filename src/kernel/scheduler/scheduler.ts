/**
 * Scheduler contract and PCB projection — INTERFACES.md §6, ARCHITECTURE.md §6.4.
 *
 * The public `Scheduler` interface already lives in the shared contract so the
 * mock kernel can implement the same shape. This module re-exports it for
 * kernel-internal imports and adds the one kernel-only piece: projecting a PCB
 * into the narrow `SchedulableProcess` view a strategy is allowed to read.
 *
 * The kernel owns the ready queue and the quantum counter (ARCHITECTURE §6.4);
 * a strategy only answers "who runs next?" and "should the current one stop?".
 */

import type {
  SchedulableProcess,
  Scheduler,
  SchedulerAlgorithm,
  SchedulerContext,
} from "../../shared/contracts";
import type { Pcb } from "../process/pcb";

export type {
  SchedulableProcess,
  Scheduler,
  SchedulerAlgorithm,
  SchedulerContext,
};

/** Copy only the fields a scheduler may inspect; mutable PCB state stays private. */
export function toSchedulable(pcb: Pcb): SchedulableProcess {
  return {
    pid: pcb.pid,
    state: pcb.state,
    priority: pcb.priority,
    remainingTicks: pcb.remainingTicks,
    arrivalTick: pcb.arrivalTick,
  };
}
