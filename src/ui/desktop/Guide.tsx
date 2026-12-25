import { useRef } from "react";

import { IconButton } from "../components/IconButton";
import { CloseIcon } from "../components/icons";
import { useDialogFocus } from "../components/use-dialog-focus";
import styles from "./Guide.module.css";

export interface GuideProps {
  onClose: () => void;
}

/** The demo script from PRD §12, in the words shown on screen. */
const TOUR = [
  ["Open all five apps", "Five processes appear. Watch memory frames fill in their colours."],
  ["Change the scheduler to Priority", "The CPU timeline changes shape and the log says why."],
  ["Press Memory Leak", "Frames run out, pages move to swap, and page faults start climbing."],
  ["Drag Speed to 8×", "Swap fills up in about half a minute, then the kernel kills the leak."],
  ["Press Force Deadlock", "Two processes wait on each other. The graph turns red, then recovers."],
  ["Run ps, then kill a PID in Terminal", "Its window, frames, and queue entry all disappear."],
  ["Pause and step", "Time moves exactly one tick for each press."],
  ["Reset", "The system boots clean, ready to run again."],
  ["Shut down", "The power button at the top right turns the machine off."],
] as const;

const SHORTCUTS = [
  ["P", "Pause or resume"],
  [".", "Step one tick while paused"],
  ["X", "Show or hide X-Ray"],
  ["?", "Open this guide"],
] as const;

export function Guide({ onClose }: GuideProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogFocus({
    active: true,
    containerRef: dialogRef,
    onEscape: onClose,
    trap: true,
    initialFocus: "container",
  });

  return (
    <div
      className={styles.scrim}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className={styles.guide}
        role="dialog"
        aria-modal="true"
        aria-label="Guide"
        tabIndex={-1}
      >
        <div className={styles.header}>
          <h2 className={styles.title}>A three-minute tour</h2>
          <IconButton label="Close guide" variant="ghost" size="sm" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className={styles.content}>
          <ol className={styles.steps}>
            {TOUR.map(([action, result]) => (
              <li key={action} className={styles.step}>
                <p className={styles.action}>{action}</p>
                <p className={styles.result}>{result}</p>
              </li>
            ))}
          </ol>
          <aside className={styles.side}>
            <h3 className={styles.subtitle}>Keyboard</h3>
            <dl className={styles.keys}>
              {SHORTCUTS.map(([key, meaning]) => (
                <div key={key} className={styles.keyRow}>
                  <dt>
                    <kbd className={styles.key}>{key}</kbd>
                  </dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
            <h3 className={styles.subtitle}>About</h3>
            <p className={styles.about}>
              GlassBox is a simulation. The scheduling, paging, and deadlock algorithms are real;
              the hardware is not. It was built by Roshaan Ahsan and Azaz Haider Naqvi for the
              Operating Systems course at Bahauddin Zakariya University, Multan.
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}
