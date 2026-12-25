// @vitest-environment jsdom
import "./rtl-setup";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App from "../../src/App";
import { SHUTDOWN_DURATION_MS } from "../../src/ui/desktop/ShutdownScreen";
import { createKernel } from "../../src/kernel/kernel";
import { createAppRuntime } from "../../src/runtime/runtime-controller";

const createRuntime = () => createAppRuntime({ createKernel: () => createKernel() });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function bootToDesktop() {
  render(<App createRuntime={createRuntime} />);
  wait(2000);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete window.glassboxHost;
});

describe("power", () => {
  it("asks first, and Escape or Cancel keeps the desktop running", () => {
    bootToDesktop();

    click("Shut down");
    const dialog = screen.getByRole("alertdialog", { name: "Shut down GlassBox?" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();

    click("Shut down");
    click("Cancel");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("main", { name: "Desktop workspace" })).not.toBeNull();
  });

  it("restarts through the boot screen", () => {
    bootToDesktop();
    click("Shut down");
    click("Restart");

    expect(screen.getByLabelText("Boot sequence")).not.toBeNull();
  });

  it("goes dark in a browser tab and turns on again", () => {
    bootToDesktop();
    click("Shut down");
    fireEvent.click(screen.getAllByRole("button", { name: "Shut down" }).at(-1)!);

    expect(screen.getByRole("status").textContent).toContain("Shutting down");
    expect(screen.queryByRole("main", { name: "Desktop workspace" })).toBeNull();

    wait(SHUTDOWN_DURATION_MS);
    click("Turn on GlassBox");
    expect(screen.getByLabelText("Boot sequence")).not.toBeNull();
  });

  it("closes the Windows app once the shutdown screen has played", () => {
    const powerOff = vi.fn();
    window.glassboxHost = { powerOff };
    bootToDesktop();
    click("Shut down");
    fireEvent.click(screen.getAllByRole("button", { name: "Shut down" }).at(-1)!);

    expect(powerOff).not.toHaveBeenCalled();
    wait(SHUTDOWN_DURATION_MS);
    expect(powerOff).toHaveBeenCalledTimes(1);
  });
});
