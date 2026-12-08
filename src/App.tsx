import { useCallback, useState } from "react";

import styles from "./styles/app-shell.module.css";
import { BootScreen } from "./ui/desktop/BootScreen";
import { Desktop } from "./ui/desktop/Desktop";
import { WindowManager } from "./ui/windows/WindowManager";
import { WindowManagerProvider } from "./ui/windows/WindowManagerProvider";
import { WindowTaskList } from "./ui/windows/WindowTaskList";
import { useWindows } from "./ui/windows/use-windows";
import type { OpenWindowInput } from "./ui/windows/window-state";
import { XRayPlaceholder } from "./ui/xray/XRayPlaceholder";

export interface DesktopShellProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
  /** Test and session-restore fixture; production opens windows via actions. */
  initialWindows?: readonly OpenWindowInput[] | undefined;
}

interface DesktopShellLayoutProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
}

function DesktopShellLayout({
  xrayOpen,
  onToggleXRay,
  onReset,
}: DesktopShellLayoutProps) {
  const windows = useWindows();

  return (
    <div className={styles.shell} data-xray-open={xrayOpen ? "true" : "false"}>
      <div className={styles.desktopSlot}>
        <Desktop
          xrayOpen={xrayOpen}
          onToggleXRay={onToggleXRay}
          onReset={onReset}
          hasWindows={windows.length > 0}
          taskbarCenter={<WindowTaskList />}
        >
          <WindowManager />
        </Desktop>
      </div>
      {xrayOpen ? (
        <div className={styles.xraySlot}>
          <XRayPlaceholder onClose={onToggleXRay} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Desktop and X-Ray composition. Kept separate from the boot state machine so
 * both regions render in one commit under a fixed grid.
 *
 * The window provider sits inside the desktop phase: resetting to boot unmounts
 * it, which clears windows, focus, and z-index for a clean replay.
 */
export function DesktopShell({
  xrayOpen,
  onToggleXRay,
  onReset,
  initialWindows,
}: DesktopShellProps) {
  return (
    <WindowManagerProvider initialWindows={initialWindows}>
      <DesktopShellLayout
        xrayOpen={xrayOpen}
        onToggleXRay={onToggleXRay}
        onReset={onReset}
      />
    </WindowManagerProvider>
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
