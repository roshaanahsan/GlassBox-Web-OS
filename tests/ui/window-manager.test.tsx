import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DesktopShell } from "../../src/App";
import type { AppKind } from "../../src/shared/contracts";
import { Window } from "../../src/ui/windows/Window";
import { Dock } from "../../src/ui/desktop/Dock";
import {
  WindowActionsContext,
  WindowStateContext,
  type WindowActions,
} from "../../src/ui/windows/window-context";
import {
  createWindowManagerState,
  defaultWindowGeometry,
  windowManagerReducer,
  type WindowBounds,
  type WindowManagerState,
  type WindowRecord,
} from "../../src/ui/windows/window-state";
import { createMockRuntimeFactory } from "./mock-runtime";
import { KernelProvider } from "../../src/runtime/kernel-provider";

const BOUNDS: WindowBounds = { x: 0, y: 0, width: 1200, height: 800 };

function openWindow(
  state: WindowManagerState,
  appKind: AppKind,
  pid: number,
  title?: string,
): WindowManagerState {
  return windowManagerReducer(state, {
    type: "open",
    window: title === undefined ? { appKind, pid } : { appKind, pid, title },
  });
}

function openTwo(): WindowManagerState {
  return openWindow(
    openWindow(createWindowManagerState(BOUNDS), "terminal", 7),
    "notepad",
    9,
    "Notes",
  );
}

function firstWindow(state: WindowManagerState): WindowRecord {
  const window = state.windows[0];

  if (window === undefined) {
    throw new Error("expected at least one window");
  }

  return window;
}

describe("default window geometry", () => {
  it("places every app inside the workspace, each in its own spot", () => {
    const places = (["terminal", "notepad", "calculator", "files", "task-manager"] as const).map(
      (kind) => defaultWindowGeometry(kind, BOUNDS),
    );

    for (const place of places) {
      expect(place.x).toBeGreaterThanOrEqual(0);
      expect(place.y).toBeGreaterThanOrEqual(0);
      expect(place.x + place.width).toBeLessThanOrEqual(BOUNDS.width);
      expect(place.y + place.height).toBeLessThanOrEqual(BOUNDS.height);
    }

    expect(new Set(places.map((place) => `${place.x},${place.y}`)).size).toBe(places.length);
  });

  it("offsets a second window of the same app", () => {
    const first = defaultWindowGeometry("terminal", BOUNDS);
    const second = defaultWindowGeometry("terminal", BOUNDS, 1);

    expect(second.x).toBeGreaterThan(first.x);
    expect(second.y).toBeGreaterThan(first.y);
  });

  it("fills most of a 360 px workspace without overflowing", () => {
    const bounds: WindowBounds = { x: 0, y: 0, width: 360, height: 600 };
    const geometry = defaultWindowGeometry("task-manager", bounds);

    expect(geometry.width).toBe(348);
    expect(geometry.x + geometry.width).toBeLessThanOrEqual(bounds.width);
    expect(geometry.y + geometry.height).toBeLessThanOrEqual(bounds.height);
  });
});

const noopHandlers = {
  onFocus: () => {},
  onMove: () => {},
  onResize: () => {},
  onMinimize: () => {},
  onToggleMaximize: () => {},
  onRequestClose: () => {},
  onCancelClose: () => {},
  onConfirmClose: () => {},
  onCloseWindow: () => {},
};

const fakeActions: WindowActions = {
  openWindow: () => {},
  focusWindow: () => {},
  moveWindow: () => {},
  resizeWindow: () => {},
  minimizeWindow: () => {},
  restoreWindow: () => {},
  toggleMaximizeWindow: () => {},
  requestCloseWindow: () => {},
  cancelCloseWindow: () => {},
  confirmCloseWindow: () => {},
  closeWindow: () => {},
  terminateWindow: () => {},
  terminateProcess: () => {},
  setFileRequest: () => {},
  setBounds: () => {},
  resetWindows: () => {},
};

function renderTaskList(state: WindowManagerState): string {
  return renderToStaticMarkup(
    <WindowStateContext.Provider value={state}>
      <WindowActionsContext.Provider value={fakeActions}>
        <Dock onLaunch={() => {}} />
      </WindowActionsContext.Provider>
    </WindowStateContext.Provider>,
  );
}

describe("window manager reducer", () => {
  it("opens windows focused, stacked, and placed inside the workspace", () => {
    const state = openTwo();
    const [terminal, notepad] = state.windows;

    expect(state.windows).toHaveLength(2);
    expect(terminal).toMatchObject({
      id: "window-1",
      appKind: "terminal",
      pid: 7,
      title: "Terminal",
      minimized: false,
      maximized: false,
      status: "running",
    });
    expect(notepad).toMatchObject({
      id: "window-2",
      appKind: "notepad",
      title: "Notes",
    });
    expect(terminal?.zIndex).toBeLessThan(notepad?.zIndex ?? 0);
    expect(state.focusedId).toBe("window-2");
    expect(terminal?.geometry).toEqual(defaultWindowGeometry("terminal", BOUNDS));
    expect(notepad?.geometry).toEqual(defaultWindowGeometry("notepad", BOUNDS));
  });

  it("re-places windows that opened before the workspace was measured", () => {
    const early = openWindow(createWindowManagerState(), "terminal", 1);
    const measured = windowManagerReducer(early, { type: "set-bounds", bounds: BOUNDS });

    expect(measured.windows[0]?.geometry).toEqual(defaultWindowGeometry("terminal", BOUNDS));
  });

  it("opens one window per process and focuses the existing record", () => {
    const state = openWindow(createWindowManagerState(BOUNDS), "terminal", 7);
    const duplicate = windowManagerReducer(state, {
      type: "open",
      window: { appKind: "notepad", pid: 7 },
    });

    expect(duplicate.windows).toHaveLength(1);
    expect(firstWindow(duplicate).id).toBe("window-1");
    expect(firstWindow(duplicate).appKind).toBe("terminal");
    expect(duplicate.focusedId).toBe("window-1");
  });

  it("raises the focused window and leaves other records untouched", () => {
    const state = openTwo();
    const focused = windowManagerReducer(state, {
      type: "focus",
      id: "window-1",
    });

    expect(focused.focusedId).toBe("window-1");
    expect(firstWindow(focused).zIndex).toBeGreaterThan(focused.windows[1]?.zIndex ?? 0);
    expect(focused.windows[1]).toBe(state.windows[1]);

    const again = windowManagerReducer(focused, {
      type: "focus",
      id: "window-1",
    });

    expect(again).toBe(focused);
  });

  it("clamps a moved window inside the workspace", () => {
    const state = openTwo();
    const moved = windowManagerReducer(state, {
      type: "move",
      id: "window-1",
      x: -500,
      y: 5_000,
    });
    const window = firstWindow(moved);

    expect(window.geometry.x).toBe(0);
    expect(window.geometry.y).toBe(BOUNDS.height - window.geometry.height);
    expect(moved.windows[1]).toBe(state.windows[1]);
  });

  it("clamps resize to the minimum size and workspace bounds", () => {
    const state = openTwo();
    const tiny = windowManagerReducer(state, {
      type: "resize",
      id: "window-1",
      width: 50,
      height: 50,
    });

    expect(firstWindow(tiny).geometry.width).toBe(320);
    expect(firstWindow(tiny).geometry.height).toBe(200);

    const huge = windowManagerReducer(tiny, {
      type: "resize",
      id: "window-1",
      width: 5_000,
      height: 5_000,
    });

    expect(firstWindow(huge).geometry).toEqual({
      x: 0,
      y: 0,
      width: BOUNDS.width,
      height: BOUNDS.height,
    });
  });

  it("minimises without dropping the record and restores focus from the taskbar path", () => {
    const state = openTwo();
    const minimized = windowManagerReducer(state, {
      type: "minimize",
      id: "window-2",
    });

    expect(minimized.windows).toHaveLength(2);
    expect(minimized.windows[1]?.minimized).toBe(true);
    expect(minimized.focusedId).toBe("window-1");

    const restored = windowManagerReducer(minimized, {
      type: "restore",
      id: "window-2",
    });

    expect(restored.windows[1]?.minimized).toBe(false);
    expect(restored.focusedId).toBe("window-2");
    expect(restored.windows[1]?.zIndex).toBeGreaterThan(restored.windows[0]?.zIndex ?? 0);
  });

  it("maximises without losing the previous geometry", () => {
    const state = openTwo();
    const before = firstWindow(state).geometry;
    const maximized = windowManagerReducer(state, {
      type: "toggle-maximize",
      id: "window-1",
    });

    expect(firstWindow(maximized).maximized).toBe(true);
    expect(firstWindow(maximized).geometry).toEqual(before);
    expect(firstWindow(maximized).minimized).toBe(false);
    expect(maximized.focusedId).toBe("window-1");

    const restored = windowManagerReducer(maximized, {
      type: "toggle-maximize",
      id: "window-1",
    });

    expect(firstWindow(restored).maximized).toBe(false);
    expect(firstWindow(restored).geometry).toEqual(before);
  });

  it("confirms before closing and moves focus to the next visible window", () => {
    const state = openTwo();
    const confirming = windowManagerReducer(state, {
      type: "request-close",
      id: "window-2",
    });

    expect(confirming.closeConfirmId).toBe("window-2");
    expect(confirming.focusedId).toBe("window-2");

    const cancelled = windowManagerReducer(confirming, { type: "cancel-close" });
    expect(cancelled.closeConfirmId).toBeNull();
    expect(cancelled.windows).toHaveLength(2);

    const closed = windowManagerReducer(cancelled, {
      type: "close",
      id: "window-2",
    });

    expect(closed.windows).toHaveLength(1);
    expect(closed.windows[0]?.id).toBe("window-1");
    expect(closed.focusedId).toBe("window-1");
    expect(closed.closeConfirmId).toBeNull();
  });

  it("shows a terminated state and closes it without confirmation", () => {
    const state = openTwo();
    const terminated = windowManagerReducer(state, {
      type: "terminate",
      id: "window-1",
      reason: "OOM: memory limit exceeded",
    });
    const window = firstWindow(terminated);

    expect(window.status).toBe("terminated");
    expect(window.terminatedReason).toBe("OOM: memory limit exceeded");
    expect(window.minimized).toBe(false);
    expect(terminated.focusedId).toBe("window-1");

    const ignored = windowManagerReducer(terminated, {
      type: "request-close",
      id: "window-1",
    });
    expect(ignored).toBe(terminated);

    const closed = windowManagerReducer(terminated, {
      type: "close",
      id: "window-1",
    });
    expect(closed.windows).toHaveLength(1);
  });

  it("terminates every window holding a PID", () => {
    const state = openTwo();
    const terminated = windowManagerReducer(state, {
      type: "terminate-pid",
      pid: 9,
      reason: "killed by terminal",
    });

    expect(terminated.windows[1]?.status).toBe("terminated");
    expect(terminated.windows[1]?.terminatedReason).toBe("killed by terminal");
    expect(terminated.focusedId).toBe("window-2");

    const unknown = windowManagerReducer(terminated, {
      type: "terminate-pid",
      pid: 999,
      reason: "none",
    });
    expect(unknown).toBe(terminated);
  });

  it("re-clamps windows when the workspace shrinks", () => {
    const state = openTwo();
    const small = { x: 0, y: 0, width: 500, height: 400 };
    const resized = windowManagerReducer(state, {
      type: "set-bounds",
      bounds: small,
    });

    expect(resized.bounds).toEqual(small);

    for (const window of resized.windows) {
      expect(window.geometry.width).toBeLessThanOrEqual(small.width);
      expect(window.geometry.height).toBeLessThanOrEqual(small.height);
      expect(window.geometry.x).toBeGreaterThanOrEqual(0);
      expect(window.geometry.y).toBeGreaterThanOrEqual(0);
      expect(window.geometry.x + window.geometry.width).toBeLessThanOrEqual(small.width);
      expect(window.geometry.y + window.geometry.height).toBeLessThanOrEqual(small.height);
    }

    const same = windowManagerReducer(resized, {
      type: "set-bounds",
      bounds: small,
    });
    expect(same).toBe(resized);
  });

  it("resets windows but keeps the measured workspace", () => {
    const state = openTwo();
    const reset = windowManagerReducer(state, { type: "reset" });

    expect(reset.windows).toHaveLength(0);
    expect(reset.focusedId).toBeNull();
    expect(reset.closeConfirmId).toBeNull();
    expect(reset.nextWindowNumber).toBe(1);
    expect(reset.nextZIndex).toBe(1);
    expect(reset.bounds).toEqual(BOUNDS);
  });
});

describe("window markup", () => {
  it("renders one focused window per open app with labelled controls", () => {
    const markup = renderToStaticMarkup(
      <DesktopShell
        createRuntime={createMockRuntimeFactory()}
        xrayOpen={false}
        onToggleXRay={() => {}}
        onReset={() => {}}
        onShutDown={() => {}}
        initialWindows={[
          { appKind: "terminal", pid: 7 },
          { appKind: "notepad", pid: 9, title: "Notes" },
        ]}
      />,
    );

    expect(markup).toContain('data-has-windows="true"');
    expect(markup).toContain('aria-label="Open windows"');
    expect(markup).toContain('aria-label="Terminal window"');
    expect(markup).toContain('aria-label="Notes window"');
    expect(markup).toContain("PID 7");
    expect(markup).toContain("PID 9");
    expect(markup).toContain('aria-label="Minimize Terminal"');
    expect(markup).toContain('aria-label="Maximize Terminal"');
    expect(markup).toContain('aria-label="Close Terminal"');
    expect(markup).toContain('aria-label="Focus Terminal"');
    expect(markup).toContain('aria-label="Focus Notes"');
    expect(markup).toContain('aria-label="Notes window"');
    expect(markup).toContain('data-focused="true"');
  });

  it("renders the close confirmation and the terminated overlay", () => {
    const state = openTwo();
    const terminal = firstWindow(state);
    const confirmation = renderToStaticMarkup(
      <KernelProvider createRuntime={createMockRuntimeFactory()}>
        <Window window={terminal} bounds={BOUNDS} focused closeConfirm {...noopHandlers} />
      </KernelProvider>,
    );

    expect(confirmation).toContain('role="alertdialog"');
    expect(confirmation).toContain("will be terminated");
    expect(confirmation).toContain("Cancel");
    expect(confirmation).toContain("Close window");

    const terminatedState = windowManagerReducer(state, {
      type: "terminate",
      id: terminal.id,
      reason: "OOM: memory limit exceeded",
    });
    const terminated = renderToStaticMarkup(
      <KernelProvider createRuntime={createMockRuntimeFactory()}>
        <Window
          window={firstWindow(terminatedState)}
          bounds={BOUNDS}
          focused
          closeConfirm={false}
          {...noopHandlers}
        />
      </KernelProvider>,
    );

    expect(terminated).toContain('role="alert"');
    expect(terminated).toContain("Process terminated");
    expect(terminated).toContain("OOM: memory limit exceeded");
    expect(terminated).toContain('aria-label="Close terminated Terminal"');
    expect(terminated).not.toContain('aria-label="Minimize Terminal"');
  });

  it("marks maximised windows and keeps the restore control", () => {
    const maximizedState = windowManagerReducer(openTwo(), {
      type: "toggle-maximize",
      id: "window-1",
    });
    const markup = renderToStaticMarkup(
      <KernelProvider createRuntime={createMockRuntimeFactory()}>
        <Window
          window={firstWindow(maximizedState)}
          bounds={BOUNDS}
          focused
          closeConfirm={false}
          {...noopHandlers}
        />
      </KernelProvider>,
    );

    expect(markup).toContain('data-maximized="true"');
    expect(markup).toContain('aria-label="Restore Terminal"');
    expect(markup).not.toContain('aria-label="Maximize Terminal"');
  });

  it("labels minimised and terminated taskbar buttons distinctly", () => {
    const state = openTwo();
    const minimized = windowManagerReducer(state, {
      type: "minimize",
      id: "window-2",
    });
    const markup = renderTaskList(minimized);
    expect(markup).toContain('aria-label="Restore Notes"');
    expect(markup).toContain('data-minimized="true"');

    const terminated = windowManagerReducer(state, {
      type: "terminate",
      id: "window-1",
      reason: "killed",
    });
    const terminatedMarkup = renderTaskList(terminated);
    expect(terminatedMarkup).toContain('aria-label="Show terminated Terminal"');
    expect(terminatedMarkup).toContain('data-status="terminated"');
  });
});
