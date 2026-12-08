import type { ReactNode } from "react";

import { IconButton } from "../components/IconButton";
import { Tooltip } from "../components/Tooltip";
import { PanelRightIcon, ResetIcon } from "../components/icons";
import styles from "./Desktop.module.css";

export interface DesktopProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
  /** Window layer slot; U-005 mounts the window manager here. */
  children?: ReactNode;
}

/**
 * Desktop shell — F-002.
 *
 * The wallpaper, workspace, and taskbar fill the viewport without page-level
 * overflow. The X-Ray lives beside this component in the app shell so it can
 * collapse independently.
 */
export function Desktop({ xrayOpen, onToggleXRay, onReset, children }: DesktopProps) {
  const hasWindows = children !== undefined && children !== null;

  return (
    <main className={styles.desktop} aria-label="Desktop workspace">
      <div
        className={styles.canvas}
        data-has-windows={hasWindows ? "true" : "false"}
      >
        <div className={styles.watermark} aria-hidden={hasWindows ? "true" : undefined}>
          <span className={styles.watermarkMark} aria-hidden="true">
            GB
          </span>
          <h1 className={styles.watermarkTitle}>Desktop</h1>
          <p className={styles.watermarkCopy}>Every decision, visible</p>
        </div>
        {children}
      </div>

      <footer className={styles.taskbar} aria-label="Taskbar">
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            GB
          </span>
          <span className={styles.brandCopy}>
            <span className={styles.brandName}>GlassBox</span>
            <span className={styles.brandMeta}>Web OS</span>
          </span>
        </div>

        <p className={styles.windowStatus}>No windows open</p>

        <div className={styles.actions}>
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
          <Tooltip label="Reset simulation" placement="left">
            <IconButton
              label="Reset simulation"
              variant="ghost"
              size="sm"
              onClick={onReset}
            >
              <ResetIcon />
            </IconButton>
          </Tooltip>
        </div>
      </footer>
    </main>
  );
}
