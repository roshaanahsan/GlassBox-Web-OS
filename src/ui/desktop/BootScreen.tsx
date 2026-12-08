import { useCallback, useEffect, useRef } from "react";

import { CONTRACT_VERSION, KERNEL_VERSION } from "../../shared/constants";
import { Button } from "../components/Button";
import styles from "./BootScreen.module.css";
import { getBootDurationMs } from "./boot-timing";
import { useReducedMotion } from "./use-reduced-motion";

export interface BootScreenProps {
  onComplete: () => void;
  /** Override the media query in tests or the desktop shell. */
  reducedMotion?: boolean;
  /** Override the 1.5 s default for embeds or tests. */
  durationMs?: number;
}

const BOOT_LINES = [
  { label: "Firmware", detail: `GlassBox ${KERNEL_VERSION}` },
  { label: "Contracts", detail: `v${CONTRACT_VERSION}` },
  { label: "Display", detail: "Desktop surface ready" },
  { label: "Observer", detail: "X-Ray panel mounted" },
  { label: "Session", detail: "Starting desktop" },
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
      <div className={styles.panel}>
        <header className={styles.header}>
          <span className={styles.mark} aria-hidden="true">
            GB
          </span>
          <div>
            <p className={styles.eyebrow}>GlassBox Web OS</p>
            <h1 className={styles.title}>Booting desktop</h1>
          </div>
        </header>

        <p className={styles.subtitle}>
          Initializing the observable operating-system shell.
        </p>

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
              key={line.label}
              style={{ animationDelay: `${index * 120}ms` }}
            >
              <span className={styles.lineLabel}>{line.label}</span>
              <span className={styles.lineDetail}>{line.detail}</span>
            </li>
          ))}
        </ul>

        <footer className={styles.footer}>
          <p className={styles.hint}>Press Enter, Space, or Escape to skip.</p>
          <Button variant="ghost" size="sm" autoFocus onClick={finish}>
            Skip boot sequence
          </Button>
        </footer>
      </div>
    </section>
  );
}
