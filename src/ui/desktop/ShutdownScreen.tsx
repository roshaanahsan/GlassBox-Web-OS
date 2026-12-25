import { useEffect, useState } from "react";

import { Logo } from "../artwork/Logo";
import { PowerIcon } from "../components/icons";
import { desktopHost } from "./host";
import styles from "./ShutdownScreen.module.css";

export const SHUTDOWN_DURATION_MS = 1900;

export interface ShutdownScreenProps {
  /** Starts the machine again. Only a browser tab gets this far. */
  onPowerOn: () => void;
}

/**
 * The desktop is already unmounted here, so the simulated clock has stopped.
 * The Windows app then closes; a page cannot close its own tab, so the browser
 * version stays dark and offers the power button.
 */
export function ShutdownScreen({ onPowerOn }: ShutdownScreenProps) {
  const [off, setOff] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const host = desktopHost();

      if (host === null) {
        setOff(true);
      } else {
        host.powerOff();
      }
    }, SHUTDOWN_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <main className={styles.screen} aria-label="Power">
      {off ? (
        <button
          type="button"
          className={styles.power}
          aria-label="Turn on GlassBox"
          autoFocus
          onClick={onPowerOn}
        >
          <PowerIcon />
        </button>
      ) : (
        <div className={styles.closing} role="status">
          <Logo size={84} />
          <p className={styles.message}>Shutting down</p>
        </div>
      )}
    </main>
  );
}
