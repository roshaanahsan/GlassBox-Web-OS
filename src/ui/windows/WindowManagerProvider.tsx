import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";

import {
  WindowActionsContext,
  WindowStateContext,
  type CloseProcessHook,
  type WindowActions,
} from "./window-context";
import {
  createWindowManagerState,
  windowManagerReducer,
  type FileOpenRequest,
  type OpenWindowInput,
  type WindowManagerState,
} from "./window-state";

export interface WindowManagerProviderProps {
  children: ReactNode;
  /** Test and session-restore fixture; production opens windows via actions. */
  initialWindows?: readonly OpenWindowInput[] | undefined;
  /** Optional process-close hook. Returning false keeps the window open. */
  onCloseProcess?: CloseProcessHook | undefined;
}

function initWindowState(
  initialWindows: readonly OpenWindowInput[],
): WindowManagerState {
  return initialWindows.reduce(
    (state, input) =>
      windowManagerReducer(state, { type: "open", window: input }),
    createWindowManagerState(),
  );
}

/**
 * Owns window geometry, focus, z-index, and close confirmation for one
 * desktop session — ARCHITECTURE.md §7.2.
 *
 * Split state and action contexts keep action-only controls (taskbar, future
 * launcher) from re-rendering on every pointer move. The action object is
 * stable because it reads the latest state through a ref.
 */
export function WindowManagerProvider({
  children,
  initialWindows = [],
  onCloseProcess,
}: WindowManagerProviderProps) {
  const [state, dispatch] = useReducer(
    windowManagerReducer,
    initialWindows,
    initWindowState,
  );
  const stateRef = useRef(state);
  const closeProcessRef = useRef(onCloseProcess);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    closeProcessRef.current = onCloseProcess;
  }, [onCloseProcess]);

  const openWindow = useCallback((input: OpenWindowInput) => {
    dispatch({ type: "open", window: input });
  }, []);

  const focusWindow = useCallback((id: string) => {
    dispatch({ type: "focus", id });
  }, []);

  const moveWindow = useCallback((id: string, x: number, y: number) => {
    dispatch({ type: "move", id, x, y });
  }, []);

  const resizeWindow = useCallback(
    (id: string, width: number, height: number) => {
      dispatch({ type: "resize", id, width, height });
    },
    [],
  );

  const minimizeWindow = useCallback((id: string) => {
    dispatch({ type: "minimize", id });
  }, []);

  const restoreWindow = useCallback((id: string) => {
    dispatch({ type: "restore", id });
  }, []);

  const toggleMaximizeWindow = useCallback((id: string) => {
    dispatch({ type: "toggle-maximize", id });
  }, []);

  const requestCloseWindow = useCallback((id: string) => {
    dispatch({ type: "request-close", id });
  }, []);

  const cancelCloseWindow = useCallback(() => {
    dispatch({ type: "cancel-close" });
  }, []);

  const confirmCloseWindow = useCallback((id: string) => {
    const target = stateRef.current.windows.find((window) => window.id === id);

    if (target === undefined) {
      return;
    }

    const closeProcess = closeProcessRef.current;

    if (closeProcess !== undefined && !closeProcess(target)) {
      // The caller surfaces the syscall error; the window stays open and the
      // confirmation closes so the desktop is never trapped behind it.
      dispatch({ type: "cancel-close" });
      return;
    }

    dispatch({ type: "close", id });
  }, []);

  const closeWindow = useCallback((id: string) => {
    dispatch({ type: "close", id });
  }, []);

  const terminateWindow = useCallback((id: string, reason: string) => {
    dispatch({ type: "terminate", id, reason });
  }, []);

  const terminateProcess = useCallback((pid: number, reason: string) => {
    dispatch({ type: "terminate-pid", pid, reason });
  }, []);

  const setFileRequest = useCallback(
    (id: string, fileRequest: FileOpenRequest) => {
      dispatch({ type: "set-file-request", id, fileRequest });
    },
    [],
  );

  const setBounds = useCallback((bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => {
    dispatch({ type: "set-bounds", bounds });
  }, []);

  const resetWindows = useCallback(() => {
    dispatch({ type: "reset" });
  }, []);

  const actions = useMemo<WindowActions>(
    () => ({
      openWindow,
      focusWindow,
      moveWindow,
      resizeWindow,
      minimizeWindow,
      restoreWindow,
      toggleMaximizeWindow,
      requestCloseWindow,
      cancelCloseWindow,
      confirmCloseWindow,
      closeWindow,
      terminateWindow,
      terminateProcess,
      setFileRequest,
      setBounds,
      resetWindows,
    }),
    [
      cancelCloseWindow,
      closeWindow,
      confirmCloseWindow,
      focusWindow,
      minimizeWindow,
      moveWindow,
      openWindow,
      requestCloseWindow,
      resetWindows,
      resizeWindow,
      restoreWindow,
      setBounds,
      setFileRequest,
      terminateProcess,
      terminateWindow,
      toggleMaximizeWindow,
    ],
  );

  return (
    <WindowStateContext.Provider value={state}>
      <WindowActionsContext.Provider value={actions}>
        {children}
      </WindowActionsContext.Provider>
    </WindowStateContext.Provider>
  );
}
