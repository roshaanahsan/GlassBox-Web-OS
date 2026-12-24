import type { ReactNode } from "react";

import type { ProcessState } from "../../shared/contracts";
import styles from "./ProcessStatusBar.module.css";

export interface ProcessStatusBarProps {
  state: ProcessState;
  /** Main status sentence; it truncates before the trailing detail does. */
  status: ReactNode;
  detail?: ReactNode;
}

/** Bottom strip shared by every app: the live PCB state plus one status line. */
export function ProcessStatusBar({ state, status, detail }: ProcessStatusBarProps) {
  return (
    <footer className={styles.bar}>
      <ProcessStateLabel state={state} />
      <span className={styles.status} aria-live="polite">
        {status}
      </span>
      {detail !== undefined ? <span className={styles.detail}>{detail}</span> : null}
    </footer>
  );
}

/** A lamp and a word, so the state never depends on colour alone. */
export function ProcessStateLabel({ state }: { state: ProcessState }) {
  return (
    <span
      className={styles.state}
      data-state={state}
      role="img"
      aria-label={`Process state ${state}`}
    >
      <span className={styles.word}>{state}</span>
    </span>
  );
}
