/**
 * OOM victim selection — FEATURES.md F-047, ARCHITECTURE.md §6.6.
 *
 * The memory manager never kills a process; it reports `OUT_OF_MEMORY` and the
 * kernel asks this selector for one victim. The documented order is exact:
 *
 * 1. lowest priority (0 is highest, so the largest numeric value first),
 * 2. largest resident memory (swapped-only pages do not help the requester),
 * 3. highest PID.
 *
 * Everything is read from immutable snapshots and the input is never sorted in
 * place, so the choice is deterministic and safe to call from a tick phase.
 */

import type { Pid, ProcessSnapshot } from "../../shared/contracts";

export interface OomSelectionOptions {
  /** The process asking for memory; it must never sacrifice itself. */
  requesterPid: Pid;
  /** Frame size, so resident page counts compare as megabytes. */
  frameSizeMB: number;
}

function residentMB(process: ProcessSnapshot, frameSizeMB: number): number {
  return process.residentPages * frameSizeMB;
}

/**
 * Return the process to kill for `requesterPid`, or `null` when every other
 * process is already finished. DONE and retained processes are not candidates:
 * killing them would not release any memory.
 */
export function selectOomVictim(
  processes: readonly ProcessSnapshot[],
  options: OomSelectionOptions,
): ProcessSnapshot | null {
  const candidates = processes.filter(
    (process) =>
      process.pid !== options.requesterPid &&
      process.state !== "DONE" &&
      process.finishedAtTick === null,
  );

  if (candidates.length === 0) {
    return null;
  }

  return (
    [...candidates].sort((left, right) => {
      if (left.priority !== right.priority) {
        // Lowest priority wins: a numerically larger value is less important.
        return right.priority - left.priority;
      }

      const leftMB = residentMB(left, options.frameSizeMB);
      const rightMB = residentMB(right, options.frameSizeMB);

      if (leftMB !== rightMB) {
        // Largest resident footprint frees the most frames.
        return rightMB - leftMB;
      }

      // Highest PID keeps the choice deterministic when both rows tie.
      return right.pid - left.pid;
    })[0] ?? null
  );
}
