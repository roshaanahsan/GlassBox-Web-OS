import { useCallback, useRef, type PointerEvent } from "react";

import type { AppKind } from "../../shared/contracts";
import { AppIcon } from "../artwork/AppIcon";
import { Toast } from "../components/Toast";
import { taskButtonLabel } from "../windows/window-task-label";
import {
  APP_LAUNCH_ORDER,
  APP_TITLES,
  findLiveWindowByApp,
  type WindowRecord,
} from "../windows/window-state";
import { useWindowActions, useWindowManager } from "../windows/use-windows";
import { AppLauncher } from "./AppLauncher";
import styles from "./Dock.module.css";
import { useReducedMotion } from "../theme/use-reduced-motion";

export interface DockProps {
  onLaunch: (kind: AppKind) => void;
  launchError?: string | null | undefined;
  onDismissLaunchError?: (() => void) | undefined;
}

/** Pointer distance, in icon widths, at which an icon stops growing. */
const REACH = 2.3;
const MAX_GROWTH = 0.42;

interface DockItemProps {
  kind: AppKind;
  window: WindowRecord | null;
  focused: boolean;
  onActivate: () => void;
}

function DockItem({ kind, window, focused, onActivate }: DockItemProps) {
  const label = window === null ? `Open ${APP_TITLES[kind]}` : taskButtonLabel(window);
  const status = window?.status ?? "closed";

  return (
    <li className={styles.item} data-dock-item="">
      <button
        type="button"
        className={styles.button}
        aria-label={label}
        aria-pressed={window === null ? undefined : focused}
        data-focused={focused ? "true" : "false"}
        data-minimized={window?.minimized ? "true" : "false"}
        data-status={status}
        onClick={(event) => {
          if (window === null) {
            event.currentTarget.dataset.launching = "true";
          }

          onActivate();
        }}
        onAnimationEnd={(event) => {
          delete event.currentTarget.dataset.launching;
        }}
      >
        <AppIcon name={kind} />
        {status === "terminated" ? (
          <span className={styles.ended} aria-hidden="true">
            &times;
          </span>
        ) : null}
      </button>
      <span className={styles.name} aria-hidden="true">
        {window?.title ?? APP_TITLES[kind]}
        {status === "terminated" ? ", ended" : window?.minimized ? ", minimised" : ""}
      </span>
      <span className={styles.light} data-status={status} aria-hidden="true" />
    </li>
  );
}

/**
 * Dock — F-004, F-005.
 *
 * All five apps are always present, so opening one is a single click and a
 * minimised or terminated window stays reachable. Terminated windows whose app
 * has been relaunched queue up after the divider.
 */
export function Dock({ onLaunch, launchError, onDismissLaunchError }: DockProps) {
  const { windows, focusedId } = useWindowManager();
  const actions = useWindowActions();
  const reducedMotion = useReducedMotion();
  const listRef = useRef<HTMLUListElement | null>(null);
  const restingPitchRef = useRef<number | null>(null);

  // Growth is written straight to the elements: pointer moves never re-render.
  const magnify = useCallback((pointerX: number | null) => {
    const list = listRef.current;

    if (list === null) {
      return;
    }

    // Distances use the resting layout, measured from the list centre, which
    // does not move as icons grow. Measuring live positions would jitter.
    const items = Array.from(list.querySelectorAll<HTMLElement>("[data-dock-item]"));
    const size =
      (items[0]?.offsetHeight ?? 0) / Number(items[0]?.style.getPropertyValue("--grow") || 1);
    const pitch = restingPitchRef.current ?? size + 8;
    const bounds = list.getBoundingClientRect();
    const centre = bounds.left + bounds.width / 2;
    restingPitchRef.current = pitch;

    items.forEach((item, index) => {
      if (pointerX === null) {
        item.style.removeProperty("--grow");
        return;
      }

      const rest = centre + (index - (items.length - 1) / 2) * pitch;
      const distance = Math.abs(pointerX - rest) / pitch;
      const pull = Math.max(0, 1 - distance / REACH);
      item.style.setProperty("--grow", String(1 + MAX_GROWTH * pull * pull * (3 - 2 * pull)));
    });
  }, []);

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (!reducedMotion && event.pointerType === "mouse") {
      magnify(event.clientX);
    }
  };

  const activate = (window: WindowRecord) => {
    if (window.minimized) {
      actions.restoreWindow(window.id);
      return;
    }

    actions.focusWindow(window.id);
  };

  const claimed = new Set<string>();
  const slots = APP_LAUNCH_ORDER.map((kind) => {
    const window =
      findLiveWindowByApp(windows, kind) ??
      windows.find((candidate) => candidate.appKind === kind) ??
      null;

    if (window !== null) {
      claimed.add(window.id);
    }

    return { kind, window };
  });
  const leftovers = windows.filter((window) => !claimed.has(window.id));
  const isFocused = (window: WindowRecord | null) =>
    window !== null && window.id === focusedId && !window.minimized && window.status === "running";

  return (
    <footer className={styles.dockArea} aria-label="Taskbar">
      {launchError ? (
        <Toast
          message={launchError}
          tone="error"
          dismissLabel="Dismiss launch error"
          onDismiss={onDismissLaunchError}
        />
      ) : null}
      <div
        className={styles.dock}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => magnify(null)}
      >
        <AppLauncher onSelect={onLaunch} />
        <span className={styles.divider} aria-hidden="true" />
        <ul className={styles.list} ref={listRef} aria-label="Open windows">
          {slots.map(({ kind, window }) => (
            <DockItem
              key={kind}
              kind={kind}
              window={window}
              focused={isFocused(window)}
              onActivate={() => {
                if (window === null) {
                  onLaunch(kind);
                } else {
                  activate(window);
                }
              }}
            />
          ))}
          {leftovers.map((window) => (
            <DockItem
              key={window.id}
              kind={window.appKind}
              window={window}
              focused={isFocused(window)}
              onActivate={() => activate(window)}
            />
          ))}
        </ul>
        {windows.length === 0 ? <p className={styles.srOnly}>No windows open</p> : null}
      </div>
    </footer>
  );
}
