import { cx } from "../components/cx";
import {
  APP_GLYPHS,
  type WindowRecord,
} from "./window-state";
import { useWindowActions, useWindowManager } from "./use-windows";
import styles from "./WindowTaskList.module.css";

function taskLabel(window: WindowRecord): string {
  if (window.status === "terminated") {
    return `Focus terminated ${window.title}`;
  }

  if (window.minimized) {
    return `Restore ${window.title}`;
  }

  return `Focus ${window.title}`;
}

/**
 * Minimal taskbar switcher for U-005's minimise/restore path — F-003/F-004.
 *
 * U-006 extends the taskbar with the launcher, live tick, and reset. Keeping
 * the switcher here means a minimised window is always reachable.
 */
export function WindowTaskList() {
  const { windows, focusedId } = useWindowManager();
  const actions = useWindowActions();

  if (windows.length === 0) {
    return <p className={styles.empty}>No windows open</p>;
  }

  return (
    <ul className={styles.list} aria-label="Open windows">
      {windows.map((window) => {
        const focused =
          window.id === focusedId &&
          !window.minimized &&
          window.status === "running";

        return (
          <li key={window.id} className={styles.item}>
            <button
              type="button"
              className={cx(
                styles.button,
                window.minimized && styles.minimized,
              )}
              aria-label={taskLabel(window)}
              aria-pressed={focused}
              data-focused={focused ? "true" : "false"}
              data-minimized={window.minimized ? "true" : "false"}
              data-status={window.status}
              onClick={() => {
                if (window.minimized) {
                  actions.restoreWindow(window.id);
                  return;
                }

                actions.focusWindow(window.id);
              }}
            >
              <span className={styles.glyph} aria-hidden="true">
                {APP_GLYPHS[window.appKind]}
              </span>
              <span className={styles.label}>{window.title}</span>
              {window.minimized ? (
                <span className={styles.dot} aria-hidden="true" />
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
