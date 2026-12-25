import type { ReactNode } from "react";

import { Logo } from "../artwork/Logo";
import { Button } from "../components/Button";
import styles from "./Desktop.module.css";

export interface DesktopProps {
  /** True when at least one window is open; hides the welcome note. */
  hasWindows?: boolean;
  onOpenGuide?: (() => void) | undefined;
  /** Dock slot, drawn above every window. */
  dock?: ReactNode;
  /** Window layer slot. */
  children?: ReactNode;
}

function Welcome({ onOpenGuide }: Pick<DesktopProps, "onOpenGuide">) {
  return (
    <div className={styles.welcome}>
      <Logo size={72} className={styles.mark} />
      <h1 className={styles.title}>Open an app and watch the kernel work</h1>
      <p className={styles.copy}>
        Each window is its own simulated process. The X{"\u2011"}Ray panel shows its CPU time,
        memory pages, and system calls as they happen.
      </p>
      <Button onClick={onOpenGuide}>Take the three-minute tour</Button>
    </div>
  );
}

/**
 * Desktop workspace — F-002. Transparent: the wallpaper runs behind the whole
 * shell so the menu bar, dock, and X-Ray panel all float over one landscape.
 */
export function Desktop({ hasWindows = false, onOpenGuide, dock, children }: DesktopProps) {
  return (
    <main className={styles.desktop} aria-label="Desktop workspace">
      <div className={styles.canvas} data-has-windows={hasWindows ? "true" : "false"}>
        {hasWindows ? null : <Welcome onOpenGuide={onOpenGuide} />}
        {children}
      </div>
      {dock}
    </main>
  );
}
