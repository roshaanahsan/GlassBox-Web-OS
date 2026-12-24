import { memo } from "react";

import type { KernelSnapshot, Pid, ProcessSnapshot } from "../../shared/contracts";
import { pidColor } from "../pid-color";
import styles from "./CpuStage.module.css";

export interface CpuStageProps {
  processes: readonly ProcessSnapshot[];
  scheduler: KernelSnapshot["scheduler"];
  /** Process that used the CPU this tick, from `cpuOccupant`. */
  occupant: Pid | null;
}

/** Beads that fit in the groove; the rest are counted. */
const VISIBLE_QUEUE = 7;

function nameOf(processes: readonly ProcessSnapshot[], pid: Pid): string {
  return processes.find((process) => process.pid === pid)?.name ?? "Unknown";
}

/**
 * The scheduler as an object: ready processes queue in a groove, the front one
 * drops into the processor. Bead colours match every other panel.
 */
export const CpuStage = memo(function CpuStage({ processes, scheduler, occupant }: CpuStageProps) {
  const { currentPid, readyQueue, algorithm, quantumTicks } = scheduler;
  const running = processes.find((process) => process.pid === occupant) ?? null;
  const queued = readyQueue.slice(0, VISIBLE_QUEUE);
  const hidden = readyQueue.length - queued.length;
  const showQuantum = algorithm === "ROUND_ROBIN" && running !== null && running.pid === currentPid;

  return (
    <div className={styles.stage}>
      <div className={styles.queue}>
        <ol className={styles.groove} aria-label={`Ready queue: ${readyQueue.length} waiting`}>
          {[...queued].reverse().map((pid) => (
            <li
              key={pid}
              className={styles.bead}
              style={{ backgroundColor: pidColor(pid) }}
              title={`${nameOf(processes, pid)}, PID ${pid}`}
            >
              {pid}
            </li>
          ))}
        </ol>
        <p className={styles.caption}>
          {readyQueue.length === 0
            ? "Ready queue is empty"
            : hidden > 0
              ? `Ready queue, ${hidden} more waiting`
              : "Ready queue"}
        </p>
      </div>

      <div className={styles.processor}>
        <div className={styles.chip}>
          <div
            className={styles.die}
            data-idle={running === null ? "true" : undefined}
            style={running === null ? undefined : { backgroundColor: pidColor(running.pid) }}
          >
            {running?.pid ?? ""}
          </div>
        </div>
        <div className={styles.running}>
          <p className={styles.name}>{running?.name ?? "CPU idle"}</p>
          {showQuantum ? (
            <span
              className={styles.quantum}
              role="img"
              aria-label={`Quantum ${running.quantumUsed} of ${quantumTicks} ticks used`}
            >
              {Array.from({ length: quantumTicks }, (_, index) => (
                <span key={index} data-used={index < running.quantumUsed ? "true" : undefined} />
              ))}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
});
