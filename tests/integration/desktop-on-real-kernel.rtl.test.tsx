// @vitest-environment jsdom
import "../ui/rtl-setup";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { DesktopShell } from "../../src/App";
import { createKernel } from "../../src/kernel/kernel";
import type { ClockTimers } from "../../src/runtime/clock-driver";
import { createAppRuntime } from "../../src/runtime/runtime-controller";

/** The whole desktop on the shipped kernel; ticks advance only when asked. */
function renderRealDesktop() {
  const timers: ClockTimers = { setTimeout: () => 0, clearTimeout: () => {} };
  const kernel = createKernel();
  const runtime = createAppRuntime({ kind: "real", createKernel: () => kernel, timers });

  render(
    <DesktopShell
      createRuntime={() => runtime}
      xrayOpen
      onToggleXRay={() => {}}
      onReset={() => {}}
      onShutDown={() => {}}
    />,
  );

  return {
    kernel,
    user: userEvent.setup({ delay: null }),
    tick(count: number) {
      act(() => {
        for (let index = 0; index < count; index += 1) {
          runtime.actions.step();
        }
      });
    },
  };
}

function appWindow(name: string) {
  return within(screen.getByLabelText(`${name} window`));
}

describe("desktop on the real kernel", () => {
  it("saves a Notepad file that Terminal can read back", async () => {
    const { user, tick } = renderRealDesktop();

    await user.click(screen.getByRole("button", { name: "Pause" }));
    await user.click(screen.getByRole("button", { name: "Open Notepad" }));
    tick(3);

    fireEvent.change(appWindow("Notepad").getByRole("textbox"), {
      target: { value: "written by a real process" },
    });
    await user.click(appWindow("Notepad").getByRole("button", { name: "Save file" }));
    expect(appWindow("Notepad").queryByRole("alert")).toBeNull();
    tick(3);

    await user.click(screen.getByRole("button", { name: "Open Terminal" }));
    await user.type(appWindow("Terminal").getByRole("textbox"), "cat /home/readme.txt{Enter}");

    expect(appWindow("Terminal").getByText(/written by a real process/)).not.toBeNull();
  });

  it("creates a folder in File Explorer while the process is off the CPU", async () => {
    const { user, tick } = renderRealDesktop();

    await user.click(screen.getByRole("button", { name: "Pause" }));
    await user.click(screen.getByRole("button", { name: "Open File Explorer" }));
    tick(2);
    await user.click(appWindow("File Explorer").getByRole("button", { name: "New folder" }));
    await user.type(appWindow("File Explorer").getByRole("textbox"), "lab{Enter}");

    expect(appWindow("File Explorer").getAllByText("lab").length).toBeGreaterThan(0);
  });

  it("kills a process from Terminal and shows its window as terminated", async () => {
    const { user, tick } = renderRealDesktop();

    await user.click(screen.getByRole("button", { name: "Pause" }));
    await user.click(screen.getByRole("button", { name: "Open Calculator" }));
    await user.click(screen.getByRole("button", { name: "Open Terminal" }));
    tick(1);
    await user.type(appWindow("Terminal").getByRole("textbox"), "kill 1{Enter}");
    tick(1);

    expect(await screen.findByLabelText("Close terminated Calculator")).not.toBeNull();
  });

  it("opens a window for an app started with spawn", async () => {
    const { user } = renderRealDesktop();

    await user.click(screen.getByRole("button", { name: "Open Terminal" }));
    await user.type(appWindow("Terminal").getByRole("textbox"), "spawn calculator{Enter}");

    expect(screen.getByLabelText("Calculator window")).not.toBeNull();
  });

  it("detects and recovers from a forced deadlock", async () => {
    const { kernel, user, tick } = renderRealDesktop();

    await user.click(screen.getByRole("button", { name: "Pause" }));
    await user.click(screen.getByRole("button", { name: "Force Deadlock" }));

    let detected = false;

    for (let index = 0; index < 40 && !detected; index += 1) {
      tick(1);
      detected = kernel.getSnapshot().kernel.deadlock.detected;
    }

    expect(detected).toBe(true);
    expect(screen.getByRole("button", { name: "Deadlock, needs attention" })).not.toBeNull();

    tick(10);
    expect(kernel.getSnapshot().kernel.deadlock.detected).toBe(false);
  });
});
