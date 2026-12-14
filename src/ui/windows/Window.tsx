import {
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { Calculator } from "../../apps/calculator/Calculator";
import { FileExplorer } from "../../apps/files/FileExplorer";
import { Notepad } from "../../apps/notepad/Notepad";
import { TaskManager } from "../../apps/task-manager/TaskManager";
import { Terminal } from "../../apps/terminal/Terminal";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { cx } from "../components/cx";
import { useDialogFocus } from "../components/use-dialog-focus";
import {
  CloseIcon,
  MaximizeIcon,
  MinimizeIcon,
  RestoreIcon,
} from "../components/icons";
import {
  APP_DESCRIPTIONS,
  APP_GLYPHS,
  clampWindowGeometry,
  clampWindowPosition,
  type WindowBounds,
  type WindowRecord,
} from "./window-state";
import styles from "./Window.module.css";

export interface WindowProps {
  window: WindowRecord;
  bounds: WindowBounds;
  focused: boolean;
  closeConfirm: boolean;
  onFocus: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  onResize: (id: string, width: number, height: number) => void;
  onMinimize: (id: string) => void;
  onToggleMaximize: (id: string) => void;
  onRequestClose: (id: string) => void;
  onCancelClose: () => void;
  onConfirmClose: (id: string) => void;
  onCloseWindow: (id: string) => void;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
}

interface ResizeSession {
  pointerId: number;
  startX: number;
  startY: number;
  originWidth: number;
  originHeight: number;
}

interface DragOffset {
  x: number;
  y: number;
}

interface SizePreview {
  width: number;
  height: number;
}

/**
 * One window — F-003.
 *
 * Dragging and resizing are local, transform-based previews: pointer moves
 * re-render only this component, and the reducer receives one final geometry
 * update on pointer up.
 */
export function Window({
  window: record,
  bounds,
  focused,
  closeConfirm,
  onFocus,
  onMove,
  onResize,
  onMinimize,
  onToggleMaximize,
  onRequestClose,
  onCancelClose,
  onConfirmClose,
  onCloseWindow,
}: WindowProps) {
  const dragRef = useRef<DragSession | null>(null);
  const dragPositionRef = useRef<{ x: number; y: number } | null>(null);
  const resizeRef = useRef<ResizeSession | null>(null);
  const resizeSizeRef = useRef<SizePreview | null>(null);
  const confirmRef = useRef<HTMLDivElement | null>(null);
  const [dragOffset, setDragOffset] = useState<DragOffset | null>(null);
  const [resizePreview, setResizePreview] = useState<SizePreview | null>(null);

  useDialogFocus({ active: closeConfirm, containerRef: confirmRef });

  const geometry = record.geometry;
  const terminated = record.status === "terminated";
  const canDrag = !record.maximized && !terminated;
  const accentIndex = ((record.pid % 12) + 12) % 12;
  const accentStyle = {
    "--window-accent": `var(--pid-color-${accentIndex})`,
  } as CSSProperties;

  const style: CSSProperties = record.maximized
    ? { zIndex: record.zIndex }
    : {
        zIndex: record.zIndex,
        left: `${geometry.x}px`,
        top: `${geometry.y}px`,
        width: `${resizePreview?.width ?? geometry.width}px`,
        height: `${resizePreview?.height ?? geometry.height}px`,
        transform:
          dragOffset === null
            ? undefined
            : `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
      };

  function finishDrag(
    event: ReactPointerEvent<HTMLDivElement>,
    commit: boolean,
  ): void {
    const session = dragRef.current;

    if (session === null || session.pointerId !== event.pointerId) {
      return;
    }

    const position = dragPositionRef.current;
    dragRef.current = null;
    dragPositionRef.current = null;
    setDragOffset(null);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (commit && position !== null) {
      onMove(record.id, position.x, position.y);
    }
  }

  function handleDragStart(event: ReactPointerEvent<HTMLDivElement>): void {
    if (!canDrag || event.button !== 0) {
      return;
    }

    const target = event.target as HTMLElement;

    if (target.closest("button") !== null) {
      return;
    }

    event.preventDefault();
    onFocus(record.id);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: geometry.x,
      originY: geometry.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragOffset({ x: 0, y: 0 });
  }

  function handleDragMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const session = dragRef.current;

    if (session === null || session.pointerId !== event.pointerId) {
      return;
    }

    const position = clampWindowPosition(
      session.originX + event.clientX - session.startX,
      session.originY + event.clientY - session.startY,
      geometry.width,
      geometry.height,
      bounds,
    );

    dragPositionRef.current = position;
    setDragOffset({
      x: position.x - session.originX,
      y: position.y - session.originY,
    });
  }

  function handleDragEnd(event: ReactPointerEvent<HTMLDivElement>): void {
    finishDrag(event, true);
  }

  function handleDragCancel(event: ReactPointerEvent<HTMLDivElement>): void {
    finishDrag(event, false);
  }

  function handleResizeStart(event: ReactPointerEvent<HTMLSpanElement>): void {
    if (!canDrag || event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    onFocus(record.id);
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originWidth: geometry.width,
      originHeight: geometry.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setResizePreview({ width: geometry.width, height: geometry.height });
  }

  function handleResizeMove(event: ReactPointerEvent<HTMLSpanElement>): void {
    const session = resizeRef.current;

    if (session === null || session.pointerId !== event.pointerId) {
      return;
    }

    const geometryAtSize = clampWindowGeometry(
      {
        ...geometry,
        width: session.originWidth + event.clientX - session.startX,
        height: session.originHeight + event.clientY - session.startY,
      },
      bounds,
    );
    const size = {
      width: geometryAtSize.width,
      height: geometryAtSize.height,
    };

    resizeSizeRef.current = size;
    setResizePreview(size);
  }

  function finishResize(
    event: ReactPointerEvent<HTMLSpanElement>,
    commit: boolean,
  ): void {
    const session = resizeRef.current;

    if (session === null || session.pointerId !== event.pointerId) {
      return;
    }

    const size = resizeSizeRef.current;
    resizeRef.current = null;
    resizeSizeRef.current = null;
    setResizePreview(null);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (commit && size !== null) {
      onResize(record.id, size.width, size.height);
    }
  }

  function handleResizeEnd(event: ReactPointerEvent<HTMLSpanElement>): void {
    finishResize(event, true);
  }

  function handleResizeCancel(event: ReactPointerEvent<HTMLSpanElement>): void {
    finishResize(event, false);
  }

  function handleTitleDoubleClick(
    event: ReactMouseEvent<HTMLDivElement>,
  ): void {
    if (terminated) {
      return;
    }

    const target = event.target as HTMLElement;

    if (target.closest("button") !== null) {
      return;
    }

    onToggleMaximize(record.id);
  }

  return (
    <section
      className={cx(
        styles.window,
        record.maximized && styles.maximized,
        terminated && styles.terminatedWindow,
      )}
      style={style}
      data-app={record.appKind}
      data-focused={focused ? "true" : "false"}
      data-status={record.status}
      data-maximized={record.maximized ? "true" : "false"}
      data-dragging={dragOffset !== null ? "true" : "false"}
      aria-label={`${record.title} window`}
      aria-roledescription="window"
      tabIndex={-1}
      onPointerDownCapture={() => {
        onFocus(record.id);
      }}
    >
      <div
        className={styles.titleBar}
        data-draggable={canDrag ? "true" : "false"}
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragCancel}
        onDoubleClick={handleTitleDoubleClick}
      >
        <span className={styles.glyph} style={accentStyle} aria-hidden="true">
          {APP_GLYPHS[record.appKind]}
        </span>
        <span className={styles.titleCopy}>
          <span className={styles.title}>{record.title}</span>
          <span className={styles.meta}>PID {record.pid}</span>
        </span>

        <span className={styles.controls}>
          {terminated ? null : (
            <>
              <IconButton
                label={`Minimize ${record.title}`}
                variant="ghost"
                size="sm"
                className={styles.control}
                onClick={() => onMinimize(record.id)}
              >
                <MinimizeIcon />
              </IconButton>
              <IconButton
                label={
                  record.maximized
                    ? `Restore ${record.title}`
                    : `Maximize ${record.title}`
                }
                variant="ghost"
                size="sm"
                className={styles.control}
                aria-pressed={record.maximized}
                onClick={() => onToggleMaximize(record.id)}
              >
                {record.maximized ? <RestoreIcon /> : <MaximizeIcon />}
              </IconButton>
            </>
          )}
          <IconButton
            label={
              terminated
                ? `Close terminated ${record.title}`
                : `Close ${record.title}`
            }
            variant="ghost"
            size="sm"
            className={cx(styles.control, styles.closeControl)}
            onClick={() => {
              if (terminated) {
                onCloseWindow(record.id);
                return;
              }

              onRequestClose(record.id);
            }}
          >
            <CloseIcon />
          </IconButton>
        </span>
      </div>

      <div
        className={cx(
          styles.body,
          (record.appKind === "terminal" ||
            record.appKind === "notepad" ||
            record.appKind === "calculator" ||
            record.appKind === "files" ||
            record.appKind === "task-manager") &&
            styles.bodyApp,
        )}
      >
        {record.appKind === "terminal" ? (
          <Terminal pid={record.pid} />
        ) : record.appKind === "notepad" ? (
          <Notepad
            pid={record.pid}
            initialPath={record.fileRequest?.path}
            fileRequest={record.fileRequest}
          />
        ) : record.appKind === "calculator" ? (
          <Calculator pid={record.pid} />
        ) : record.appKind === "files" ? (
          <FileExplorer pid={record.pid} />
        ) : record.appKind === "task-manager" ? (
          <TaskManager pid={record.pid} />
        ) : (
          <div className={styles.placeholder}>
            <span
              className={styles.placeholderGlyph}
              style={accentStyle}
              aria-hidden="true"
            >
              {APP_GLYPHS[record.appKind]}
            </span>
            <p className={styles.placeholderTitle}>{record.title}</p>
            <p className={styles.placeholderCopy}>
              {APP_DESCRIPTIONS[record.appKind]}
            </p>
          </div>
        )}
      </div>

      {!record.maximized && !terminated ? (
        <span
          className={styles.resizeHandle}
          aria-hidden="true"
          onPointerDown={handleResizeStart}
          onPointerMove={handleResizeMove}
          onPointerUp={handleResizeEnd}
          onPointerCancel={handleResizeCancel}
        />
      ) : null}

      {closeConfirm ? (
        <div
          ref={confirmRef}
          className={styles.confirm}
          role="alertdialog"
          aria-modal="false"
          aria-label={`Close ${record.title}?`}
        >
          <p className={styles.confirmCopy}>
            Close <strong>{record.title}</strong>? PID {record.pid} will be
            terminated.
          </p>
          <div className={styles.confirmActions}>
            <Button
              size="sm"
              variant="ghost"
              onClick={onCancelClose}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => onConfirmClose(record.id)}
            >
              Close window
            </Button>
          </div>
        </div>
      ) : null}

      {terminated ? (
        <div className={styles.terminated} role="alert">
          <p className={styles.terminatedTitle}>Process terminated</p>
          <p className={styles.terminatedReason}>
            {record.terminatedReason ?? "The kernel ended this process."}
          </p>
          <Button size="sm" onClick={() => onCloseWindow(record.id)}>
            Close window
          </Button>
        </div>
      ) : null}
    </section>
  );
}
