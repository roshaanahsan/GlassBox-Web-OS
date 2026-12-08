import type { ReactNode } from "react";

import type { AppKind } from "../../shared/contracts";
import { Taskbar } from "./Taskbar";
import styles from "./Desktop.module.css";

export interface DesktopProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
  tick: number;
  onLaunch?: ((kind: AppKind) => void) | undefined;
  launchError?: string | null | undefined;
  onDismissLaunchError?: (() => void) | undefined;
  /** True when at least one window is open; hides the desktop watermark. */
  hasWindows?: boolean;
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
export function Desktop({
  xrayOpen,
  onToggleXRay,
  onReset,
  tick,
  onLaunch,
  launchError,
  onDismissLaunchError,
  hasWindows = false,
  children,
}: DesktopProps) {
  return (
    <main className={styles.desktop} aria-label="Desktop workspace">
      <div
        className={styles.canvas}
        data-has-windows={hasWindows ? "true" : "false"}
      >
        <div
          className={styles.watermark}
          aria-hidden={hasWindows ? "true" : undefined}
        >
          <span className={styles.watermarkMark} aria-hidden="true">
            GB
          </span>
          <h1 className={styles.watermarkTitle}>Desktop</h1>
          <p className={styles.watermarkCopy}>Every decision, visible</p>
        </div>
        {children}
      </div>

      <Taskbar
        xrayOpen={xrayOpen}
        onToggleXRay={onToggleXRay}
        onReset={onReset}
        tick={tick}
        onLaunch={onLaunch}
        launchError={launchError}
        onDismissLaunchError={onDismissLaunchError}
      />
    </main>
  );
}
