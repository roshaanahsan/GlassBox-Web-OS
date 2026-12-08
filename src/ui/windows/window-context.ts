import { createContext } from "react";

import type { Pid } from "../../shared/contracts";
import type {
  FileOpenRequest,
  OpenWindowInput,
  WindowBounds,
  WindowManagerState,
  WindowRecord,
} from "./window-state";

/**
 * Window manager actions — UI-only, no kernel imports.
 *
 * `confirmCloseWindow` asks the optional process-close hook before removing a
 * window. U-019 wires that hook to `client.closeApp(pid)`; until then the
 * window layer can be exercised with the reducer and static fixtures.
 */
export interface WindowActions {
  openWindow(input: OpenWindowInput): void;
  focusWindow(id: string): void;
  moveWindow(id: string, x: number, y: number): void;
  resizeWindow(id: string, width: number, height: number): void;
  minimizeWindow(id: string): void;
  restoreWindow(id: string): void;
  toggleMaximizeWindow(id: string): void;
  requestCloseWindow(id: string): void;
  cancelCloseWindow(): void;
  confirmCloseWindow(id: string): void;
  closeWindow(id: string): void;
  terminateWindow(id: string, reason: string): void;
  terminateProcess(pid: Pid, reason: string): void;
  setFileRequest(id: string, fileRequest: FileOpenRequest): void;
  setBounds(bounds: WindowBounds): void;
  resetWindows(): void;
}

export type CloseProcessHook = (window: WindowRecord) => boolean;

export const WindowStateContext = createContext<WindowManagerState | null>(null);
export const WindowActionsContext = createContext<WindowActions | null>(null);

export type {
  FileOpenRequest,
  OpenWindowInput,
  WindowBounds,
  WindowManagerState,
  WindowRecord,
} from "./window-state";
