// @vitest-environment jsdom
import "./rtl-setup";

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Taskbar } from "../../src/ui/desktop/Taskbar";
import { WindowManagerProvider } from "../../src/ui/windows/WindowManagerProvider";
import { createUser, launchApp, renderDesktop, windowOf } from "./rtl";

function renderTaskbar(props: { launchError?: string; onDismissLaunchError?: () => void }) {
  return render(
    <WindowManagerProvider>
      <Taskbar
        xrayOpen={false}
        onToggleXRay={() => {}}
        onReset={() => {}}
        tick={12}
        launchError={props.launchError}
        onDismissLaunchError={props.onDismissLaunchError}
      />
    </WindowManagerProvider>,
  );
}

describe("taskbar interactions", () => {
  it("opens the launcher, moves through items with arrows, and restores focus on Escape", async () => {
    const user = createUser();

    renderDesktop();

    const trigger = screen.getByRole("button", {
      name: "Open app launcher",
    });

    await user.click(trigger);

    expect(screen.getByRole("menu", { name: "Applications" })).not.toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /^Terminal/ }));

    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /^Notepad/ }));

    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /^Task Manager/ }));

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("opens the launcher with ArrowDown and closes it on Tab", async () => {
    const user = createUser();

    renderDesktop();

    const trigger = screen.getByRole("button", {
      name: "Open app launcher",
    });

    trigger.focus();
    await user.keyboard("{ArrowDown}");

    expect(screen.getByRole("menu", { name: "Applications" })).not.toBeNull();

    await user.keyboard("{Tab}");

    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("launches an app from the menu and shows its taskbar button", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "calculator");

    expect(windowOf("Calculator")).not.toBeNull();
    expect(screen.getByLabelText("Focus Calculator")).not.toBeNull();
    expect(screen.getByLabelText("Kernel tick 0")).not.toBeNull();
  });

  it("toggles the X-Ray panel and confirms a reset before clearing windows", async () => {
    const user = createUser();
    const onToggleXRay = vi.fn();
    const onReset = vi.fn();

    renderDesktop({
      initialWindows: [{ appKind: "calculator", pid: 4 }],
      onToggleXRay,
      onReset,
    });

    await user.click(screen.getByRole("button", { name: "Toggle X-Ray panel" }));
    expect(onToggleXRay).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Reset simulation" }));

    const dialog = screen.getByRole("alertdialog", {
      name: "Reset simulation?",
    });

    expect(within(dialog).getByRole("button", { name: "Cancel" })).not.toBeNull();
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" }));

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByLabelText("Calculator window")).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Reset simulation" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Reset",
      }),
    );

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Calculator window")).toBeNull();
    expect(screen.getByText("No windows open")).not.toBeNull();
  });

  it("renders launch failures in a dismissible toast", async () => {
    const user = createUser();
    const onDismiss = vi.fn();

    renderTaskbar({
      launchError: "The process limit of 64 has been reached.",
      onDismissLaunchError: onDismiss,
    });

    const toast = screen.getByRole("alert");

    expect(toast.textContent).toContain("The process limit of 64 has been reached.");

    await user.click(screen.getByRole("button", { name: "Dismiss launch error" }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("renders an empty taskbar state without windows", () => {
    renderTaskbar({});
    expect(screen.getByText("No windows open")).not.toBeNull();
  });
});
