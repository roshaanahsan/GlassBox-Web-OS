import type { AppKind, Pid, SpawnResult } from "../../shared/contracts";
import {
  findLiveWindowByApp,
  type FileOpenRequest,
  type OpenWindowInput,
  type WindowRecord,
} from "../windows/window-state";

/**
 * Launch planning and spawn arbitration — F-005/F-025.
 *
 * A running app is focused (or restored when minimised) instead of spawning a
 * duplicate process. A terminated window is not running, so the app may be
 * launched again. Pending launches close the gap between a click and the first
 * render that contains the new window, so rapid clicks spawn one process only.
 */
export type LaunchPlan =
  | { type: "focus"; windowId: string; minimized: boolean }
  | { type: "spawn" };

export function planLaunch(
  windows: readonly WindowRecord[],
  appKind: AppKind,
): LaunchPlan {
  const existing = findLiveWindowByApp(windows, appKind);

  if (existing === null) {
    return { type: "spawn" };
  }

  return {
    type: "focus",
    windowId: existing.id,
    minimized: existing.minimized,
  };
}

export interface LaunchDependencies {
  spawnApp(kind: AppKind): SpawnResult;
  openWindow(input: OpenWindowInput): void;
}

/**
 * Spawn first, open second. A failed spawn returns its error and creates no
 * window, so the taskbar alert is the only visible effect.
 */
export function spawnAndOpen(
  kind: AppKind,
  fileRequest: FileOpenRequest | undefined,
  dependencies: LaunchDependencies,
): SpawnResult {
  const result = dependencies.spawnApp(kind);

  if (!result.ok) {
    return result;
  }

  dependencies.openWindow(
    fileRequest === undefined
      ? { appKind: kind, pid: result.pid }
      : { appKind: kind, pid: result.pid, fileRequest },
  );

  return result;
}

/** App kinds with a launch in flight, mapped to their PID once known. */
export type PendingLaunches = ReadonlyMap<AppKind, Pid | null>;

export interface LaunchAttempt {
  pending: PendingLaunches;
  started: boolean;
}

export function beginLaunch(
  pending: PendingLaunches,
  appKind: AppKind,
): LaunchAttempt {
  if (pending.has(appKind)) {
    return { pending, started: false };
  }

  const next = new Map(pending);
  next.set(appKind, null);

  return { pending: next, started: true };
}

export function recordLaunch(
  pending: PendingLaunches,
  appKind: AppKind,
  pid: Pid,
): PendingLaunches {
  const next = new Map(pending);
  next.set(appKind, pid);
  return next;
}

export function abandonLaunch(
  pending: PendingLaunches,
  appKind: AppKind,
): PendingLaunches {
  if (!pending.has(appKind)) {
    return pending;
  }

  const next = new Map(pending);
  next.delete(appKind);
  return next;
}

/**
 * Clear pending launches once their window record exists, including a window
 * that was already terminated, so the app can be launched again.
 */
export function settleLaunches(
  pending: PendingLaunches,
  windows: readonly WindowRecord[],
): PendingLaunches {
  if (pending.size === 0) {
    return pending;
  }

  let next: Map<AppKind, Pid | null> | null = null;

  for (const [appKind, pid] of pending) {
    const settled =
      pid === null
        ? windows.some(
            (window) =>
              window.appKind === appKind && window.status === "running",
          )
        : windows.some((window) => window.pid === pid);

    if (!settled) {
      continue;
    }

    if (next === null) {
      next = new Map(pending);
    }

    next.delete(appKind);
  }

  return next ?? pending;
}
