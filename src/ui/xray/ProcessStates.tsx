import { memo, useMemo, useState } from "react";

import type {
  Pid,
  ProcessSnapshot,
  ProcessState,
  ResourceId,
  WaitReason,
} from "../../shared/contracts";
import styles from "./ProcessStates.module.css";

export interface ProcessStatesProps {
  processes: readonly ProcessSnapshot[];
  /** Optional window hook: focus the window owned by this process. */
  onSelectProcess?: (pid: Pid) => void;
}

interface StateColumn {
  state: ProcessState;
  label: string;
  empty: string;
}

const COLUMNS: readonly StateColumn[] = [
  { state: "NEW", label: "New", empty: "No new processes" },
  { state: "READY", label: "Ready", empty: "Ready queue empty" },
  { state: "RUNNING", label: "Running", empty: "CPU idle" },
  { state: "WAITING", label: "Waiting", empty: "Nothing blocked" },
  { state: "DONE", label: "Done", empty: "Nothing finished" },
];

/** R1–R3 names come from INTERFACES.md §8. */
const RESOURCE_NAMES: Readonly<Record<ResourceId, string>> = {
  R1: "Printer",
  R2: "Scanner",
  R3: "Disk",
};

function describeWait(reason: WaitReason): string {
  switch (reason.kind) {
    case "io": {
      if (reason.operation === "sleep") {
        return `sleeping until tick ${reason.wakeAtTick}`;
      }

      const path = reason.path === undefined ? "" : ` ${reason.path}`;

      return `I/O ${reason.operation}${path}, wakes at tick ${reason.wakeAtTick}`;
    }

    case "resource": {
      const holder =
        reason.holderPid === null
          ? "unheld"
          : `held by PID ${reason.holderPid}`;
      const queue = `queue position ${reason.queuePosition + 1}`;

      return `needs ${RESOURCE_NAMES[reason.resourceId]} (${reason.resourceId}), ${holder}, ${queue}`;
    }

    case "child": {
      const wake =
        reason.wakeAtTick === undefined
          ? ""
          : `, wakes at tick ${reason.wakeAtTick}`;

      return `waiting for child PID ${reason.childPid}${wake}`;
    }

    case "deadlock": {
      const cycle = reason.cycle.map((pid) => `PID ${pid}`).join(" → ");

      return `deadlock cycle ${cycle}`;
    }
  }
}

/** Short label for the narrow chip; the full reason lives in the detail line. */
function shortWait(reason: WaitReason): string {
  switch (reason.kind) {
    case "io":
      return reason.operation === "sleep" ? "sleep" : `I/O ${reason.operation}`;

    case "resource":
      return `needs ${reason.resourceId}`;

    case "child":
      return `child ${reason.childPid}`;

    case "deadlock":
      return "locked";
  }
}

function describeProcess(process: ProcessSnapshot): string {
  const parts = [
    `${process.name}, PID ${process.pid}`,
    `state ${process.state}`,
    `priority ${process.priority} of 9 (0 highest)`,
    `${process.cpuTicks} CPU ticks, ${process.waitTicks} wait ticks`,
    `${process.memoryRequestedMB} MB requested`,
  ];

  if (process.heldResources.length > 0) {
    parts.push(`holds ${process.heldResources.join(", ")}`);
  }

  if (process.waitingFor !== null) {
    parts.push(describeWait(process.waitingFor));
  }

  if (process.state === "DONE") {
    const exit =
      process.exitReason === null
        ? "finished"
        : `exit ${process.exitReason}${
            process.exitCode === null ? "" : `, code ${process.exitCode}`
          }`;
    const finished =
      process.finishedAtTick === null
        ? ""
        : `, finished at tick ${process.finishedAtTick}`;

    parts.push(`${exit}${finished}`);
  }

  return parts.join(" · ");
}

function groupProcesses(
  processes: readonly ProcessSnapshot[],
): ReadonlyMap<ProcessState, ProcessSnapshot[]> {
  const groups = new Map<ProcessState, ProcessSnapshot[]>(
    COLUMNS.map(({ state }) => [state, []]),
  );

  for (const process of processes) {
    groups.get(process.state)?.push(process);
  }

  for (const list of groups.values()) {
    list.sort((left, right) => left.pid - right.pid);
  }

  return groups;
}

/**
 * The five lifecycle states as parallel lanes. Every process is placed by its
 * `state`, so the counts always sum to the snapshot length. Each lane scrolls
 * independently, keeping all five states visible when many processes exist.
 */
export const ProcessStates = memo(function ProcessStates({
  processes,
  onSelectProcess,
}: ProcessStatesProps) {
  const [activePid, setActivePid] = useState<Pid | null>(null);
  const [pinnedPid, setPinnedPid] = useState<Pid | null>(null);
  const groups = useMemo(() => groupProcesses(processes), [processes]);
  const byPid = useMemo(
    () => new Map(processes.map((process) => [process.pid, process])),
    [processes],
  );
  const detailPid = activePid ?? pinnedPid;
  const detailProcess =
    detailPid === null ? null : (byPid.get(detailPid) ?? null);
  const runningCount = groups.get("RUNNING")?.length ?? 0;
  const waitingCount = groups.get("WAITING")?.length ?? 0;

  return (
    <div className={styles.board}>
      <p className={styles.summary}>
        {processes.length} {processes.length === 1 ? "process" : "processes"} ·{" "}
        {runningCount} running · {waitingCount} waiting
      </p>

      <div className={styles.columns}>
        {COLUMNS.map((column) => {
          const items = groups.get(column.state) ?? [];

          return (
            <section
              className={styles.column}
              data-state={column.state}
              aria-label={`${column.label} processes: ${items.length}`}
              key={column.state}
            >
              <header className={styles.columnHeader}>
                <h3 className={styles.columnTitle}>{column.label}</h3>
                <span className={styles.count}>{items.length}</span>
              </header>

              {items.length === 0 ? (
                <p className={styles.empty}>{column.empty}</p>
              ) : (
                <ul className={styles.list}>
                  {items.map((process) => {
                    const description = describeProcess(process);
                    const running = process.state === "RUNNING";
                    const pinned = pinnedPid === process.pid;

                    return (
                      <li key={process.pid}>
                        <button
                          type="button"
                          className={styles.chip}
                          data-state={process.state}
                          data-running={running ? "true" : undefined}
                          data-pinned={pinned ? "true" : undefined}
                          aria-current={running ? "true" : undefined}
                          aria-pressed={pinned}
                          aria-label={description}
                          title={description}
                          onClick={() => {
                            setPinnedPid(pinned ? null : process.pid);

                            if (process.state !== "DONE") {
                              onSelectProcess?.(process.pid);
                            }
                          }}
                          onFocus={() => {
                            setActivePid(process.pid);
                          }}
                          onBlur={() => {
                            setActivePid((current) =>
                              current === process.pid ? null : current,
                            );
                          }}
                          onMouseEnter={() => {
                            setActivePid(process.pid);
                          }}
                          onMouseLeave={(event) => {
                            if (
                              document.activeElement !== event.currentTarget
                            ) {
                              setActivePid((current) =>
                                current === process.pid ? null : current,
                              );
                            }
                          }}
                        >
                          <span className={styles.chipTop}>
                            <span className={styles.pid}>
                              <span aria-hidden="true">#</span>
                              {process.pid}
                            </span>
                            <span
                              className={styles.priority}
                              title="Priority (0 highest, 9 lowest)"
                            >
                              p{process.priority}
                            </span>
                          </span>
                          <span className={styles.name}>
                            {running ? (
                              <span
                                className={styles.runningGlyph}
                                aria-hidden="true"
                              >
                                ▶{" "}
                              </span>
                            ) : null}
                            {process.name}
                          </span>
                          {process.state === "WAITING" &&
                          process.waitingFor !== null ? (
                            <span className={styles.reason}>
                              {shortWait(process.waitingFor)}
                            </span>
                          ) : null}
                          {process.state === "DONE" ? (
                            <span
                              className={styles.reason}
                              data-done="true"
                            >
                              {process.exitReason === null
                                ? "finished"
                                : `exit ${process.exitReason}`}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <p
        className={styles.detail}
        data-active={detailProcess !== null ? "true" : undefined}
      >
        {detailProcess === null
          ? "Hover or focus a process for details; click to pin."
          : describeProcess(detailProcess)}
      </p>
    </div>
  );
});
