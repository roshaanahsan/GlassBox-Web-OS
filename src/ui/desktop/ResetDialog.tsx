import { useId, useRef } from "react";

import { Button } from "../components/Button";
import { useDialogFocus } from "../components/use-dialog-focus";
import styles from "./ResetDialog.module.css";

export interface ResetDialogProps {
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirmation step required before a reset discards the demo state. */
export function ResetDialog({ onCancel, onConfirm }: ResetDialogProps) {
  const titleId = useId();
  const copyId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogFocus({ active: true, containerRef: dialogRef });

  return (
    <div
      ref={dialogRef}
      className={styles.dialog}
      role="alertdialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={copyId}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <p className={styles.title} id={titleId}>
        Reset simulation?
      </p>
      <p className={styles.copy} id={copyId}>
        All windows, processes, memory, and logs will be cleared, and the system boots again.
      </p>
      <div className={styles.actions}>
        <Button size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="danger" onClick={onConfirm}>
          Reset
        </Button>
      </div>
    </div>
  );
}
