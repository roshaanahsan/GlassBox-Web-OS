import { cx } from "../components/cx";
import { APP_GLYPHS } from "./window-state";
import { taskButtonLabel } from "./window-task-label";
import { useWindowActions, useWindowManager } from "./use-windows";
import styles from "./WindowTaskList.module.css";

/**
 * Taskbar switcher — F-003/F-004.
 *
 * Each open window keeps one button so a minimised or terminated window stays
 * reachable. State is shown with text, a mark, and a style, never colour alone.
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
              aria-label={taskButtonLabel(window)}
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
              <span
                className={cx(
                  styles.label,
                  window.status === "terminated" && styles.endedLabel,
                )}
              >
                {window.title}
              </span>
              {window.status === "terminated" ? (
                <span className={styles.endedMark} aria-hidden="true">
                  &times;
                </span>
              ) : window.minimized ? (
                <span className={styles.dot} aria-hidden="true" />
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
