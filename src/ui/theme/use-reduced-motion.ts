import { useCallback, useSyncExternalStore } from "react";

import { desktopHost } from "../desktop/host";

const STORAGE_KEY = "glassbox-motion";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const listeners = new Set<() => void>();
let choice: boolean | null = null;

function storedChoice(): boolean | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === null ? null : stored === "reduced";
  } catch {
    return null;
  }
}

/**
 * The choice made in GlassBox wins. Without one, a browser tab follows the
 * system setting. The Windows app does not: many PCs have "animation effects"
 * switched off, and GlassBox is its own desktop with its own switch (D-047).
 */
function isReduced(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const chosen = choice ?? storedChoice();

  if (chosen !== null) {
    return chosen;
  }

  return (
    desktopHost() === null &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}

/** Global styles switch animations off through this attribute. */
export function applyMotion(): void {
  document.documentElement.dataset.motion = isReduced() ? "reduced" : "full";
}

function subscribe(onChange: () => void): () => void {
  const update = () => {
    applyMotion();
    onChange();
  };
  const media =
    typeof window.matchMedia === "function" ? window.matchMedia(REDUCED_MOTION_QUERY) : null;

  listeners.add(update);
  media?.addEventListener("change", update);

  return () => {
    listeners.delete(update);
    media?.removeEventListener("change", update);
  };
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, isReduced, () => false);
}

export function useMotionSwitch(): { reducedMotion: boolean; toggleMotion: () => void } {
  const reducedMotion = useReducedMotion();
  const toggleMotion = useCallback(() => {
    choice = !isReduced();

    try {
      window.localStorage.setItem(STORAGE_KEY, choice ? "reduced" : "full");
    } catch {
      // The choice still applies for this session.
    }

    listeners.forEach((update) => update());
  }, []);

  return { reducedMotion, toggleMotion };
}
