import { useCallback, useRef, useState } from "react";

import styles from "./styles/app-shell.module.css";
import type { RuntimeFactory } from "./runtime/kernel-provider";
import { KernelProvider } from "./runtime/kernel-provider";
import { useKernelActions, useSnapshot } from "./runtime/use-kernel";
import type { AppKind } from "./shared/contracts";
import { BootScreen } from "./ui/desktop/BootScreen";
import { Desktop } from "./ui/desktop/Desktop";
import { planLaunch } from "./ui/desktop/launch-app";
import { WindowManager } from "./ui/windows/WindowManager";
import { WindowManagerProvider } from "./ui/windows/WindowManagerProvider";
import { OpenFileContext } from "./ui/windows/open-file-context";
import { useWindowActions, useWindows } from "./ui/windows/use-windows";
import type { OpenWindowInput } from "./ui/windows/window-state";
import { XRayPlaceholder } from "./ui/xray/XRayPlaceholder";

export interface DesktopShellProps {
  /** Stable runtime factory; production supplies the real kernel facade. */
  createRuntime: RuntimeFactory;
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
  const windowActions = useWindowActions();
  const kernelActions = useKernelActions();
  const snapshot = useSnapshot();
  const [launchError, setLaunchError] = useState<string | null>(null);
  const fileRequestTokenRef = useRef(1);

  const launchAppWindow = useCallback(
    (kind: AppKind, fileRequest?: { path: string; token: number }) => {
      const plan = planLaunch(windows, kind);

      if (plan.type === "focus") {
        setLaunchError(null);

        if (plan.minimized) {
          windowActions.restoreWindow(plan.windowId);
        } else {
          windowActions.focusWindow(plan.windowId);
        }

        if (fileRequest !== undefined) {
          windowActions.setFileRequest(plan.windowId, fileRequest);
        }

        return;
      }

      const result = kernelActions.spawnApp(kind);

      if (!result.ok) {
        setLaunchError(result.error.message);
        return;
      }

      setLaunchError(null);
      windowActions.openWindow(
        fileRequest === undefined
          ? { appKind: kind, pid: result.pid }
          : { appKind: kind, pid: result.pid, fileRequest },
      );
    },
    [kernelActions, windowActions, windows],
  );

  const launch = useCallback(
    (kind: AppKind) => {
      launchAppWindow(kind);
    },
    [launchAppWindow],
  );

  const openFileInNotepad = useCallback(
    (path: string) => {
      const token = fileRequestTokenRef.current;
      fileRequestTokenRef.current += 1;
      launchAppWindow("notepad", { path, token });
    },
    [launchAppWindow],
  );

  const resetSimulation = useCallback(() => {
    setLaunchError(null);
    kernelActions.reset();
    onReset();
  }, [kernelActions, onReset]);

  return (
    <div className={styles.shell} data-xray-open={xrayOpen ? "true" : "false"}>
      <div className={styles.desktopSlot}>
        <Desktop
          xrayOpen={xrayOpen}
          onToggleXRay={onToggleXRay}
          onReset={resetSimulation}
          hasWindows={windows.length > 0}
          tick={snapshot.kernel.tick}
          onLaunch={launch}
          launchError={launchError}
          onDismissLaunchError={() => {
            setLaunchError(null);
          }}
        >
          <OpenFileContext.Provider value={openFileInNotepad}>
            <WindowManager />
          </OpenFileContext.Provider>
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
 * The kernel and window providers sit inside the desktop phase: resetting to
 * boot unmounts them, which stops the clock and clears windows, focus, and
 * z-index for a clean replay.
 */
export function DesktopShell({
  createRuntime,
  xrayOpen,
  onToggleXRay,
  onReset,
  initialWindows,
}: DesktopShellProps) {
  return (
    <KernelProvider createRuntime={createRuntime}>
      <WindowManagerProvider initialWindows={initialWindows}>
        <DesktopShellLayout
          xrayOpen={xrayOpen}
          onToggleXRay={onToggleXRay}
          onReset={onReset}
        />
      </WindowManagerProvider>
    </KernelProvider>
  );
}

type ShellPhase = "booting" | "desktop";

export interface AppProps {
  /** Composition-root factory supplied by `main.tsx`. */
  createRuntime: RuntimeFactory;
}

export default function App({ createRuntime }: AppProps) {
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
      createRuntime={createRuntime}
      xrayOpen={xrayOpen}
      onToggleXRay={toggleXRay}
      onReset={reset}
    />
  );
}
