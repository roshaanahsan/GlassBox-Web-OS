import { memo, useMemo } from "react";

import { CPU_TIMELINE_LIMIT } from "../../shared/constants";
import type {
  CpuSlice,
  Pid,
  ProcessSnapshot,
  Tick,
} from "../../shared/contracts";
import { pidColor } from "../pid-color";
import styles from "./CpuTimeline.module.css";

export interface CpuTimelineProps {
  slices: readonly CpuSlice[];
  processes: readonly ProcessSnapshot[];
  tick: Tick;
}

interface ProcessInfo {
  name: string;
  state: ProcessSnapshot["state"];
}

function describeSlice(
  slice: CpuSlice,
  processes: ReadonlyMap<Pid, ProcessInfo>,
): string {
  if (slice.pid === null) {
    return "Idle";
  }

  const process = processes.get(slice.pid);

  return process
    ? `${process.name}, PID ${slice.pid}, ${process.state}`
    : `PID ${slice.pid}`;
}

/**
 * The last 120 slices form a 30-column grid so each tick stays visible at
 * panel width. The last slice matching the snapshot tick carries the current
 * marker; idle slices use a hatch pattern as well as the idle colour.
 */
export const CpuTimeline = memo(function CpuTimeline({
  slices,
  processes,
  tick,
}: CpuTimelineProps) {
  const visibleSlices = useMemo(
    () => slices.slice(-CPU_TIMELINE_LIMIT),
    [slices],
  );
  const processInfo = useMemo(
    () =>
      new Map<Pid, ProcessInfo>(
        processes.map((process) => [
          process.pid,
          { name: process.name, state: process.state },
        ]),
      ),
    [processes],
  );
  const legendPids = useMemo(() => {
    const pids = new Set<Pid>();

    for (const slice of visibleSlices) {
      if (slice.pid !== null) {
        pids.add(slice.pid);
      }
    }

    return [...pids].sort((left, right) => left - right);
  }, [visibleSlices]);

  if (visibleSlices.length === 0) {
    return (
      <p className={styles.empty}>
        No CPU slices yet. The timeline fills as the kernel ticks.
      </p>
    );
  }

  return (
    <div className={styles.timeline}>
      <div className={styles.meta}>
        <span>
          {visibleSlices.length} / {CPU_TIMELINE_LIMIT} slices
        </span>
        <span>Now t={tick}</span>
      </div>

      <ol
        className={styles.blocks}
        aria-label={`CPU timeline, last ${visibleSlices.length} ticks`}
      >
        {visibleSlices.map((slice) => {
          const current = slice.tick === tick;
          const description = describeSlice(slice, processInfo);

          return (
            <li className={styles.slice} key={slice.tick}>
              <span
                className={styles.block}
                data-idle={slice.pid === null ? "true" : undefined}
                data-current={current ? "true" : undefined}
                data-pid={slice.pid ?? "idle"}
                title={`t=${slice.tick} · ${description}`}
                role="img"
                aria-label={`Tick ${slice.tick}: ${description}`}
                aria-current={current ? "true" : undefined}
                style={
                  slice.pid === null
                    ? undefined
                    : { backgroundColor: pidColor(slice.pid) }
                }
              />
            </li>
          );
        })}
      </ol>

      <ul className={styles.legend} aria-label="CPU timeline legend">
        <li className={styles.legendItem}>
          <span className={styles.swatch} data-idle="true" aria-hidden="true" />
          <span>Idle</span>
        </li>
        {legendPids.map((pid) => {
          const name = processInfo.get(pid)?.name;

          return (
            <li className={styles.legendItem} key={pid}>
              <span
                className={styles.swatch}
                style={{ backgroundColor: pidColor(pid) }}
                aria-hidden="true"
              />
              {name ? <span>{name}</span> : null}
              <span className={styles.legendPid}>PID {pid}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
});
