import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

import type { AppKind } from "../../shared/contracts";
import { IconButton } from "../components/IconButton";
import { Tooltip } from "../components/Tooltip";
import { LauncherIcon } from "../components/icons";
import {
  APP_DESCRIPTIONS,
  APP_GLYPHS,
  APP_LAUNCH_ORDER,
  APP_TITLES,
} from "../windows/window-state";
import styles from "./AppLauncher.module.css";

export interface AppLauncherMenuProps {
  onSelect: (kind: AppKind) => void;
  onClose?: (() => void) | undefined;
  id?: string | undefined;
}

/**
 * The start menu itself. Exported separately so the static-markup tests can
 * cover every item without driving the portal's open state.
 */
export function AppLauncherMenu({
  onSelect,
  onClose,
  id,
}: AppLauncherMenuProps) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusAt = useCallback((index: number) => {
    const items = itemRefs.current;

    if (items.length === 0) {
      return;
    }

    const next = ((index % items.length) + items.length) % items.length;
    items[next]?.focus();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const current = itemRefs.current.findIndex(
      (item) => item === document.activeElement,
    );

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusAt(current + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusAt(current - 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(itemRefs.current.length - 1);
        break;
      case "Escape":
        event.preventDefault();
        onClose?.();
        break;
      case "Tab":
        onClose?.();
        break;
      default:
        break;
    }
  }

  return (
    <div
      className={styles.menu}
      id={id}
      role="menu"
      aria-label="Applications"
      onKeyDown={handleKeyDown}
    >
      <p className={styles.heading} aria-hidden="true">
        Applications
      </p>
      {APP_LAUNCH_ORDER.map((kind, index) => (
        <button
          key={kind}
          ref={(element) => {
            itemRefs.current[index] = element;
          }}
          type="button"
          role="menuitem"
          className={styles.item}
          onClick={() => {
            onSelect(kind);
          }}
        >
          <span className={styles.glyph} aria-hidden="true">
            {APP_GLYPHS[kind]}
          </span>
          <span className={styles.itemCopy}>
            <span className={styles.itemTitle}>{APP_TITLES[kind]}</span>
            <span className={styles.itemDescription}>
              {APP_DESCRIPTIONS[kind]}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

export interface AppLauncherProps {
  onSelect: (kind: AppKind) => void;
}

/**
 * Taskbar start button and menu — F-005.
 *
 * Keyboard: entering the menu focuses the first item, arrows cycle, Home/End
 * jump, Escape and Tab close, and focus returns to the trigger.
 */
export function AppLauncher({ onSelect }: AppLauncherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);

    if (restoreFocus) {
      rootRef.current
        ?.querySelector<HTMLButtonElement>("[data-launcher-trigger='true']")
        ?.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent): void {
      if (
        rootRef.current !== null &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    rootRef.current
      ?.querySelector<HTMLButtonElement>("[role='menuitem']")
      ?.focus();
  }, [open]);

  return (
    <div
      className={styles.root}
      ref={rootRef}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          close(true);
        }
      }}
    >
      <Tooltip
        label={open ? "Close app launcher" : "Open app launcher"}
        placement="top"
      >
        <IconButton
          label={open ? "Close app launcher" : "Open app launcher"}
          data-launcher-trigger="true"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          variant="secondary"
          size="sm"
          onClick={() => {
            setOpen((current) => !current);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          <LauncherIcon />
        </IconButton>
      </Tooltip>

      {open ? (
        <AppLauncherMenu
          id={menuId}
          onSelect={(kind) => {
            close(true);
            onSelect(kind);
          }}
          onClose={() => {
            close(true);
          }}
        />
      ) : null}
    </div>
  );
}
