import type { WindowRecord } from "./window-state";

/** Accessible name that states what clicking a taskbar button will do. */
export function taskButtonLabel(window: WindowRecord): string {
  if (window.status === "terminated") {
    return `Show terminated ${window.title}`;
  }

  if (window.minimized) {
    return `Restore ${window.title}`;
  }

  return `Focus ${window.title}`;
}
