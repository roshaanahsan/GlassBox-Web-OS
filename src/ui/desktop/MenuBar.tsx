import { useState } from "react";

import { Logo } from "../artwork/Logo";
import { IconButton } from "../components/IconButton";
import { Tooltip } from "../components/Tooltip";
import {
  HelpIcon,
  MotionIcon,
  MotionOffIcon,
  MoonIcon,
  PanelRightIcon,
  PowerIcon,
  ResetIcon,
  SunIcon,
} from "../components/icons";
import { useMotionSwitch } from "../theme/use-reduced-motion";
import type { Theme } from "../theme/use-theme";
import { Clock } from "./Clock";
import { ResetDialog } from "./ResetDialog";
import styles from "./MenuBar.module.css";

export interface MenuBarProps {
  /** Title of the focused window, or null on an empty desktop. */
  activeTitle: string | null;
  tick: number;
  /** Process on the CPU this tick; null while the CPU is idle. */
  runningName: string | null;
  paused: boolean;
  theme: Theme;
  xrayOpen: boolean;
  onToggleTheme: () => void;
  onToggleXRay: () => void;
  onOpenGuide: () => void;
  onReset: () => void;
  onOpenPower: () => void;
}

/** System bar: who has focus on the left, what the kernel is doing on the right. */
export function MenuBar({
  activeTitle,
  tick,
  runningName,
  paused,
  theme,
  xrayOpen,
  onToggleTheme,
  onToggleXRay,
  onOpenGuide,
  onReset,
  onOpenPower,
}: MenuBarProps) {
  const [resetOpen, setResetOpen] = useState(false);
  const { reducedMotion, toggleMotion } = useMotionSwitch();
  const motionLabel = reducedMotion ? "Turn animations on" : "Turn animations off";
  const themeLabel = theme === "day" ? "Switch to night" : "Switch to day";

  return (
    <header className={styles.bar} aria-label="Menu bar">
      <div className={styles.identity}>
        <Logo size={18} className={styles.logo} />
        <span className={styles.product}>GlassBox</span>
        {activeTitle !== null ? <span className={styles.active}>{activeTitle}</span> : null}
      </div>

      <div className={styles.status}>
        <span className={styles.cpu}>
          <span
            className={styles.lamp}
            data-state={paused ? "paused" : runningName === null ? "idle" : "running"}
            aria-hidden="true"
          />
          {paused ? "Paused" : (runningName ?? "CPU idle")}
        </span>
        <span className={styles.tick} role="img" aria-label={`Kernel tick ${tick}`}>
          Tick {tick}
        </span>

        <Tooltip label="Guide and shortcuts" placement="bottom">
          <IconButton label="Open guide" variant="ghost" size="sm" onClick={onOpenGuide}>
            <HelpIcon />
          </IconButton>
        </Tooltip>
        <Tooltip label={themeLabel} placement="bottom">
          <IconButton label={themeLabel} variant="ghost" size="sm" onClick={onToggleTheme}>
            {theme === "day" ? <MoonIcon /> : <SunIcon />}
          </IconButton>
        </Tooltip>
        <Tooltip label={motionLabel} placement="bottom">
          <IconButton label={motionLabel} variant="ghost" size="sm" onClick={toggleMotion}>
            {reducedMotion ? <MotionOffIcon /> : <MotionIcon />}
          </IconButton>
        </Tooltip>
        <Tooltip label={xrayOpen ? "Hide X-Ray" : "Show X-Ray"} placement="bottom">
          <IconButton
            label="Toggle X-Ray panel"
            aria-pressed={xrayOpen}
            variant="ghost"
            size="sm"
            onClick={onToggleXRay}
          >
            <PanelRightIcon />
          </IconButton>
        </Tooltip>
        <div className={styles.resetRoot}>
          <Tooltip label="Reset simulation" placement="bottom">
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
        <Tooltip label="Shut down" placement="bottom">
          <IconButton
            label="Shut down"
            aria-haspopup="dialog"
            variant="ghost"
            size="sm"
            onClick={onOpenPower}
          >
            <PowerIcon />
          </IconButton>
        </Tooltip>
        <Clock className={styles.clock} />
      </div>
    </header>
  );
}
