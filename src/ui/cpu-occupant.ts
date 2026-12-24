import type { KernelSnapshot, Pid } from "../shared/contracts";

/**
 * The process that used the CPU this tick, or null when the tick was idle.
 *
 * A process that finishes its burst leaves the CPU before the snapshot is
 * taken, so `currentPid` alone reads "idle" on a tick that did real work. The
 * timeline slice for the same tick records who actually ran.
 */
export function cpuOccupant(
  kernel: Pick<KernelSnapshot, "tick" | "scheduler" | "cpuTimeline">,
): Pid | null {
  if (kernel.scheduler.currentPid !== null) {
    return kernel.scheduler.currentPid;
  }

  const latest = kernel.cpuTimeline[kernel.cpuTimeline.length - 1];

  return latest !== undefined && latest.tick === kernel.tick ? latest.pid : null;
}
