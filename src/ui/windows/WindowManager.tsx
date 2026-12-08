import { useEffect, useRef } from "react";

import { Window } from "./Window";
import { useWindowActions, useWindowManager } from "./use-windows";
import styles from "./WindowManager.module.css";

/**
 * Window layer — F-003.
 *
 * The manager owns focus, z-index, and close confirmation through the
 * reducer. It measures the layer so the reducer can keep every window inside
 * the reachable workspace on resize.
 */
export function WindowManager() {
  const { windows, focusedId, closeConfirmId, bounds } = useWindowManager();
  const actions = useWindowActions();
  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = layerRef.current;

    if (element === null) {
      return;
    }

    const measure = () => {
      const rect = element.getBoundingClientRect();
      actions.setBounds({
        x: 0,
        y: 0,
        width: rect.width,
        height: rect.height,
      });
    };

    measure();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => {
        window.removeEventListener("resize", measure);
      };
    }

    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [actions]);

  useEffect(() => {
    if (closeConfirmId === null) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        actions.cancelCloseWindow();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [actions, closeConfirmId]);

  return (
    <div className={styles.layer} ref={layerRef}>
      {windows.map((window) => {
        if (window.minimized) {
          return null;
        }

        return (
          <Window
            key={window.id}
            window={window}
            bounds={bounds}
            focused={focusedId === window.id}
            closeConfirm={closeConfirmId === window.id}
            onFocus={actions.focusWindow}
            onMove={actions.moveWindow}
            onResize={actions.resizeWindow}
            onMinimize={actions.minimizeWindow}
            onToggleMaximize={actions.toggleMaximizeWindow}
            onRequestClose={actions.requestCloseWindow}
            onCancelClose={actions.cancelCloseWindow}
            onConfirmClose={actions.confirmCloseWindow}
            onCloseWindow={actions.closeWindow}
          />
        );
      })}
    </div>
  );
}
