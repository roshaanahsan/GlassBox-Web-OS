import { memo, useCallback, useEffect, useRef, useState } from "react";

import styles from "./styles/app-shell.module.css";
import type { RuntimeFactory } from "./runtime/kernel-provider";
import { KernelProvider } from "./runtime/kernel-provider";
import { useEvents, useKernelActions, useSnapshot } from "./runtime/use-kernel";
import type { AppKind, Pid } from "./shared/contracts";
import { Wallpaper } from "./ui/artwork/Wallpaper";
import { useMediaQuery } from "./ui/components/use-media-query";
import { BootScreen } from "./ui/desktop/BootScreen";
import { Desktop } from "./ui/desktop/Desktop";
import { Dock } from "./ui/desktop/Dock";
import { Guide } from "./ui/desktop/Guide";
import { MenuBar, type MenuBarProps } from "./ui/desktop/MenuBar";
import { PowerDialog } from "./ui/desktop/PowerDialog";
import { ShutdownScreen } from "./ui/desktop/ShutdownScreen";
import {
  abandonLaunch,
  beginLaunch,
  planLaunch,
  recordLaunch,
  settleLaunches,
  spawnAndOpen,
  type PendingLaunches,
} from "./ui/desktop/launch-app";
import { useShortcuts, type ShortcutHandlers } from "./ui/desktop/use-shortcuts";
import { useTheme } from "./ui/theme/use-theme";
import { cpuOccupant } from "./ui/cpu-occupant";
import { WindowManager } from "./ui/windows/WindowManager";
import { WindowManagerProvider } from "./ui/windows/WindowManagerProvider";
import { OpenFileContext } from "./ui/windows/open-file-context";
import { useProcessLifecycle } from "./ui/windows/use-process-lifecycle";
import { useWindowActions, useWindowManager } from "./ui/windows/use-windows";
import type { OpenWindowInput, WindowRecord } from "./ui/windows/window-state";
import { XRayPanel } from "./ui/xray/XRayPanel";

export interface DesktopShellProps {
  /** Stable runtime factory; production supplies the real kernel facade. */
  createRuntime: RuntimeFactory;
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
  onShutDown: () => void;
  /** Test and session-restore fixture; production opens windows via actions. */
  initialWindows?: readonly OpenWindowInput[] | undefined;
}

interface DesktopShellLayoutProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
  onShutDown: () => void;
  processError: string | null;
  onDismissProcessError: () => void;
}

/** Matches the drawer breakpoint in `app-shell.module.css`. */
const DRAWER_QUERY = "(max-width: 1024px)";

/**
 * The three pieces below subscribe to the kernel on their own. The layout does
 * not, so a tick re-renders only what displays kernel state and never the
 * dock, the window frames, or the wallpaper.
 */
function KernelBridge({
  onToggleXRay,
  onOpenGuide,
}: Pick<ShortcutHandlers, "onToggleXRay" | "onOpenGuide">) {
  const { kernel, paused } = useSnapshot();
  const { pause, resume, step } = useKernelActions();

  useProcessLifecycle(kernel.processes, useEvents());
  useShortcuts({
    onTogglePause: paused ? resume : pause,
    onStep: step,
    onToggleXRay,
    onOpenGuide,
  });

  return null;
}

type LiveMenuBarProps = Omit<MenuBarProps, "tick" | "runningName" | "paused">;

function LiveMenuBar(props: LiveMenuBarProps) {
  const { kernel, paused } = useSnapshot();
  const occupant = cpuOccupant(kernel);
  const running = kernel.processes.find((process) => process.pid === occupant);

  return (
    <MenuBar {...props} tick={kernel.tick} paused={paused} runningName={running?.name ?? null} />
  );
}

interface LiveXRayProps {
  onClose: () => void;
  modal: boolean;
  onSelectProcess: (pid: Pid) => void;
}

const LiveXRay = memo(function LiveXRay({ onClose, modal, onSelectProcess }: LiveXRayProps) {
  return (
    <XRayPanel
      snapshot={useSnapshot()}
      events={useEvents()}
      actions={useKernelActions()}
      onClose={onClose}
      modal={modal}
      onSelectProcess={onSelectProcess}
    />
  );
});

function DesktopShellLayout({
  xrayOpen,
  onToggleXRay,
  onReset,
  onShutDown,
  processError,
  onDismissProcessError,
}: DesktopShellLayoutProps) {
  const { windows, focusedId } = useWindowManager();
  const windowActions = useWindowActions();
  const kernelActions = useKernelActions();
  const { theme, toggleTheme } = useTheme();
  const drawer = useMediaQuery(DRAWER_QUERY);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [powerOpen, setPowerOpen] = useState(false);
  const fileRequestTokenRef = useRef(1);
  const pendingLaunchesRef = useRef<PendingLaunches>(new Map());

  useEffect(() => {
    const settled = settleLaunches(pendingLaunchesRef.current, windows);

    if (settled !== pendingLaunchesRef.current) {
      pendingLaunchesRef.current = settled;
    }
  }, [windows]);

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

      const attempt = beginLaunch(pendingLaunchesRef.current, kind);

      if (!attempt.started) {
        return;
      }

      pendingLaunchesRef.current = attempt.pending;

      const result = spawnAndOpen(kind, fileRequest, {
        spawnApp: kernelActions.spawnApp,
        openWindow: windowActions.openWindow,
      });

      if (!result.ok) {
        pendingLaunchesRef.current = abandonLaunch(pendingLaunchesRef.current, kind);
        setLaunchError(result.error.message);
        return;
      }

      pendingLaunchesRef.current = recordLaunch(pendingLaunchesRef.current, kind, result.pid);
      setLaunchError(null);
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
    windowActions.resetWindows();
    kernelActions.reset();
    onReset();
  }, [kernelActions, onReset, windowActions]);

  const focusProcessWindow = useCallback(
    (pid: Pid) => {
      const target = windows.find((window) => window.pid === pid && window.status === "running");

      if (target === undefined) {
        return;
      }

      if (target.minimized) {
        windowActions.restoreWindow(target.id);
      } else {
        windowActions.focusWindow(target.id);
      }
    },
    [windowActions, windows],
  );

  const openGuide = useCallback(() => setGuideOpen(true), []);
  const closeGuide = useCallback(() => setGuideOpen(false), []);
  const openPower = useCallback(() => setPowerOpen(true), []);
  const closePower = useCallback(() => setPowerOpen(false), []);
  const errorMessage = launchError ?? processError;
  const dismissError = useCallback(() => {
    setLaunchError(null);
    onDismissProcessError();
  }, [onDismissProcessError]);

  const activeTitle =
    windows.find((window) => window.id === focusedId && !window.minimized)?.title ?? null;

  return (
    <div className={styles.shell} data-xray-open={xrayOpen ? "true" : "false"}>
      <Wallpaper held={windows.some((window) => !window.minimized)} />
      <KernelBridge onToggleXRay={onToggleXRay} onOpenGuide={openGuide} />
      <div className={styles.menuSlot}>
        <LiveMenuBar
          activeTitle={activeTitle}
          theme={theme}
          xrayOpen={xrayOpen}
          onToggleTheme={toggleTheme}
          onToggleXRay={onToggleXRay}
          onOpenGuide={openGuide}
          onReset={resetSimulation}
          onOpenPower={openPower}
        />
      </div>
      <div className={styles.desktopSlot}>
        <Desktop
          hasWindows={windows.length > 0}
          onOpenGuide={openGuide}
          dock={
            <Dock
              onLaunch={launch}
              launchError={errorMessage}
              onDismissLaunchError={dismissError}
            />
          }
        >
          <OpenFileContext.Provider value={openFileInNotepad}>
            <WindowManager />
          </OpenFileContext.Provider>
        </Desktop>
      </div>
      {drawer && xrayOpen ? (
        <button
          type="button"
          className={styles.backdrop}
          aria-label="Close X-Ray panel"
          tabIndex={-1}
          onClick={onToggleXRay}
        />
      ) : null}
      {xrayOpen ? (
        <div className={styles.xraySlot} data-drawer={drawer ? "true" : "false"}>
          <LiveXRay onClose={onToggleXRay} modal={drawer} onSelectProcess={focusProcessWindow} />
        </div>
      ) : null}
      {guideOpen ? <Guide onClose={closeGuide} /> : null}
      {powerOpen ? (
        <PowerDialog onCancel={closePower} onRestart={resetSimulation} onShutDown={onShutDown} />
      ) : null}
    </div>
  );
}

interface DesktopSessionProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
  onReset: () => void;
  onShutDown: () => void;
  initialWindows?: readonly OpenWindowInput[] | undefined;
}

/**
 * Process-close bridge between the window layer and the kernel client.
 *
 * Keeping it here means `WindowManagerProvider` never imports runtime code:
 * the hook returns true only when `closeApp` succeeds, so a failed kill keeps
 * the window and surfaces the syscall message in the taskbar alert.
 */
function DesktopSession({
  xrayOpen,
  onToggleXRay,
  onReset,
  onShutDown,
  initialWindows,
}: DesktopSessionProps) {
  const kernelActions = useKernelActions();
  const [processError, setProcessError] = useState<string | null>(null);
  const dismissProcessError = useCallback(() => {
    setProcessError(null);
  }, []);

  const closeProcess = useCallback(
    (window: WindowRecord): boolean => {
      const result = kernelActions.closeApp(window.pid);

      if (!result.ok) {
        setProcessError(result.error.message);
        return false;
      }

      setProcessError(null);
      return true;
    },
    [kernelActions],
  );

  return (
    <WindowManagerProvider initialWindows={initialWindows} onCloseProcess={closeProcess}>
      <DesktopShellLayout
        xrayOpen={xrayOpen}
        onToggleXRay={onToggleXRay}
        onReset={onReset}
        onShutDown={onShutDown}
        processError={processError}
        onDismissProcessError={dismissProcessError}
      />
    </WindowManagerProvider>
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
  onShutDown,
  initialWindows,
}: DesktopShellProps) {
  return (
    <KernelProvider createRuntime={createRuntime}>
      <DesktopSession
        xrayOpen={xrayOpen}
        onToggleXRay={onToggleXRay}
        onReset={onReset}
        onShutDown={onShutDown}
        initialWindows={initialWindows}
      />
    </KernelProvider>
  );
}

type ShellPhase = "booting" | "desktop" | "off";

/** Below the drawer width the panel would cover the desktop, so it starts closed. */
function panelFits(): boolean {
  return typeof window === "undefined" || !window.matchMedia(DRAWER_QUERY).matches;
}

export interface AppProps {
  /** Composition-root factory supplied by `main.tsx`. */
  createRuntime: RuntimeFactory;
}

export default function App({ createRuntime }: AppProps) {
  const [phase, setPhase] = useState<ShellPhase>("booting");
  const [xrayOpen, setXrayOpen] = useState(panelFits);

  const completeBoot = useCallback(() => {
    setPhase("desktop");
  }, []);

  const reset = useCallback(() => {
    setPhase("booting");
    setXrayOpen(panelFits());
  }, []);

  const shutDown = useCallback(() => {
    setPhase("off");
  }, []);

  const toggleXRay = useCallback(() => {
    setXrayOpen((open) => !open);
  }, []);

  if (phase === "booting") {
    return <BootScreen onComplete={completeBoot} />;
  }

  if (phase === "off") {
    return <ShutdownScreen onPowerOn={reset} />;
  }

  return (
    <DesktopShell
      createRuntime={createRuntime}
      xrayOpen={xrayOpen}
      onToggleXRay={toggleXRay}
      onReset={reset}
      onShutDown={shutDown}
    />
  );
}
