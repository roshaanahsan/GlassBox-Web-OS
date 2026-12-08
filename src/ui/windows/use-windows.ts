import { useContext } from "react";

import {
  WindowActionsContext,
  WindowStateContext,
  type WindowActions,
} from "./window-context";
import type {
  WindowManagerState,
  WindowRecord,
} from "./window-state";

function useWindowStateContext(): WindowManagerState {
  const state = useContext(WindowStateContext);

  if (state === null) {
    throw new Error("Window hooks must be used inside <WindowManagerProvider>.");
  }

  return state;
}

/** Full window state. Prefer the narrower hooks where possible. */
export function useWindowManager(): WindowManagerState {
  return useWindowStateContext();
}

export function useWindows(): readonly WindowRecord[] {
  return useWindowStateContext().windows;
}

export function useWindowBounds() {
  return useWindowStateContext().bounds;
}

/** Stable action object; subscribers do not re-render on pointer moves. */
export function useWindowActions(): WindowActions {
  const actions = useContext(WindowActionsContext);

  if (actions === null) {
    throw new Error("Window hooks must be used inside <WindowManagerProvider>.");
  }

  return actions;
}
