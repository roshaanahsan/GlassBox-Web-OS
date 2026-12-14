import { memo, useCallback, useMemo, useState, type CSSProperties } from "react";

import {
  useKernelActions,
  useProcess,
  useSnapshot,
} from "../../runtime/use-kernel";
import type {
  Pid,
  ProcessSnapshot,
  ProcessState,
  SchedulerAlgorithm,
  Tick,
} from "../../shared/contracts";
import { Button } from "../../ui/components/Button";
import {
  DEFAULT_SORT_STATE,
  canKillProcess,
  filterProcesses,
  formatWaitReason,
  killTargetProcess,
  nextSortState,
  sortProcesses,
  type ProcessFilter,
  type SortKey,
  type SortState,
} from "./task-manager-model";
import styles from "./task-manager.module.css";

interface ColumnDef {
  key: SortKey;
  label: string;
}

const COLUMNS: readonly ColumnDef[] = [
  { key: "pid", label: "PID" },
  { key: "name", label: "Name" },
  { key: "state", label: "State" },
  { key: "priority", label: "Pri" },
  { key: "memory", label: "Memory" },
  { key: "cpuTicks", label: "CPU" },
  { key: "resources", label: "Resources" },
];

interface TaskRowProps {
  process: ProcessSnapshot;
  selfPid: Pid;
  running: boolean;
  ended: boolean;
  onRequestKill: (process: ProcessSnapshot) => void;
}

const TaskRow = memo(function TaskRow({
  process,
  selfPid,
  running,
  ended,
  onRequestKill,
}: TaskRowProps) {
  const accentIndex = ((process.pid % 12) + 12) % 12;
  const swatchStyle = {
    "--row-accent": `var(--pid-color-${accentIndex})`,
  } as CSSProperties;
  const waitReason =
    process.state === "WAITING" ? formatWaitReason(process.waitingFor) : "";
  const killGuard = canKillProcess(process, selfPid);
  const killDisabled = ended || !killGuard.allowed;
  const resourcesLabel =
    process.heldResources.length > 0 ? process.heldResources.join(", ") : "—";

  return (
    <tr
      className={styles.row}
      data-running={running ? "true" : "false"}
      data-state={process.state}
    >
      <td className={styles.td}>{process.pid}</td>
      <td className={`${styles.td} ${styles.nameCell}`}>
        <span className={styles.processTitle}>
          <span
            className={styles.pidSwatch}
            style={swatchStyle}
            aria-hidden="true"
          />
          <span>{process.name}</span>
          {running ? (
            <span className={styles.runningMarker} aria-label="Running on CPU">
              [CPU]
            </span>
          ) : null}
        </span>
        {waitReason.length > 0 ? (
          <p className={styles.waitReason}>{waitReason}</p>
        ) : null}
      </td>
      <td className={styles.td}>
        <span className={styles.stateBadge} data-state={process.state}>
          {process.state}
        </span>
      </td>
      <td className={styles.td}>{process.priority}</td>
      <td className={styles.td}>
        {process.memoryRequestedMB} MB
        <span className={styles.subMeta}>
          {process.residentPages}R / {process.swappedPages}S
        </span>
      </td>
      <td className={styles.td}>{process.cpuTicks}</td>
      <td className={styles.td}>{resourcesLabel}</td>
      <td className={styles.td}>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Kill PID ${process.pid} (${process.name})`}
          title={killGuard.allowed ? `Kill ${process.name}` : killGuard.reason}
          disabled={killDisabled}
          onClick={() => onRequestKill(process)}
        >
          Kill
        </Button>
      </td>
    </tr>
  );
});

export interface TaskManagerViewProps {
  selfPid: Pid;
  processState: ProcessState;
  processes: readonly ProcessSnapshot[];
  totalCount: number;
  activeCount: number;
  currentPid: Pid | null;
  scheduler: SchedulerAlgorithm;
  tick: Tick;
  sort: SortState;
  filter: ProcessFilter;
  pendingKill: ProcessSnapshot | null;
  error: string | null;
  onSort: (key: SortKey) => void;
  onFilterChange: (filter: ProcessFilter) => void;
  onRequestKill: (process: ProcessSnapshot) => void;
  onConfirmKill: () => void;
  onCancelKill: () => void;
  onDismissError: () => void;
}

/**
 * Presentational Task Manager. Snapshot subscriptions and syscalls live in
 * `TaskManager` so table sorting, wait reasons, and kill flows stay testable in Node.
 */
export function TaskManagerView({
  selfPid,
  processState,
  processes,
  totalCount,
  activeCount,
  currentPid,
  scheduler,
  tick,
  sort,
  filter,
  pendingKill,
  error,
  onSort,
  onFilterChange,
  onRequestKill,
  onConfirmKill,
  onCancelKill,
  onDismissError,
}: TaskManagerViewProps) {
  const ended = processState === "DONE";

  return (
    <section
      className={styles.taskManager}
      aria-label="Task Manager"
      data-ended={ended ? "true" : "false"}
    >
      <header className={styles.header}>
        <div className={styles.toolbar}>
          <div className={styles.summary}>
            <span className={styles.summaryBadge}>{activeCount} active</span>
            <span>Scheduler: {scheduler}</span>
            <span>
              {currentPid !== null ? `CPU: PID ${currentPid}` : "CPU: Idle"}
            </span>
            <span>Priority 0 = highest</span>
          </div>
          <div className={styles.filterGroup} role="group" aria-label="Process filter">
            <Button
              size="sm"
              variant={filter === "active" ? "primary" : "ghost"}
              aria-pressed={filter === "active"}
              onClick={() => onFilterChange("active")}
            >
              Active
            </Button>
            <Button
              size="sm"
              variant={filter === "all" ? "primary" : "ghost"}
              aria-pressed={filter === "all"}
              onClick={() => onFilterChange("all")}
            >
              All ({totalCount})
            </Button>
          </div>
        </div>

        {error !== null ? (
          <div className={styles.errorBar} role="alert">
            <p className={styles.errorText}>{error}</p>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Dismiss error"
              onClick={onDismissError}
            >
              Dismiss
            </Button>
          </div>
        ) : null}

        {pendingKill !== null ? (
          <div
            className={styles.confirmBar}
            role="alertdialog"
            aria-label={`Kill PID ${pendingKill.pid}?`}
          >
            <p className={styles.confirmCopy}>
              Terminate <strong>{pendingKill.name}</strong> (PID{" "}
              {pendingKill.pid})? Its memory and held resources will be freed.
            </p>
            <div className={styles.confirmActions}>
              <Button size="sm" variant="ghost" onClick={onCancelKill}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={ended}
                onClick={onConfirmKill}
              >
                Terminate process
              </Button>
            </div>
          </div>
        ) : null}
      </header>

      <div className={styles.tableWrap}>
        {processes.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>No processes to show.</p>
            <p className={styles.emptyCopy}>
              Open an app from the launcher or switch to All to inspect recently terminated processes.
            </p>
          </div>
        ) : (
          <table className={styles.table} aria-label="Process table">
            <thead>
              <tr>
                {COLUMNS.map((column) => {
                  const isSorted = sort.key === column.key;
                  const ariaSort = isSorted
                    ? sort.direction === "asc"
                      ? "ascending"
                      : "descending"
                    : "none";
                  return (
                    <th
                      key={column.key}
                      className={styles.th}
                      scope="col"
                      aria-sort={ariaSort}
                    >
                      <button
                        type="button"
                        className={styles.sortButton}
                        onClick={() => onSort(column.key)}
                      >
                        <span>{column.label}</span>
                        {isSorted ? (
                          <span
                            className={styles.sortIndicator}
                            aria-hidden="true"
                          >
                            {sort.direction === "asc" ? "▲" : "▼"}
                          </span>
                        ) : null}
                      </button>
                    </th>
                  );
                })}
                <th className={styles.th} scope="col">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {processes.map((process) => (
                <TaskRow
                  key={process.pid}
                  process={process}
                  selfPid={selfPid}
                  running={
                    process.state === "RUNNING" ||
                    currentPid === process.pid
                  }
                  ended={ended}
                  onRequestKill={onRequestKill}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      <footer className={styles.footer}>
        <span className={styles.stateBadge} data-state={processState}>
          {processState}
        </span>
        <span className={styles.status} aria-live="polite">
          {ended
            ? "Process ended"
            : `Showing ${processes.length} of ${totalCount} processes`}
        </span>
        <span className={styles.tick}>t={tick}</span>
      </footer>
    </section>
  );
}

export interface TaskManagerProps {
  pid: Pid;
}

/**
 * Task Manager app — F-024.
 *
 * Displays live PCB fields from `snapshot.kernel.processes` and terminates
 * targets through `client.syscall(pid, "kill", ...)`.
 */
export function TaskManager({ pid }: TaskManagerProps) {
  const actions = useKernelActions();
  const snapshot = useSnapshot();
  const selfProcess = useProcess(pid);

  const [sort, setSort] = useState<SortState>(DEFAULT_SORT_STATE);
  const [filter, setFilter] = useState<ProcessFilter>("active");
  const [pendingKill, setPendingKill] = useState<ProcessSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const processState = selfProcess?.state ?? "DONE";
  const ended = processState === "DONE";

  const activeCount = useMemo(
    () =>
      snapshot.kernel.processes.filter((process) => process.state !== "DONE")
        .length,
    [snapshot.kernel.processes],
  );

  const visibleProcesses = useMemo(() => {
    const filtered = filterProcesses(snapshot.kernel.processes, filter);
    return sortProcesses(filtered, sort);
  }, [filter, snapshot.kernel.processes, sort]);

  const handleSort = useCallback((key: SortKey) => {
    setSort((current) => nextSortState(current, key));
  }, []);

  const handleRequestKill = useCallback((process: ProcessSnapshot) => {
    setError(null);
    setPendingKill(process);
  }, []);

  const handleConfirmKill = useCallback(() => {
    if (ended || pendingKill === null) {
      return;
    }

    const current =
      snapshot.kernel.processes.find(
        (process) => process.pid === pendingKill.pid,
      ) ?? null;
    setPendingKill(null);

    if (current === null || current.state === "DONE") {
      setError(`PID ${pendingKill.pid} has already terminated.`);
      return;
    }

    const result = killTargetProcess(actions.syscall, pid, current);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setError(null);
  }, [actions, ended, pendingKill, pid, snapshot.kernel.processes]);

  return (
    <TaskManagerView
      selfPid={pid}
      processState={processState}
      processes={visibleProcesses}
      totalCount={snapshot.kernel.processes.length}
      activeCount={activeCount}
      currentPid={snapshot.kernel.scheduler.currentPid}
      scheduler={snapshot.kernel.scheduler.algorithm}
      tick={snapshot.kernel.tick}
      sort={sort}
      filter={filter}
      pendingKill={pendingKill}
      error={error}
      onSort={handleSort}
      onFilterChange={setFilter}
      onRequestKill={handleRequestKill}
      onConfirmKill={handleConfirmKill}
      onCancelKill={() => setPendingKill(null)}
      onDismissError={() => setError(null)}
    />
  );
}
