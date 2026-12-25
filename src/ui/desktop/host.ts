/** What `desktop/preload.cjs` exposes when GlassBox runs as a Windows app. */
export interface DesktopHost {
  /** Closes the app. */
  powerOff: () => void;
}

declare global {
  interface Window {
    glassboxHost?: DesktopHost;
  }
}

/** The native window around GlassBox, or null in an ordinary browser tab. */
export function desktopHost(): DesktopHost | null {
  return typeof window === "undefined" ? null : (window.glassboxHost ?? null);
}
