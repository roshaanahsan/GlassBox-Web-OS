/**
 * Task Manager model — F-024.
 *
 * Pure sorting, filtering, wait-reason formatting, and kill-guard helpers over
 * `ProcessSnapshot`. Never imports kernel internals or mutates snapshots.
 */

import type {
  Pid,
  ProcessSnapshot,
  ProcessState,
  SyscallArgs,
  SyscallName,
  SyscallResult,
  WaitReason,
} from "../../shared/contracts";

export type TaskManagerSyscall = <K extends SyscallName>(
  pid: Pid,
  name: K,
  args: SyscallArgs<K>,
) => SyscallResult<K>;

export type SortKey =
  | "pid"
  | "name"
  | "state"
  | "priority"
  | "memory"
  | "cpuTicks"
  | "resources";

export type SortDirection = "asc" | "desc";

export interface SortState {
  key: SortKey;
  direction: SortDirection;
}

export type ProcessFilter = "active" | "all";

export const DEFAULT_SORT_STATE: SortState = {
  key: "pid",
  direction: "asc",
};

const STATE_ORDER: Readonly<Record<ProcessState, number>> = {
  RUNNING: 0,
  READY: 1,
  WAITING: 2,
  NEW: 3,
  DONE: 4,
};

/** PID 1 is the system process; UI kill controls never target it. */
export const SYSTEM_PID: Pid = 1;

export function nextSortState(
  current: SortState,
  clickedKey: SortKey,
): SortState {
  if (current.key === clickedKey) {
    return {
      key: clickedKey,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }

  return {
    key: clickedKey,
    direction: "asc",
  };
}

function compareValues(
  left: ProcessSnapshot,
  right: ProcessSnapshot,
  key: SortKey,
): number {
  switch (key) {
    case "pid":
      return left.pid - right.pid;
    case "name":
      return left.name.localeCompare(right.name);
    case "state":
      return STATE_ORDER[left.state] - STATE_ORDER[right.state];
    case "priority":
      return left.priority - right.priority;
    case "memory":
      return left.memoryRequestedMB - right.memoryRequestedMB;
    case "cpuTicks":
      return left.cpuTicks - right.cpuTicks;
    case "resources":
      return (
        left.heldResources.length - right.heldResources.length ||
        left.heldResources.join(",").localeCompare(right.heldResources.join(","))
      );
  }
}

/** Sort processes deterministically with PID ascending as the stable tie-breaker. */
export function sortProcesses(
  processes: readonly ProcessSnapshot[],
  sort: SortState,
): ProcessSnapshot[] {
  const factor = sort.direction === "asc" ? 1 : -1;

  return [...processes].sort((left, right) => {
    const primary = compareValues(left, right, sort.key);

    if (primary !== 0) {
      return primary * factor;
    }

    return left.pid - right.pid;
  });
}

export function filterProcesses(
  processes: readonly ProcessSnapshot[],
  filter: ProcessFilter,
): ProcessSnapshot[] {
  if (filter === "all") {
    return [...processes];
  }

  return processes.filter((process) => process.state !== "DONE");
}

export function formatWaitReason(reason: WaitReason | null): string {
  if (reason === null) {
    return "";
  }

  switch (reason.kind) {
    case "io":
      return `I/O ${reason.operation}${reason.path ? ` (${reason.path})` : ""} until t=${reason.wakeAtTick}`;
    case "resource":
      return `Waiting for ${reason.resourceId}${reason.holderPid !== null ? ` (held by PID ${reason.holderPid})` : ""}`;
    case "child":
      return `Waiting for child PID ${reason.childPid}`;
    case "deadlock":
      return `Deadlock cycle: ${reason.cycle.join(" -> ")}`;
  }
}

export function canKillProcess(
  process: ProcessSnapshot,
  selfPid: Pid,
): { allowed: true } | { allowed: false; reason: string } {
  if (process.state === "DONE") {
    return { allowed: false, reason: "Process is already terminated." };
  }

  if (process.pid === SYSTEM_PID) {
    return {
      allowed: false,
      reason: "PID 1 is the protected system process.",
    };
  }

  if (process.pid === selfPid) {
    return {
      allowed: false,
      reason: "Close the Task Manager window to end this process.",
    };
  }

  return { allowed: true };
}

export function killTargetProcess(
  syscall: TaskManagerSyscall,
  selfPid: Pid,
  target: ProcessSnapshot,
): { ok: true } | { ok: false; error: string } {
  const guard = canKillProcess(target, selfPid);

  if (!guard.allowed) {
    return { ok: false, error: guard.reason };
  }

  const result = syscall(selfPid, "kill", { pid: target.pid });

  if (!result.ok) {
    return { ok: false, error: result.error.message };
  }

  return { ok: true };
}
