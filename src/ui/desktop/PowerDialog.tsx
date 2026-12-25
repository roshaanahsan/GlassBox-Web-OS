import { useId, useRef } from "react";

import { Button } from "../components/Button";
import { PowerIcon } from "../components/icons";
import { useDialogFocus } from "../components/use-dialog-focus";
import styles from "./PowerDialog.module.css";

export interface PowerDialogProps {
  onCancel: () => void;
  onRestart: () => void;
  onShutDown: () => void;
}

/** Asked before the machine goes down, because every open app goes with it. */
export function PowerDialog({ onCancel, onRestart, onShutDown }: PowerDialogProps) {
  const titleId = useId();
  const copyId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogFocus({
    active: true,
    containerRef: dialogRef,
    onEscape: onCancel,
    trap: true,
    initialFocus: "container",
  });

  return (
    <div
      className={styles.scrim}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={copyId}
        tabIndex={-1}
      >
        <span className={styles.mark} aria-hidden="true">
          <PowerIcon />
        </span>
        <h2 className={styles.title} id={titleId}>
          Shut down GlassBox?
        </h2>
        <p className={styles.copy} id={copyId}>
          Open apps will close, and files saved in this session will be cleared.
        </p>
        <div className={styles.actions}>
          <Button variant="danger" onClick={onShutDown}>
            Shut down
          </Button>
          <Button onClick={onRestart}>Restart</Button>
          <Button onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}
