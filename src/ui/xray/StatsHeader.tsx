import type { KernelSnapshot } from "../../shared/contracts";
import { cx } from "../components/cx";
import { cpuOccupant } from "../cpu-occupant";
import { cpuUtilisationPercent, formatPercent } from "./stats";
import styles from "./StatsHeader.module.css";

export interface StatsHeaderProps {
  kernel: KernelSnapshot;
}

export function StatsHeader({ kernel }: StatsHeaderProps) {
  const utilisation = cpuUtilisationPercent(kernel.stats);
  const runningPid = cpuOccupant(kernel);
  const deadlockDetected = kernel.deadlock.detected;

  return (
    <dl className={styles.stats} aria-label="Kernel statistics">
      <div className={styles.stat}>
        <dt className={styles.label}>Tick</dt>
        <dd className={styles.value}>{kernel.tick}</dd>
      </div>
      <div className={styles.stat}>
        <dt className={styles.label}>CPU</dt>
        <dd className={styles.value}>{formatPercent(utilisation)}</dd>
      </div>
      <div className={styles.stat}>
        <dt className={styles.label}>Running</dt>
        <dd className={styles.value}>{runningPid === null ? "Idle" : `PID ${runningPid}`}</dd>
      </div>
      <div className={styles.stat}>
        <dt className={styles.label}>Faults</dt>
        <dd className={styles.value}>{kernel.stats.pageFaults}</dd>
      </div>
      <div className={styles.stat}>
        <dt className={styles.label}>Swaps</dt>
        <dd className={styles.value}>
          {kernel.stats.swapsOut} out / {kernel.stats.swapsIn} in
        </dd>
      </div>
      <div className={styles.stat}>
        <dt className={styles.label}>Deadlock</dt>
        <dd
          className={cx(styles.value, deadlockDetected && styles.danger)}
          data-deadlock={deadlockDetected ? "detected" : "clear"}
        >
          {deadlockDetected ? "Detected" : "Clear"}
        </dd>
      </div>
    </dl>
  );
}
