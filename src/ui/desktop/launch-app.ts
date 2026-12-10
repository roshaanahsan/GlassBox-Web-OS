import type { AppKind } from "../../shared/contracts";
import {
  findLiveWindowByApp,
  type WindowRecord,
} from "../windows/window-state";

/**
 * Decide what a launcher click should do — F-005.
 *
 * A running app is focused (or restored when minimised) instead of spawning a
 * duplicate process. A terminated window is not running, so the app may be
 * launched again.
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
