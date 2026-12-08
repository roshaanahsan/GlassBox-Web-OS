import { useCallback, useState } from "react";

import styles from "./styles/app-shell.module.css";
import { BootScreen } from "./ui/desktop/BootScreen";
import { Desktop } from "./ui/desktop/Desktop";
import { XRayPlaceholder } from "./ui/xray/XRayPlaceholder";

export interface DesktopShellProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
}

/**
 * Desktop and X-Ray composition. Kept separate from the boot state machine so
 * both regions render in one commit under a fixed grid.
 */
export function DesktopShell({ xrayOpen, onToggleXRay, onReset }: DesktopShellProps) {
  return (
    <div className={styles.shell} data-xray-open={xrayOpen ? "true" : "false"}>
      <div className={styles.desktopSlot}>
        <Desktop xrayOpen={xrayOpen} onToggleXRay={onToggleXRay} onReset={onReset} />
      </div>
      {xrayOpen ? (
        <div className={styles.xraySlot}>
          <XRayPlaceholder onClose={onToggleXRay} />
        </div>
      ) : null}
    </div>
  );
}

type ShellPhase = "booting" | "desktop";

export default function App() {
  const [phase, setPhase] = useState<ShellPhase>("booting");
  const [xrayOpen, setXrayOpen] = useState(true);

  const completeBoot = useCallback(() => {
    setPhase("desktop");
  }, []);

  const reset = useCallback(() => {
    setPhase("booting");
    setXrayOpen(true);
  }, []);

  const toggleXRay = useCallback(() => {
    setXrayOpen((open) => !open);
  }, []);

  if (phase === "booting") {
    return <BootScreen onComplete={completeBoot} />;
  }

  return (
    <DesktopShell
      xrayOpen={xrayOpen}
      onToggleXRay={toggleXRay}
      onReset={reset}
    />
  );
}
