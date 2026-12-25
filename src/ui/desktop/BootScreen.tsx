import { useCallback, useEffect, useRef } from "react";

import { CONTRACT_VERSION, KERNEL_VERSION } from "../../shared/constants";
import { Logo } from "../artwork/Logo";
import { Wallpaper } from "../artwork/Wallpaper";
import { Button } from "../components/Button";
import styles from "./BootScreen.module.css";
import { getBootDurationMs } from "./boot-timing";
import { desktopHost } from "./host";
import { useReducedMotion } from "../theme/use-reduced-motion";

export interface BootScreenProps {
  onComplete: () => void;
  /** Override the media query in tests or the desktop shell. */
  reducedMotion?: boolean;
  /** Override the 1.5 s default for embeds or tests. */
  durationMs?: number;
}

const BOOT_LINES = [
  `GlassBox ${KERNEL_VERSION} kernel`,
  `Observer contract v${CONTRACT_VERSION}`,
  "Memory, swap, and devices ready",
  "Starting desktop",
] as const;

/**
 * Short boot sequence — F-001.
 *
 * Clicking anywhere, pressing Enter/Space/Escape, or waiting for the timer
 * completes the boot. The log uses shared version metadata, never fabricated
 * kernel state; live `kernel:booted` data can replace it once the provider is
 * mounted above the boot screen.
 */
export function BootScreen({
  onComplete,
  reducedMotion: reducedMotionProp,
  durationMs,
}: BootScreenProps) {
  const desktopApp = desktopHost() !== null;
  const detectedReducedMotion = useReducedMotion();
  const reducedMotion = reducedMotionProp ?? detectedReducedMotion;
  const bootDuration = durationMs ?? getBootDurationMs(reducedMotion);

  const onCompleteRef = useRef(onComplete);
  const completedRef = useRef(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const finish = useCallback(() => {
    if (completedRef.current) {
      return;
    }

    completedRef.current = true;
    onCompleteRef.current();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(finish, bootDuration);
    return () => window.clearTimeout(timer);
  }, [bootDuration, finish]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Enter" || event.key === " " || event.key === "Escape") {
        event.preventDefault();
        finish();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [finish]);

  return (
    <section
      className={styles.screen}
      aria-label="Boot sequence"
      data-reduced-motion={reducedMotion ? "true" : "false"}
      onClick={finish}
    >
      <Wallpaper />
      <div className={styles.panel}>
        <Logo size={112} className={styles.mark} />
        <h1 className={styles.title}>{desktopApp ? "GlassBox OS" : "GlassBox Web OS"}</h1>
        <p className={styles.subtitle}>Booting desktop</p>

        <div
          className={styles.progress}
          role="progressbar"
          aria-label="Boot progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={reducedMotion ? "Complete" : "Starting"}
        >
          <span
            className={styles.progressFill}
            style={{ animationDuration: `${bootDuration}ms` }}
          />
        </div>

        <ul className={styles.log} aria-live="polite">
          {BOOT_LINES.map((line, index) => (
            <li
              className={styles.line}
              key={line}
              style={{
                animationDuration: `${bootDuration / BOOT_LINES.length}ms`,
                animationDelay: `${(index * bootDuration) / BOOT_LINES.length}ms`,
              }}
            >
              {line}
            </li>
          ))}
        </ul>
      </div>
      {desktopApp ? null : (
        <Button className={styles.skip} variant="ghost" size="sm" autoFocus onClick={finish}>
          Skip boot sequence
        </Button>
      )}
    </section>
  );
}
