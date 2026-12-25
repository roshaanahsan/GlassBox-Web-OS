import { render, screen } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";

import { DesktopShell } from "../../src/App";
import type { ClockTimers } from "../../src/runtime/clock-driver";
import type { AppKind } from "../../src/shared/contracts";
import type { OpenWindowInput } from "../../src/ui/windows/window-state";
import { createMockRuntimeFactory } from "./mock-runtime";

/** Interaction tests drive the shell; the clock never advances on its own. */
const NO_TIMERS: ClockTimers = {
  setTimeout: () => 0,
  clearTimeout: () => {},
};

export interface RenderDesktopOptions {
  xrayOpen?: boolean | undefined;
  initialWindows?: readonly OpenWindowInput[] | undefined;
  initialApps?: readonly AppKind[] | undefined;
  onToggleXRay?: (() => void) | undefined;
  onReset?: (() => void) | undefined;
}

export function renderDesktop(options: RenderDesktopOptions = {}) {
  const kernelOptions =
    options.initialApps === undefined
      ? { boot: true }
      : { boot: true, config: { initialApps: [...options.initialApps] } };

  return render(
    <DesktopShell
      createRuntime={createMockRuntimeFactory(kernelOptions, {
        timers: NO_TIMERS,
      })}
      xrayOpen={options.xrayOpen ?? false}
      onToggleXRay={options.onToggleXRay ?? (() => {})}
      onReset={options.onReset ?? (() => {})}
      onShutDown={() => {}}
      initialWindows={options.initialWindows}
    />,
  );
}

export function createUser(): UserEvent {
  return userEvent.setup({ delay: null });
}

export const APP_TITLE: Readonly<Record<AppKind, string>> = {
  terminal: "Terminal",
  notepad: "Notepad",
  calculator: "Calculator",
  files: "File Explorer",
  "task-manager": "Task Manager",
};

/** Open the launcher and choose one app by its visible menu title. */
export async function launchApp(user: UserEvent, kind: AppKind): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Open app launcher" }));
  await user.click(
    screen.getByRole("menuitem", {
      name: new RegExp(`^${APP_TITLE[kind]}`),
    }),
  );
}

export function windowOf(title: string): HTMLElement {
  return screen.getByLabelText(`${title} window`);
}
