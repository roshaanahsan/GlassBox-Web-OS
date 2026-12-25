import { useEffect, type RefObject } from "react";

import { useReducedMotion } from "../theme/use-reduced-motion";

/** Share of the remaining distance covered each frame. */
const EASING = 0.09;
const SETTLED = 0.0015;

/**
 * Writes the pointer position to `--drift-x` and `--drift-y` on one element,
 * from -1 to 1 across the screen. The values glide after the pointer, and the
 * frame loop stops once they arrive, so an idle desktop costs nothing. While
 * `held`, the element stays where it is.
 */
export function usePointerDrift(ref: RefObject<HTMLElement | null>, held = false): void {
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const element = ref.current;

    if (element === null || held) {
      return;
    }

    if (reducedMotion) {
      element.style.removeProperty("--drift-x");
      element.style.removeProperty("--drift-y");
      return;
    }

    let frame = 0;
    let x = Number(element.style.getPropertyValue("--drift-x"));
    let y = Number(element.style.getPropertyValue("--drift-y"));
    let targetX = x;
    let targetY = y;

    const glide = () => {
      x += (targetX - x) * EASING;
      y += (targetY - y) * EASING;
      element.style.setProperty("--drift-x", x.toFixed(4));
      element.style.setProperty("--drift-y", y.toFixed(4));
      frame =
        Math.abs(targetX - x) + Math.abs(targetY - y) > SETTLED ? requestAnimationFrame(glide) : 0;
    };

    const handleMove = (event: PointerEvent) => {
      // Holding still while a window is dragged keeps the drag at full speed.
      if (event.pointerType !== "mouse" || event.buttons !== 0) {
        return;
      }

      targetX = (event.clientX / window.innerWidth) * 2 - 1;
      targetY = (event.clientY / window.innerHeight) * 2 - 1;

      if (frame === 0) {
        frame = requestAnimationFrame(glide);
      }
    };

    window.addEventListener("pointermove", handleMove, { passive: true });

    return () => {
      window.removeEventListener("pointermove", handleMove);
      cancelAnimationFrame(frame);
    };
  }, [held, reducedMotion, ref]);
}
