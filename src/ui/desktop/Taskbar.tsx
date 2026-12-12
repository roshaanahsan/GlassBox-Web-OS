import { useId, useRef, useState } from "react";

import type { AppKind } from "../../shared/contracts";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { Tooltip } from "../components/Tooltip";
import { CloseIcon, PanelRightIcon, ResetIcon } from "../components/icons";
import { useDialogFocus } from "../components/use-dialog-focus";
import { WindowTaskList } from "../windows/WindowTaskList";
import { AppLauncher } from "./AppLauncher";
import styles from "./Taskbar.module.css";

export interface TaskbarProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
  tick: number;
  onLaunch?: ((kind: AppKind) => void) | undefined;
  launchError?: string | null | undefined;
  onDismissLaunchError?: (() => void) | undefined;
}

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
      className={styles.resetDialog}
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
      <p className={styles.resetTitle} id={titleId}>
        Reset simulation?
      </p>
      <p className={styles.resetCopy} id={copyId}>
        All windows, processes, memory, and logs will be cleared. The desktop
        returns to boot.
      </p>
      <div className={styles.resetActions}>
        <Button
          size="sm"
          variant="ghost"
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button size="sm" variant="danger" onClick={onConfirm}>
          Reset
        </Button>
      </div>
    </div>
  );
}

/**
 * Desktop taskbar — F-004, F-005, F-007.
 *
 * Left: launcher. Centre: one switcher button per open window. Right: live
 * kernel tick, X-Ray toggle, and reset with confirmation. Pure props keep the
 * component testable without a runtime; the app shell supplies the tick and
 * spawn handler.
 */
export function Taskbar({
  xrayOpen,
  onToggleXRay,
  onReset,
  tick,
  onLaunch,
  launchError,
  onDismissLaunchError,
}: TaskbarProps) {
  const [resetOpen, setResetOpen] = useState(false);

  return (
    <footer className={styles.taskbar} aria-label="Taskbar">
      <div className={styles.left}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            GB
          </span>
          <span className={styles.brandCopy}>
            <span className={styles.brandName}>GlassBox</span>
            <span className={styles.brandMeta}>Web OS</span>
          </span>
        </div>
        <AppLauncher
          onSelect={(kind) => {
            onLaunch?.(kind);
          }}
        />
      </div>

      <div className={styles.windows}>
        <WindowTaskList />
      </div>

      <div className={styles.right}>
        <span className={styles.tick} aria-label={`Kernel tick ${tick}`}>
          <span className={styles.tickLabel}>Tick</span>
          <span className={styles.tickValue}>{tick}</span>
        </span>

        <Tooltip
          label={xrayOpen ? "Hide X-Ray panel" : "Show X-Ray panel"}
          placement="left"
        >
          <IconButton
            label="Toggle X-Ray panel"
            aria-pressed={xrayOpen}
            variant="secondary"
            size="sm"
            onClick={onToggleXRay}
          >
            <PanelRightIcon />
          </IconButton>
        </Tooltip>

        <div className={styles.resetRoot}>
          <Tooltip label="Reset simulation" placement="left">
            <IconButton
              label="Reset simulation"
              aria-haspopup="dialog"
              aria-expanded={resetOpen}
              variant="ghost"
              size="sm"
              onClick={() => {
                setResetOpen((open) => !open);
              }}
            >
              <ResetIcon />
            </IconButton>
          </Tooltip>
          {resetOpen ? (
            <ResetDialog
              onCancel={() => {
                setResetOpen(false);
              }}
              onConfirm={() => {
                setResetOpen(false);
                onReset();
              }}
            />
          ) : null}
        </div>
      </div>

      {launchError ? (
        <div className={styles.error} role="alert">
          <span className={styles.errorText}>{launchError}</span>
          {onDismissLaunchError ? (
            <IconButton
              label="Dismiss launch error"
              variant="ghost"
              size="sm"
              className={styles.errorDismiss}
              onClick={onDismissLaunchError}
            >
              <CloseIcon />
            </IconButton>
          ) : null}
        </div>
      ) : null}
    </footer>
  );
}
