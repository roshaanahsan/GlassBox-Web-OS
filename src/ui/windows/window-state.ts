import type { AppKind, Pid } from "../../shared/contracts";

/**
 * Window state is UI state — ARCHITECTURE.md §7.2.
 *
 * Geometry, focus, z-index, minimised/maximised flags, and terminated
 * overlays live here. The PCB never stores window geometry.
 */

export const WINDOW_MIN_WIDTH = 320;
export const WINDOW_MIN_HEIGHT = 200;
export const WINDOW_CASCADE_OFFSET = 28;
export const WINDOW_WORKSPACE_MARGIN = 24;

export const EMPTY_WINDOW_BOUNDS: WindowBounds = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
};

export const APP_TITLES: Readonly<Record<AppKind, string>> = {
  terminal: "Terminal",
  notepad: "Notepad",
  calculator: "Calculator",
  files: "File Explorer",
  "task-manager": "Task Manager",
};

export const APP_DESCRIPTIONS: Readonly<Record<AppKind, string>> = {
  terminal: "Run ps, kill, ls and cat as system calls",
  notepad: "Edit files stored in the kernel",
  calculator: "A light process to watch being scheduled",
  files: "Browse folders and open text files",
  "task-manager": "See every process and end one",
};

interface WindowPlacement {
  width: number;
  height: number;
  /** Share of the free space left and above the window, 0 to 1. */
  anchorX: number;
  anchorY: number;
}

/**
 * Each app opens at the size its content needs and in its own part of the
 * workspace, so the full five-app demo is readable without dragging anything.
 */
export const APP_PLACEMENT: Readonly<Record<AppKind, WindowPlacement>> = {
  terminal: { width: 600, height: 380, anchorX: 0.03, anchorY: 0.05 },
  notepad: { width: 540, height: 400, anchorX: 0.94, anchorY: 0.1 },
  calculator: { width: 320, height: 480, anchorX: 0.97, anchorY: 0.9 },
  files: { width: 620, height: 400, anchorX: 0.08, anchorY: 0.93 },
  "task-manager": { width: 720, height: 400, anchorX: 0.5, anchorY: 0.5 },
};

/** Launcher order matches the five MVP apps in `FEATURES.md`. */
export const APP_LAUNCH_ORDER: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

/** The running window for an app, if one exists, so the launcher can reuse it. */
export function findLiveWindowByApp(
  windows: readonly WindowRecord[],
  appKind: AppKind,
): WindowRecord | null {
  return (
    windows.find((window) => window.appKind === appKind && window.status === "running") ?? null
  );
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WindowStatus = "running" | "terminated";

export interface FileOpenRequest {
  path: string;
  token: number;
}

export interface WindowRecord {
  id: string;
  appKind: AppKind;
  pid: Pid;
  title: string;
  geometry: WindowGeometry;
  zIndex: number;
  minimized: boolean;
  maximized: boolean;
  status: WindowStatus;
  terminatedReason: string | null;
  fileRequest?: FileOpenRequest | undefined;
  /** True while the window still sits where the default layout put it. */
  autoPlaced?: boolean;
}

export interface WindowManagerState {
  windows: WindowRecord[];
  focusedId: string | null;
  closeConfirmId: string | null;
  bounds: WindowBounds;
  nextZIndex: number;
  nextWindowNumber: number;
}

export interface OpenWindowInput {
  appKind: AppKind;
  pid: Pid;
  title?: string;
  geometry?: WindowGeometry;
  fileRequest?: FileOpenRequest | undefined;
}

export type WindowAction =
  | { type: "open"; window: OpenWindowInput }
  | { type: "focus"; id: string }
  | { type: "move"; id: string; x: number; y: number }
  | { type: "resize"; id: string; width: number; height: number }
  | { type: "minimize"; id: string }
  | { type: "restore"; id: string }
  | { type: "toggle-maximize"; id: string }
  | { type: "request-close"; id: string }
  | { type: "cancel-close" }
  | { type: "close"; id: string }
  | { type: "terminate"; id: string; reason: string }
  | { type: "terminate-pid"; pid: Pid; reason: string }
  | { type: "set-file-request"; id: string; fileRequest: FileOpenRequest }
  | { type: "set-bounds"; bounds: WindowBounds }
  | { type: "reset" };

export function createWindowManagerState(
  bounds: WindowBounds = EMPTY_WINDOW_BOUNDS,
): WindowManagerState {
  return {
    windows: [],
    focusedId: null,
    closeConfirmId: null,
    bounds,
    nextZIndex: 1,
    nextWindowNumber: 1,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Clamp a window fully inside the workspace while preserving its size. */
export function clampWindowGeometry(
  geometry: WindowGeometry,
  bounds: WindowBounds,
): WindowGeometry {
  if (bounds.width <= 0 || bounds.height <= 0) {
    return geometry;
  }

  const maxWidth = Math.max(1, bounds.width);
  const maxHeight = Math.max(1, bounds.height);
  const width = clamp(geometry.width, Math.min(WINDOW_MIN_WIDTH, maxWidth), maxWidth);
  const height = clamp(geometry.height, Math.min(WINDOW_MIN_HEIGHT, maxHeight), maxHeight);

  return {
    x: clamp(geometry.x, bounds.x, bounds.x + maxWidth - width),
    y: clamp(geometry.y, bounds.y, bounds.y + maxHeight - height),
    width,
    height,
  };
}

export function clampWindowPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  bounds: WindowBounds,
): { x: number; y: number } {
  const geometry = clampWindowGeometry({ x, y, width, height }, bounds);
  return { x: geometry.x, y: geometry.y };
}

/**
 * `stacked` counts windows of the same app that are already open, so a
 * relaunch never lands exactly on top of its terminated predecessor.
 */
export function defaultWindowGeometry(
  appKind: AppKind,
  bounds: WindowBounds,
  stacked = 0,
): WindowGeometry {
  const placement = APP_PLACEMENT[appKind];
  const compact = bounds.width > 0 && bounds.width < 640;
  const margin = compact ? 6 : WINDOW_WORKSPACE_MARGIN;
  const offset = (stacked % 6) * WINDOW_CASCADE_OFFSET;

  if (bounds.width <= 0 || bounds.height <= 0) {
    return {
      x: bounds.x + margin + offset,
      y: bounds.y + margin + offset,
      width: placement.width,
      height: placement.height,
    };
  }

  const width = Math.min(placement.width, Math.max(1, bounds.width - margin * 2));
  const height = Math.min(placement.height, Math.max(1, bounds.height - margin * 2));

  return clampWindowGeometry(
    {
      x: Math.round(bounds.x + (bounds.width - width) * placement.anchorX) + offset,
      y: Math.round(bounds.y + (bounds.height - height) * placement.anchorY) + offset,
      width,
      height,
    },
    bounds,
  );
}

function sameBounds(a: WindowBounds, b: WindowBounds): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function topmostVisibleId(windows: readonly WindowRecord[]): string | null {
  let topmost: WindowRecord | null = null;

  for (const window of windows) {
    if (window.minimized) {
      continue;
    }

    if (topmost === null || window.zIndex > topmost.zIndex) {
      topmost = window;
    }
  }

  return topmost?.id ?? null;
}

function focusWindow(state: WindowManagerState, id: string): WindowManagerState {
  const target = state.windows.find((window) => window.id === id);

  if (target === undefined) {
    return state;
  }

  if (state.focusedId === id && target.zIndex === state.nextZIndex - 1) {
    return state;
  }

  const zIndex = state.nextZIndex;

  return {
    ...state,
    windows: state.windows.map((window) => (window.id === id ? { ...window, zIndex } : window)),
    focusedId: id,
    nextZIndex: zIndex + 1,
  };
}

function replaceWindow(
  state: WindowManagerState,
  id: string,
  update: (window: WindowRecord) => WindowRecord,
): WindowManagerState {
  let changed = false;

  const windows = state.windows.map((window) => {
    if (window.id !== id) {
      return window;
    }

    changed = true;
    return update(window);
  });

  return changed ? { ...state, windows } : state;
}

export function windowManagerReducer(
  state: WindowManagerState,
  action: WindowAction,
): WindowManagerState {
  switch (action.type) {
    case "open": {
      const existing = state.windows.find((window) => window.pid === action.window.pid);

      if (existing !== undefined) {
        return focusWindow(state, existing.id);
      }

      const id = `window-${state.nextWindowNumber}`;
      const geometry =
        action.window.geometry !== undefined
          ? clampWindowGeometry(action.window.geometry, state.bounds)
          : defaultWindowGeometry(
              action.window.appKind,
              state.bounds,
              state.windows.filter((window) => window.appKind === action.window.appKind).length,
            );
      const zIndex = state.nextZIndex;
      const window: WindowRecord = {
        id,
        appKind: action.window.appKind,
        pid: action.window.pid,
        title: action.window.title ?? APP_TITLES[action.window.appKind],
        geometry,
        zIndex,
        minimized: false,
        maximized: false,
        status: "running",
        terminatedReason: null,
        fileRequest: action.window.fileRequest,
        autoPlaced: action.window.geometry === undefined,
      };

      return {
        ...state,
        windows: [...state.windows, window],
        focusedId: id,
        closeConfirmId: null,
        nextZIndex: zIndex + 1,
        nextWindowNumber: state.nextWindowNumber + 1,
      };
    }

    case "focus":
      return focusWindow(state, action.id);

    case "move": {
      const target = state.windows.find((window) => window.id === action.id);

      if (target === undefined || target.maximized) {
        return state;
      }

      const geometry = clampWindowGeometry(
        { ...target.geometry, x: action.x, y: action.y },
        state.bounds,
      );

      if (
        geometry.x === target.geometry.x &&
        geometry.y === target.geometry.y &&
        geometry.width === target.geometry.width &&
        geometry.height === target.geometry.height
      ) {
        return state;
      }

      return replaceWindow(state, action.id, (window) => ({
        ...window,
        geometry,
      }));
    }

    case "resize": {
      const target = state.windows.find((window) => window.id === action.id);

      if (target === undefined || target.maximized) {
        return state;
      }

      const geometry = clampWindowGeometry(
        { ...target.geometry, width: action.width, height: action.height },
        state.bounds,
      );

      if (geometry.width === target.geometry.width && geometry.height === target.geometry.height) {
        return state;
      }

      return replaceWindow(state, action.id, (window) => ({
        ...window,
        geometry,
      }));
    }

    case "minimize": {
      const target = state.windows.find((window) => window.id === action.id);

      if (target === undefined || target.minimized) {
        return state;
      }

      const windows = state.windows.map((window) =>
        window.id === action.id ? { ...window, minimized: true } : window,
      );
      const focusedId = state.focusedId === action.id ? topmostVisibleId(windows) : state.focusedId;

      return {
        ...state,
        windows,
        focusedId,
        closeConfirmId: state.closeConfirmId === action.id ? null : state.closeConfirmId,
      };
    }

    case "restore": {
      const target = state.windows.find((window) => window.id === action.id);

      if (target === undefined) {
        return state;
      }

      const nextState = replaceWindow(state, action.id, (window) => ({
        ...window,
        minimized: false,
      }));

      return focusWindow(nextState, action.id);
    }

    case "toggle-maximize": {
      const target = state.windows.find((window) => window.id === action.id);

      if (target === undefined) {
        return state;
      }

      // Geometry is intentionally untouched. Maximised rendering uses the
      // workspace bounds, so restoring returns to the previous geometry.
      const nextState = replaceWindow(state, action.id, (window) => ({
        ...window,
        maximized: !window.maximized,
        minimized: false,
      }));

      return focusWindow(
        {
          ...nextState,
          closeConfirmId: nextState.closeConfirmId === action.id ? null : nextState.closeConfirmId,
        },
        action.id,
      );
    }

    case "request-close": {
      const target = state.windows.find((window) => window.id === action.id);

      if (target === undefined || target.status === "terminated") {
        return state;
      }

      return {
        ...focusWindow(state, action.id),
        closeConfirmId: action.id,
      };
    }

    case "cancel-close":
      return state.closeConfirmId === null ? state : { ...state, closeConfirmId: null };

    case "close": {
      if (!state.windows.some((window) => window.id === action.id)) {
        return state;
      }

      const windows = state.windows.filter((window) => window.id !== action.id);

      return {
        ...state,
        windows,
        focusedId: state.focusedId === action.id ? topmostVisibleId(windows) : state.focusedId,
        closeConfirmId: state.closeConfirmId === action.id ? null : state.closeConfirmId,
      };
    }

    case "terminate": {
      const target = state.windows.find((window) => window.id === action.id);

      if (target === undefined || target.status === "terminated") {
        return state;
      }

      const nextState = replaceWindow(state, action.id, (window) => ({
        ...window,
        status: "terminated",
        terminatedReason: action.reason,
        minimized: false,
      }));

      return focusWindow({ ...nextState, closeConfirmId: null }, action.id);
    }

    case "terminate-pid": {
      let targetId: string | null = null;
      const windows = state.windows.map((window) => {
        if (window.pid !== action.pid || window.status === "terminated") {
          return window;
        }

        targetId = window.id;
        return {
          ...window,
          status: "terminated" as const,
          terminatedReason: action.reason,
          minimized: false,
        };
      });

      if (targetId === null) {
        return state;
      }

      return focusWindow(
        {
          ...state,
          windows,
          closeConfirmId:
            state.closeConfirmId !== null &&
            windows.some(
              (window) => window.id === state.closeConfirmId && window.status === "terminated",
            )
              ? null
              : state.closeConfirmId,
        },
        targetId,
      );
    }

    case "set-file-request":
      return replaceWindow(state, action.id, (window) => ({
        ...window,
        fileRequest: action.fileRequest,
      }));

    case "set-bounds": {
      if (sameBounds(state.bounds, action.bounds)) {
        return state;
      }

      // Windows opened before the first measurement have no real position yet.
      const unmeasured = state.bounds.width <= 0 || state.bounds.height <= 0;
      let changed = false;
      const windows = state.windows.map((window) => {
        const geometry =
          unmeasured && window.autoPlaced === true
            ? defaultWindowGeometry(window.appKind, action.bounds)
            : clampWindowGeometry(window.geometry, action.bounds);

        if (
          geometry.x === window.geometry.x &&
          geometry.y === window.geometry.y &&
          geometry.width === window.geometry.width &&
          geometry.height === window.geometry.height
        ) {
          return window;
        }

        changed = true;
        return { ...window, geometry };
      });

      return changed
        ? { ...state, bounds: action.bounds, windows }
        : { ...state, bounds: action.bounds };
    }

    case "reset":
      return createWindowManagerState(state.bounds);
  }
}
