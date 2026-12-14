import type {
  KernelEvent,
  Pid,
  ProcessSnapshot,
} from "../../shared/contracts";
import type { WindowRecord } from "./window-state";

/**
 * Pure process-to-window lifecycle mapping — F-025.
 *
 * Kernel events are the fastest signal; the snapshot is the fallback when an
 * event falls outside the UI's bounded event window. Both paths produce the
 * same overlay reason strings.
 */

export interface ProcessWindowDeath {
  pid: Pid;
  reason: string;
}

export type WindowLifecycleSignal =
  | { type: "reset" }
  | ({ type: "terminate" } & ProcessWindowDeath);

function codeSuffix(exitCode: number | null): string {
  return exitCode === null || exitCode === 0
    ? ""
    : ` (exit code ${exitCode})`;
}

/** Human-readable reason for a DONE process snapshot. */
export function processExitReason(
  process: Pick<ProcessSnapshot, "exitReason" | "exitCode">,
): string {
  switch (process.exitReason) {
    case "oom":
      return "Killed by the out-of-memory killer.";
    case "deadlock":
      return "Killed to break a deadlock.";
    case "killed":
      return `Killed by the kernel${codeSuffix(process.exitCode)}.`;
    case "normal":
      return `Exited normally${codeSuffix(process.exitCode)}.`;
    case "error":
      return `Ended after an error${codeSuffix(process.exitCode)}.`;
    default:
      return "The kernel ended this process.";
  }
}

function killedByReason(killedBy: "user" | "oom" | "deadlock" | "system"): string {
  switch (killedBy) {
    case "user":
      return "Killed by user.";
    case "oom":
      return "Killed by the out-of-memory killer.";
    case "deadlock":
      return "Killed to break a deadlock.";
    case "system":
      return "Killed by the kernel.";
  }
}

/** Map one kernel event to the window action it implies, if any. */
export function lifecycleSignal(
  event: KernelEvent,
): WindowLifecycleSignal | null {
  switch (event.type) {
    case "kernel:reset":
      return { type: "reset" };
    case "process:killed":
      return {
        type: "terminate",
        pid: event.payload.pid,
        reason: killedByReason(event.payload.killedBy),
      };
    case "process:exited":
      return {
        type: "terminate",
        pid: event.payload.pid,
        reason:
          event.payload.exitCode === 0
            ? "Exited normally."
            : `Exited with code ${event.payload.exitCode}.`,
      };
    default:
      return null;
  }
}

export interface LifecycleBatch {
  signals: readonly WindowLifecycleSignal[];
  lastSeq: number;
  /** True when the kernel reset rewound event sequence numbers. */
  rewound: boolean;
}

/**
 * Advance an event cursor without replaying history. A null cursor seeds from
 * the newest event, so mounting the desktop never replays deaths that happened
 * before it. A lower newest seq means `kernel:reset` started a new sequence;
 * the whole post-reset list is then read from the beginning.
 */
export function collectLifecycleSignals(
  lastSeq: number | null,
  events: readonly KernelEvent[],
): LifecycleBatch {
  const newest = events.length > 0 ? events[events.length - 1]!.seq : 0;

  if (lastSeq === null) {
    return { signals: [], lastSeq: newest, rewound: false };
  }

  const rewound = newest < lastSeq;
  let nextSeq = rewound ? 0 : lastSeq;
  const signals: WindowLifecycleSignal[] = [];

  for (const event of events) {
    if (event.seq <= nextSeq) {
      continue;
    }

    nextSeq = event.seq;
    const signal = lifecycleSignal(event);

    if (signal !== null) {
      signals.push(signal);
    }
  }

  return { signals, lastSeq: nextSeq, rewound };
}

/**
 * Running windows whose PID is DONE in the snapshot. A PID missing from the
 * snapshot is ignored: it may be a session-restore fixture, and a live death
 * is always observed as DONE before it is pruned or delivered as an event.
 */
export function processWindowDeaths(
  windows: readonly WindowRecord[],
  processes: readonly ProcessSnapshot[],
): readonly ProcessWindowDeath[] {
  const byPid = new Map(processes.map((process) => [process.pid, process]));
  const seen = new Set<Pid>();
  const deaths: ProcessWindowDeath[] = [];

  for (const window of windows) {
    if (window.status !== "running" || seen.has(window.pid)) {
      continue;
    }

    const process = byPid.get(window.pid);

    if (process === undefined || process.state !== "DONE") {
      continue;
    }

    seen.add(window.pid);
    deaths.push({
      pid: window.pid,
      reason: processExitReason(process),
    });
  }

  return deaths;
}
