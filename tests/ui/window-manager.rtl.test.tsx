// @vitest-environment jsdom
import "./rtl-setup";

import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { createUser, launchApp, renderDesktop, windowOf } from "./rtl";

function focusedOn(title: string): boolean {
  return screen.getByLabelText(`Focus ${title}`).getAttribute("aria-pressed") === "true";
}

describe("window manager interactions", () => {
  it("focuses, minimises, and restores windows from the taskbar switcher", async () => {
    const user = createUser();

    renderDesktop({
      initialWindows: [
        { appKind: "terminal", pid: 7 },
        { appKind: "notepad", pid: 9 },
      ],
    });

    expect(focusedOn("Notepad")).toBe(true);
    expect(focusedOn("Terminal")).toBe(false);

    await user.click(screen.getByLabelText("Focus Terminal"));

    expect(focusedOn("Terminal")).toBe(true);
    expect(focusedOn("Notepad")).toBe(false);

    await user.click(screen.getByLabelText("Minimize Terminal"));

    expect(screen.queryByLabelText("Terminal window")).toBeNull();
    expect(screen.getByLabelText("Restore Terminal")).not.toBeNull();

    await user.click(screen.getByLabelText("Restore Terminal"));

    expect(focusedOn("Terminal")).toBe(true);
    expect(screen.getByLabelText("Maximize Terminal")).not.toBeNull();
  });

  it("maximises and restores without losing the window controls", async () => {
    const user = createUser();

    renderDesktop({
      initialWindows: [{ appKind: "terminal", pid: 7 }],
    });

    await user.click(screen.getByLabelText("Maximize Terminal"));

    expect(screen.getByLabelText("Restore Terminal")).not.toBeNull();
    expect(screen.queryByLabelText("Maximize Terminal")).toBeNull();

    await user.click(screen.getByLabelText("Restore Terminal"));

    expect(screen.getByLabelText("Maximize Terminal")).not.toBeNull();
  });

  it("asks before closing and returns focus with Escape or Cancel", async () => {
    const user = createUser();

    renderDesktop({
      initialWindows: [{ appKind: "terminal", pid: 7 }],
    });

    await user.click(screen.getByLabelText("Close Terminal"));

    const dialog = screen.getByRole("alertdialog", {
      name: "Close Terminal?",
    });

    expect(dialog.textContent).toContain("will be terminated");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).not.toBeNull();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByLabelText("Terminal window")).not.toBeNull();

    await user.click(screen.getByLabelText("Close Terminal"));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Cancel",
      }),
    );

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByLabelText("Terminal window")).not.toBeNull();
  });

  it("keeps the window and surfaces the syscall error when close fails", async () => {
    const user = createUser();

    renderDesktop({
      initialWindows: [{ appKind: "terminal", pid: 7 }],
    });

    await user.click(screen.getByLabelText("Close Terminal"));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Close window",
      }),
    );

    const alert = screen.getByRole("alert");

    expect(alert.textContent).toContain("PID 7 does not exist");
    expect(screen.getByLabelText("Terminal window")).not.toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Dismiss launch error" }));

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("closes a live process after confirmation", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "notepad");

    expect(windowOf("Notepad")).not.toBeNull();
    expect(focusedOn("Notepad")).toBe(true);

    await user.click(screen.getByLabelText("Close Notepad"));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Close window",
      }),
    );

    expect(screen.queryByLabelText("Notepad window")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("No windows open")).not.toBeNull();
  });

  it("opens each app once and focuses the existing window", async () => {
    const user = createUser();

    renderDesktop();

    await launchApp(user, "terminal");
    await launchApp(user, "calculator");

    expect(screen.getAllByLabelText("Terminal window")).toHaveLength(1);
    expect(focusedOn("Calculator")).toBe(true);
    expect(focusedOn("Terminal")).toBe(false);

    await launchApp(user, "terminal");

    expect(screen.getAllByLabelText("Terminal window")).toHaveLength(1);
    expect(focusedOn("Terminal")).toBe(true);
    expect(focusedOn("Calculator")).toBe(false);
  });
});
