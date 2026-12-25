import {
  memo,
  useEffect,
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
import { AppIcon } from "../artwork/AppIcon";
import { Button } from "../components/Button";
import { cx } from "../components/cx";
import { useDialogFocus } from "../components/use-dialog-focus";
import { CloseIcon, MaximizeIcon, MinimizeIcon, RestoreIcon } from "../components/icons";
import { useCloseEffect, useSettling } from "./use-window-motion";
import {
  clampWindowGeometry,
  clampWindowPosition,
  type WindowBounds,
  type WindowRecord,
} from "./window-state";
import { pidColor } from "../pid-color";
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

/**
 * App content never depends on window geometry, so moving, resizing, or
 * focusing a window leaves the app inside it untouched.
 */
const AppContent = memo(function AppContent({
  appKind,
  pid,
  fileRequest,
}: Pick<WindowRecord, "appKind" | "pid" | "fileRequest">) {
  switch (appKind) {
    case "terminal":
      return <Terminal pid={pid} />;
    case "notepad":
      return <Notepad pid={pid} initialPath={fileRequest?.path} fileRequest={fileRequest} />;
    case "calculator":
      return <Calculator pid={pid} />;
    case "files":
      return <FileExplorer pid={pid} />;
    case "task-manager":
      return <TaskManager pid={pid} />;
  }
});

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
export const Window = memo(function Window({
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
  const windowRef = useRef<HTMLElement | null>(null);
  const [dragOffset, setDragOffset] = useState<DragOffset | null>(null);
  const [resizePreview, setResizePreview] = useState<SizePreview | null>(null);

  const settling = useSettling(`${record.minimized}:${record.maximized}`);

  useCloseEffect(windowRef);
  useDialogFocus({ active: closeConfirm, containerRef: confirmRef });

  // Minimised windows stay mounted: drafts, scrollback, and calculator state
  // belong to the app, not to its visibility. `inert` keeps them unreachable.
  useEffect(() => {
    windowRef.current?.toggleAttribute("inert", record.minimized);
  }, [record.minimized]);

  const geometry = record.geometry;
  const terminated = record.status === "terminated";
  const canDrag = !record.maximized && !terminated;
  const beadStyle = { backgroundColor: pidColor(record.pid) };
  // A minimised window shrinks toward the dock at the bottom centre.
  const dockOffset = {
    "--dock-x": `${bounds.width / 2 - (geometry.x + geometry.width / 2)}px`,
    "--dock-y": `${bounds.height - geometry.y - geometry.height / 2}px`,
  } as CSSProperties;

  const style: CSSProperties = record.maximized
    ? {
        ...dockOffset,
        zIndex: record.zIndex,
        // Explicit lengths let the size animate; the class covers the first paint.
        ...(bounds.width > 0
          ? { left: "0px", top: "0px", width: `${bounds.width}px`, height: `${bounds.height}px` }
          : null),
      }
    : {
        ...dockOffset,
        zIndex: record.zIndex,
        left: `${geometry.x}px`,
        top: `${geometry.y}px`,
        width: `${resizePreview?.width ?? geometry.width}px`,
        height: `${resizePreview?.height ?? geometry.height}px`,
        transform:
          dragOffset === null ? undefined : `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
      };

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>, commit: boolean): void {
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

  function finishResize(event: ReactPointerEvent<HTMLSpanElement>, commit: boolean): void {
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

  function handleTitleDoubleClick(event: ReactMouseEvent<HTMLDivElement>): void {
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
      ref={windowRef}
      className={cx(
        styles.window,
        record.maximized && styles.maximized,
        terminated && styles.terminatedWindow,
      )}
      style={style}
      data-app={record.appKind}
      data-focused={focused ? "true" : "false"}
      data-status={record.status}
      data-minimized={record.minimized ? "true" : "false"}
      aria-hidden={record.minimized ? true : undefined}
      data-maximized={record.maximized ? "true" : "false"}
      data-settling={settling ? "true" : undefined}
      data-dragging={dragOffset !== null ? "true" : "false"}
      aria-label={record.minimized ? undefined : `${record.title} window`}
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
        <span className={styles.title}>
          <AppIcon name={record.appKind} size="1.125rem" />
          <span className={styles.titleText}>{record.title}</span>
        </span>
        <span className={styles.pid}>
          <span className={styles.bead} style={beadStyle} aria-hidden="true" />
          PID {record.pid}
        </span>
        <span className={styles.controls}>
          {terminated ? null : (
            <>
              <button
                type="button"
                className={styles.control}
                data-control="minimize"
                aria-label={`Minimize ${record.title}`}
                title="Minimise"
                onClick={() => onMinimize(record.id)}
              >
                <MinimizeIcon />
              </button>
              <button
                type="button"
                className={styles.control}
                data-control="maximize"
                aria-label={
                  record.maximized ? `Restore ${record.title}` : `Maximize ${record.title}`
                }
                aria-pressed={record.maximized}
                title={record.maximized ? "Restore size" : "Full screen"}
                onClick={() => onToggleMaximize(record.id)}
              >
                {record.maximized ? <RestoreIcon /> : <MaximizeIcon />}
              </button>
            </>
          )}
          <button
            type="button"
            className={styles.control}
            data-control="close"
            aria-label={terminated ? `Close terminated ${record.title}` : `Close ${record.title}`}
            title="Close"
            onClick={() => {
              if (terminated) {
                onCloseWindow(record.id);
                return;
              }

              onRequestClose(record.id);
            }}
          >
            <CloseIcon />
          </button>
        </span>
      </div>

      <div className={styles.body}>
        <AppContent appKind={record.appKind} pid={record.pid} fileRequest={record.fileRequest} />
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
        <div className={styles.veil}>
          <div
            ref={confirmRef}
            className={styles.sheet}
            role="alertdialog"
            aria-modal="false"
            aria-label={`Close ${record.title}?`}
          >
            <p className={styles.sheetTitle}>Close {record.title}?</p>
            <p className={styles.sheetCopy}>
              PID {record.pid} will be terminated and its memory freed.
            </p>
            <div className={styles.sheetActions}>
              <Button onClick={onCancelClose}>Cancel</Button>
              <Button variant="danger" onClick={() => onConfirmClose(record.id)}>
                Close window
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {terminated ? (
        <div className={styles.veil}>
          <div className={styles.sheet} role="alert">
            <p className={styles.sheetTitle}>Process terminated</p>
            <p className={styles.sheetCopy}>
              {record.terminatedReason ?? "The kernel ended this process."}
            </p>
            <Button onClick={() => onCloseWindow(record.id)}>Close window</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
});
