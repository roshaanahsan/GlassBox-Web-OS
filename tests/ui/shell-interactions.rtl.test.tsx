// @vitest-environment jsdom
import "./rtl-setup";

import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createUser, launchApp, renderDesktop, windowOf } from "./rtl";

afterEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("dock", () => {
  it("launches, minimises, and restores an app from its icon", async () => {
    const user = createUser();

    renderDesktop();
    await user.click(screen.getByRole("button", { name: "Open Calculator" }));
    expect(windowOf("Calculator")).not.toBeNull();

    await user.click(screen.getByLabelText("Minimize Calculator"));
    expect(screen.queryByLabelText("Calculator window")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Restore Calculator" }));
    expect(windowOf("Calculator")).not.toBeNull();
  });

  it("keeps what was typed while a window is minimised", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "calculator");
    await user.click(within(windowOf("Calculator")).getByRole("button", { name: "7" }));
    await user.click(screen.getByLabelText("Minimize Calculator"));
    await user.click(screen.getByRole("button", { name: "Restore Calculator" }));

    expect(within(windowOf("Calculator")).getByRole("status", { name: /7/ })).not.toBeNull();
  });
});

describe("menu bar", () => {
  it("switches between day and night and remembers the choice", async () => {
    const user = createUser();

    renderDesktop();
    const before = document.documentElement.dataset.theme;
    await user.click(screen.getByRole("button", { name: /^Switch to (day|night)$/ }));

    const after = document.documentElement.dataset.theme;
    expect(after).not.toBe(before);
    expect(localStorage.getItem("glassbox-appearance")).toBe(after);
  });

  it("opens the guide and closes it with Escape", async () => {
    const user = createUser();

    renderDesktop();
    await user.click(screen.getByRole("button", { name: "Open guide" }));
    expect(screen.getByRole("dialog", { name: "Guide" })).not.toBeNull();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Guide" })).toBeNull();
  });
});

describe("keyboard shortcuts", () => {
  it("pauses with P, steps with a full stop, and toggles X-Ray with X", async () => {
    const user = createUser();
    const onToggleXRay = vi.fn();

    renderDesktop({ onToggleXRay });
    await user.keyboard("p");
    expect(screen.getByText("Paused")).not.toBeNull();

    await user.keyboard(".");
    expect(screen.getByLabelText("Kernel tick 1")).not.toBeNull();

    await user.keyboard("x");
    expect(onToggleXRay).toHaveBeenCalledTimes(1);
  });

  it("leaves the keys alone while someone is typing", async () => {
    const user = createUser();

    renderDesktop();
    await launchApp(user, "terminal");
    await user.type(within(windowOf("Terminal")).getByRole("textbox"), "px");

    expect(screen.queryByText("Paused")).toBeNull();
  });
});
