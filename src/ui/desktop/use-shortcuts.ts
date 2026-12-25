import { useEffect } from "react";

export interface ShortcutHandlers {
  onTogglePause: () => void;
  onStep: () => void;
  onToggleXRay: () => void;
  onOpenGuide: () => void;
}

/** Single-key shortcuts must never steal a keystroke from an app or a control. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest(
      "input, textarea, select, [contenteditable], [role='menu'], [role='dialog'], [role='alertdialog']",
    ) !== null
  );
}

export function useShortcuts({
  onTogglePause,
  onStep,
  onToggleXRay,
  onOpenGuide,
}: ShortcutHandlers): void {
  useEffect(() => {
    const handlers: Readonly<Record<string, () => void>> = {
      p: onTogglePause,
      ".": onStep,
      x: onToggleXRay,
      "?": onOpenGuide,
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isTyping(event.target)
      ) {
        return;
      }

      const handler = handlers[event.key.toLowerCase()];

      if (handler !== undefined) {
        event.preventDefault();
        handler();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onOpenGuide, onStep, onTogglePause, onToggleXRay]);
}
