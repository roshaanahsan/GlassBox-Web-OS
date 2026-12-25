import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

const SETTLE_MS = 320;
const CLOSE_MS = 170;

/**
 * True for a moment after a window is minimised, maximised, or restored. Only
 * then may its geometry animate; dragging and resizing must stay immediate.
 */
export function useSettling(mode: string): boolean {
  const [previous, setPrevious] = useState(mode);
  const [settling, setSettling] = useState(false);

  if (mode !== previous) {
    setPrevious(mode);
    setSettling(true);
  }

  useEffect(() => {
    if (!settling) {
      return;
    }

    const timer = window.setTimeout(() => setSettling(false), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [mode, settling]);

  return settling;
}

/**
 * React removes a closed window at once, so an inert copy plays the exit. The
 * process is already gone by then, and nothing waits for the animation.
 */
export function useCloseEffect(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = ref.current;
    const parent = element?.parentElement;

    if (!element || !parent || typeof element.animate !== "function") {
      return;
    }

    return () => {
      queueMicrotask(() => {
        // Still connected: a development remount. No parent: the whole desktop went.
        if (element.isConnected || !parent.isConnected || element.dataset.minimized === "true") {
          return;
        }

        const ghost = element.cloneNode(true) as HTMLElement;
        ghost.setAttribute("aria-hidden", "true");
        ghost.setAttribute("inert", "");
        ghost.style.animation = "none";
        ghost.style.pointerEvents = "none";
        parent.append(ghost);

        const reduced = document.documentElement.dataset.motion === "reduced";
        const exit = ghost.animate([{ opacity: 1 }, { opacity: 0, transform: "scale(0.93)" }], {
          duration: reduced ? 0 : CLOSE_MS,
          easing: "ease-in",
          fill: "forwards",
        });
        const remove = () => ghost.remove();
        exit.finished.then(remove, remove);
      });
    };
  }, [ref]);
}
