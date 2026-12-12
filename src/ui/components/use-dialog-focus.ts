import { useEffect, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function focusableChildren(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((element) => element.getClientRects().length > 0);
}

export interface DialogFocusOptions {
  /** Move focus into the container while active. */
  active: boolean;
  /** Element that contains the dialog content. */
  containerRef: RefObject<HTMLElement | null>;
  /** Called for Escape while the dialog is active. */
  onEscape?: (() => void) | undefined;
  /** Keep Tab inside the container, for modal surfaces like the drawer. */
  trap?: boolean | undefined;
  /**
   * `first` focuses the first control (popovers); `container` focuses the
   * dialog frame itself (large modal drawers where the first control's
   * tooltip would cover the header).
   */
  initialFocus?: "first" | "container" | undefined;
}

/**
 * Focus management for overlays — F-009.
 *
 * Remembers what had focus, moves focus to the first control inside the
 * container, optionally traps Tab and handles Escape, then restores the
 * previous focus on close. No-ops without a DOM so static rendering and the
 * Node-based UI tests stay unchanged.
 */
export function useDialogFocus({
  active,
  containerRef,
  onEscape,
  trap = false,
  initialFocus = "first",
}: DialogFocusOptions): void {
  useEffect(() => {
    if (!active || typeof document === "undefined") {
      return;
    }

    const container = containerRef.current;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const initial =
      initialFocus === "container"
        ? container
        : container
          ? focusableChildren(container)[0]
          : undefined;
    initial?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && onEscape !== undefined) {
        event.preventDefault();
        onEscape();
        return;
      }

      if (!trap || event.key !== "Tab" || container === null) {
        return;
      }

      const focusable = focusableChildren(container);

      if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;

      if (event.shiftKey) {
        if (current === first || !container.contains(current)) {
          event.preventDefault();
          last?.focus();
        }

        return;
      }

      if (current === last || !container.contains(current)) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);

      if (previous !== null && previous.isConnected) {
        previous.focus();
      }
    };
  }, [active, containerRef, initialFocus, onEscape, trap]);
}
