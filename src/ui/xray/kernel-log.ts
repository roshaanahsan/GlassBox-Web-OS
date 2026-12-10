import type { KernelEvent, Tick } from "../../shared/contracts";

/** The X-Ray log never renders more than this many rows. */
export const KERNEL_LOG_LIMIT = 200;

/** Distance from the bottom that still counts as "following the newest". */
export const LOG_BOTTOM_THRESHOLD_PX = 8;

export interface ScrollMetrics {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}

/** True when the viewport is close enough to the bottom to keep following. */
export function isNearBottom({
  scrollHeight,
  scrollTop,
  clientHeight,
}: ScrollMetrics): boolean {
  return scrollHeight - scrollTop - clientHeight <= LOG_BOTTOM_THRESHOLD_PX;
}

export type LogLevel = "info" | "warn" | "error";
export type LogCategory =
  | "process"
  | "scheduler"
  | "paging"
  | "resources"
  | "syscalls"
  | "system";
export type LevelFilter = "all" | LogLevel;
export type CategoryFilter = "all" | LogCategory;

export interface LogEntry {
  seq: number;
  tick: Tick;
  level: LogLevel;
  category: LogCategory;
  source: string;
  message: string;
}

export function categoryForSource(source: string): LogCategory {
  const value = source.toLowerCase();

  if (value.includes("sched")) {
    return "scheduler";
  }

  if (
    value.includes("page") ||
    value.includes("mem") ||
    value.includes("swap") ||
    value.includes("oom") ||
    value.includes("frame")
  ) {
    return "paging";
  }

  if (value.includes("deadlock") || value.includes("resource")) {
    return "resources";
  }

  if (
    value.includes("syscall") ||
    value.includes("file") ||
    value.includes("fs")
  ) {
    return "syscalls";
  }

  if (
    value.includes("system") ||
    value.includes("kernel") ||
    value.includes("boot")
  ) {
    return "system";
  }

  return "process";
}

function entry(
  event: KernelEvent,
  level: LogLevel,
  category: LogCategory,
  source: string,
  message: string,
): LogEntry {
  return {
    seq: event.seq,
    tick: event.tick,
    level,
    category,
    source,
    message,
  };
}

/**
 * Turn the event stream into log rows. Only narrative `kernel:log` entries and
 * the key decision events named in U-016 become rows; everything else stays
 * out of the bounded log. Returns `null` for events that are not loggable.
 */
export function formatEvent(event: KernelEvent): LogEntry | null {
  switch (event.type) {
    case "kernel:log": {
      return entry(
        event,
        event.payload.level,
        categoryForSource(event.payload.source),
        event.payload.source,
        event.payload.message,
      );
    }

    case "memory:page-fault": {
      const { evicted } = event.payload;
      const eviction =
        evicted === null
          ? ""
          : `; evicted PID ${evicted.pid} page ${evicted.virtualPage} from frame ${evicted.frame}`;

      return entry(
        event,
        "info",
        "paging",
        "paging",
        `PID ${event.payload.pid} faulted page ${event.payload.virtualPage} into frame ${event.payload.frame}${eviction}.`,
      );
    }

    case "memory:page-swapped-out": {
      return entry(
        event,
        "info",
        "paging",
        "paging",
        `PID ${event.payload.pid} page ${event.payload.virtualPage} swapped out from frame ${event.payload.frame} to slot ${event.payload.swapSlot} (${event.payload.policy}).`,
      );
    }

    case "memory:page-swapped-in": {
      return entry(
        event,
        "info",
        "paging",
        "paging",
        `PID ${event.payload.pid} page ${event.payload.virtualPage} swapped in from slot ${event.payload.swapSlot} to frame ${event.payload.frame}.`,
      );
    }

    case "memory:oom": {
      const victim =
        event.payload.victimPid === null
          ? "no victim available"
          : `killed PID ${event.payload.victimPid}`;

      return entry(
        event,
        "error",
        "paging",
        "oom",
        `OOM: PID ${event.payload.requesterPid} needed ${event.payload.neededMB} MB with ${event.payload.freeMB} MB free and ${event.payload.swapFreeMB} MB swap free; ${victim}.`,
      );
    }

    case "deadlock:detected": {
      const cycle = event.payload.cycle
        .map((pid) => `PID ${pid}`)
        .join(" → ");

      return entry(
        event,
        "error",
        "resources",
        "deadlock",
        `Deadlock detected: cycle ${cycle}; resources ${event.payload.resources.join(
          ", ",
        )}; frozen until t=${event.payload.freezeUntilTick}.`,
      );
    }

    case "deadlock:recovered": {
      const cycle = event.payload.cycle
        .map((pid) => `PID ${pid}`)
        .join(" → ");
      const released =
        event.payload.releasedResources.length === 0
          ? "no resources"
          : event.payload.releasedResources.join(", ");

      return entry(
        event,
        "warn",
        "resources",
        "deadlock",
        `Deadlock recovered: killed PID ${event.payload.victimPid}; released ${released}; cycle ${cycle}.`,
      );
    }

    case "syscall:exited": {
      if (event.payload.result === "ok") {
        return null;
      }

      const level = event.payload.result === "error" ? "error" : "warn";
      const outcome =
        event.payload.result === "error"
          ? `failed with ${event.payload.errorCode ?? "an unknown error"}`
          : "blocked";

      return entry(
        event,
        level,
        "syscalls",
        "syscall",
        `PID ${event.payload.pid} ${event.payload.name} ${outcome}.`,
      );
    }

    default:
      return null;
  }
}

/** Remove repeated sequence numbers while preserving the original order. */
export function dedupeEvents(
  events: readonly KernelEvent[],
): KernelEvent[] {
  const seen = new Set<number>();

  return events.filter((event) => {
    if (seen.has(event.seq)) {
      return false;
    }

    seen.add(event.seq);
    return true;
  });
}

export function buildLogEntries(
  events: readonly KernelEvent[],
): LogEntry[] {
  const entries: LogEntry[] = [];

  for (const event of dedupeEvents(events)) {
    const item = formatEvent(event);

    if (item !== null) {
      entries.push(item);
    }
  }

  return entries;
}

export function filterLogEntries(
  entries: readonly LogEntry[],
  level: LevelFilter,
  category: CategoryFilter,
): LogEntry[] {
  return entries.filter(
    (item) =>
      (level === "all" || item.level === level) &&
      (category === "all" || item.category === category),
  );
}
