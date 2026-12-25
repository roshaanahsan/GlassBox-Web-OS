import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DesktopShell } from "../../src/App";
import { createMockKernel } from "../../src/mocks/mock-kernel";
import { createAppRuntime } from "../../src/runtime/runtime-controller";
import { AppLauncherMenu } from "../../src/ui/desktop/AppLauncher";
import { Dock } from "../../src/ui/desktop/Dock";
import { MenuBar } from "../../src/ui/desktop/MenuBar";
import { ResetDialog } from "../../src/ui/desktop/ResetDialog";
import { planLaunch } from "../../src/ui/desktop/launch-app";
import { WindowManagerProvider } from "../../src/ui/windows/WindowManagerProvider";
import {
  APP_LAUNCH_ORDER,
  createWindowManagerState,
  windowManagerReducer,
  type WindowManagerState,
} from "../../src/ui/windows/window-state";
import { taskButtonLabel } from "../../src/ui/windows/window-task-label";

function openApp(
  state: WindowManagerState,
  appKind: "terminal" | "notepad" | "calculator" | "files" | "task-manager",
  pid: number,
): WindowManagerState {
  return windowManagerReducer(state, {
    type: "open",
    window: { appKind, pid },
  });
}

function onlyWindow(state: WindowManagerState) {
  const window = state.windows[0];

  if (window === undefined) {
    throw new Error("expected an open window");
  }

  return window;
}

describe("taskbar", () => {
  it("shows the launcher, tick, X-Ray toggle, and reset controls", () => {
    const markup = renderToStaticMarkup(
      <WindowManagerProvider>
        <MenuBar
          activeTitle={null}
          tick={42}
          runningName={null}
          paused={false}
          theme="day"
          xrayOpen
          onToggleTheme={() => {}}
          onToggleXRay={() => {}}
          onOpenGuide={() => {}}
          onReset={() => {}}
          onOpenPower={() => {}}
        />
        <Dock onLaunch={() => {}} />
      </WindowManagerProvider>,
    );

    expect(markup).toContain('aria-label="Taskbar"');
    expect(markup).toContain('aria-label="Open app launcher"');
    expect(markup).toContain('aria-label="Kernel tick 42"');
    expect(markup).toContain('aria-label="Toggle X-Ray panel"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-label="Reset simulation"');
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain("No windows open");
  });

  it("renders the tick from its props", () => {
    const render = (tick: number) =>
      renderToStaticMarkup(
        <WindowManagerProvider>
          <MenuBar
            activeTitle={null}
            tick={tick}
            runningName={null}
            paused={false}
            theme="day"
            xrayOpen={false}
            onToggleTheme={() => {}}
            onToggleXRay={() => {}}
            onOpenGuide={() => {}}
            onReset={() => {}}
            onOpenPower={() => {}}
          />
        </WindowManagerProvider>,
      );

    expect(render(0)).toContain('aria-label="Kernel tick 0"');
    expect(render(314)).toContain('aria-label="Kernel tick 314"');
  });

  it("shows a launch error as an alert that can be dismissed", () => {
    const markup = renderToStaticMarkup(
      <WindowManagerProvider>
        <Dock
          onLaunch={() => {}}
          launchError="Process limit reached."
          onDismissLaunchError={() => {}}
        />
      </WindowManagerProvider>,
    );

    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Process limit reached.");
    expect(markup).toContain('aria-label="Dismiss launch error"');
  });
});

describe("app launcher", () => {
  it("lists all five apps with accessible menu items", () => {
    const markup = renderToStaticMarkup(<AppLauncherMenu onSelect={() => {}} />);

    expect(APP_LAUNCH_ORDER).toHaveLength(5);
    expect(markup).toContain('role="menu"');
    expect(markup).toContain('aria-label="Applications"');
    expect(markup).toContain("Terminal");
    expect(markup).toContain("Notepad");
    expect(markup).toContain("Calculator");
    expect(markup).toContain("File Explorer");
    expect(markup).toContain("Task Manager");
    expect(markup.match(/role="menuitem"/g)).toHaveLength(5);
  });
});

describe("reset confirmation", () => {
  it("explains what reset clears and offers both actions", () => {
    const markup = renderToStaticMarkup(<ResetDialog onCancel={() => {}} onConfirm={() => {}} />);

    expect(markup).toContain('role="alertdialog"');
    expect(markup).toContain("Reset simulation?");
    expect(markup).toContain("All windows, processes, memory, and logs");
    expect(markup).toContain("Cancel");
    expect(markup).toContain(">Reset</button>");
  });
});

describe("taskbar window buttons", () => {
  it("labels running, minimised, and terminated windows", () => {
    const running = openApp(createWindowManagerState(), "terminal", 7);
    const terminal = onlyWindow(running);

    expect(taskButtonLabel(terminal)).toBe("Focus Terminal");

    const minimized = windowManagerReducer(running, {
      type: "minimize",
      id: terminal.id,
    });
    expect(taskButtonLabel(onlyWindow(minimized))).toBe("Restore Terminal");

    const terminated = windowManagerReducer(running, {
      type: "terminate",
      id: terminal.id,
      reason: "killed",
    });
    expect(taskButtonLabel(onlyWindow(terminated))).toBe("Show terminated Terminal");
  });

  it("keeps every app in the dock and marks the open ones", () => {
    const markup = renderToStaticMarkup(
      <WindowManagerProvider
        initialWindows={[
          { appKind: "terminal", pid: 7 },
          { appKind: "notepad", pid: 9, title: "Notes" },
        ]}
      >
        <Dock onLaunch={() => {}} />
      </WindowManagerProvider>,
    );

    expect(markup).toContain('aria-label="Open Calculator"');
    expect(markup).toContain('aria-label="Open File Explorer"');
    expect(markup).not.toContain('aria-label="Open Terminal"');
    expect(markup).toContain('aria-label="Focus Terminal"');
    expect(markup).toContain('aria-label="Focus Notes"');
    expect(markup).toContain('data-status="running"');
    expect(markup).toContain('data-minimized="false"');
  });
});

describe("launch planning", () => {
  it("focuses a running app instead of spawning a duplicate", () => {
    const state = openApp(createWindowManagerState(), "notepad", 9);
    const window = onlyWindow(state);

    expect(planLaunch(state.windows, "notepad")).toEqual({
      type: "focus",
      windowId: window.id,
      minimized: false,
    });
  });

  it("restores a minimised app and spawns when the app is not running", () => {
    const state = openApp(createWindowManagerState(), "terminal", 7);
    const minimized = windowManagerReducer(state, {
      type: "minimize",
      id: onlyWindow(state).id,
    });

    expect(planLaunch(minimized.windows, "terminal")).toEqual({
      type: "focus",
      windowId: onlyWindow(state).id,
      minimized: true,
    });
    expect(planLaunch(minimized.windows, "calculator")).toEqual({
      type: "spawn",
    });
  });

  it("spawns again after the previous window was terminated", () => {
    const state = openApp(createWindowManagerState(), "files", 4);
    const terminated = windowManagerReducer(state, {
      type: "terminate",
      id: onlyWindow(state).id,
      reason: "killed",
    });

    expect(planLaunch(terminated.windows, "files")).toEqual({ type: "spawn" });
  });

  it("spawns through the client and opens a window with the returned PID", () => {
    const kernel = createMockKernel();
    kernel.boot();
    const runtime = createAppRuntime({
      kind: "mock",
      createKernel: () => kernel,
    });

    const result = runtime.spawnApp("notepad");
    expect(result.ok).toBe(true);

    if (!result.ok) {
      runtime.dispose();
      return;
    }

    const state = windowManagerReducer(createWindowManagerState(), {
      type: "open",
      window: { appKind: "notepad", pid: result.pid },
    });

    expect(state.windows).toHaveLength(1);
    expect(state.windows[0]?.pid).toBe(result.pid);
    expect(planLaunch(state.windows, "notepad").type).toBe("focus");
    runtime.dispose();
  });
});

describe("live tick wiring", () => {
  it("renders the snapshot tick inside the desktop shell", () => {
    const kernel = createMockKernel();
    kernel.boot();
    kernel.tick();
    kernel.tick();
    const runtime = createAppRuntime({
      kind: "mock",
      createKernel: () => kernel,
    });

    const markup = renderToStaticMarkup(
      <DesktopShell
        createRuntime={() => runtime}
        xrayOpen={false}
        onToggleXRay={() => {}}
        onReset={() => {}}
        onShutDown={() => {}}
      />,
    );

    expect(markup).toContain('aria-label="Kernel tick 2"');
    runtime.dispose();
  });

  it("resets the mock kernel back to tick zero", () => {
    const kernel = createMockKernel();
    kernel.boot();
    const runtime = createAppRuntime({
      kind: "mock",
      createKernel: () => kernel,
    });

    runtime.spawnApp("terminal");
    runtime.actions.reset();

    const snapshot = runtime.getSnapshot();
    expect(snapshot.kernel.tick).toBe(0);
    expect(snapshot.kernel.processes).toHaveLength(0);
    runtime.dispose();
  });
});
