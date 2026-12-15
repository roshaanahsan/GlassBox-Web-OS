// @vitest-environment jsdom
import "./rtl-setup";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { createMockKernel } from "../../src/mocks/mock-kernel";
import { createMockScenarios } from "../../src/mocks/scenarios";
import type { KernelSnapshot, RuntimeSnapshot } from "../../src/shared/contracts";
import { Controls } from "../../src/ui/xray/Controls";
import type { ControlActions } from "../../src/ui/xray/control-model";
import { XRayPanel } from "../../src/ui/xray/XRayPanel";
import { createUser, launchApp, renderDesktop, windowOf } from "./rtl";

const scenarios = createMockScenarios();

function runtime(kernel: KernelSnapshot, paused = false, speed = 1): RuntimeSnapshot {
  return { paused, speed, kernel };
}

function noopActions(): ControlActions {
  return {
    pause: vi.fn(),
    resume: vi.fn(),
    step: vi.fn(),
    setSpeed: vi.fn(),
    setScheduler: vi.fn(),
    setPageReplacement: vi.fn(),
    injectChaos: vi.fn(() => ({ ok: true })),
  };
}

function panel(): HTMLElement {
  return screen.getByLabelText("X-Ray panel");
}

/** The footer status lives beside the mode badge and speed readout. */
function panelStatus(view: HTMLElement = panel()): string {
  const footer = within(view).getByLabelText("X-Ray status");

  return within(footer).getByRole("status").textContent ?? "";
}

describe("X-Ray controls", () => {
  it("pauses, steps one tick, resumes, and rewrites speed and policies", async () => {
    const user = createUser();

    renderDesktop({ xrayOpen: true });

    const view = panel();

    expect(panelStatus(view)).toContain("Running");
    expect((within(view).getByRole("button", { name: "Step" }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    await user.click(within(view).getByRole("button", { name: "Pause" }));

    expect(panelStatus(view)).toContain("Paused");
    expect(within(view).getByText("Paused: Step advances exactly one tick.")).not.toBeNull();
    expect(within(view).getByLabelText("Kernel tick 0")).not.toBeNull();

    await user.click(within(view).getByRole("button", { name: "Step" }));

    expect(within(view).getByLabelText("Kernel tick 1")).not.toBeNull();

    await user.click(within(view).getByRole("button", { name: "Resume" }));

    expect(panelStatus(view)).toContain("Running");

    const speed = within(view).getByLabelText("Speed") as HTMLInputElement;

    fireEvent.change(speed, { target: { value: "4" } });

    expect(speed.value).toBe("4");
    expect(within(view).getByText("4× · 125 ms/tick")).not.toBeNull();

    const scheduler = within(view).getByLabelText("Scheduler") as HTMLSelectElement;

    await user.selectOptions(scheduler, "PRIORITY");

    expect(scheduler.value).toBe("PRIORITY");

    const policy = within(view).getByLabelText("Page replacement") as HTMLSelectElement;

    await user.selectOptions(policy, "LRU");

    expect(policy.value).toBe("LRU");
    expect(within(view).getByLabelText("Page replacement policy: LRU")).not.toBeNull();
  });

  it("injects chaos, announces the result, and blocks a duplicate", async () => {
    const user = createUser();

    renderDesktop({ xrayOpen: true });

    const view = panel();

    await user.click(within(view).getByRole("button", { name: "Memory Leak" }));

    expect(
      within(view).getByText("Memory Leak injected. Watch the kernel log for the scenario."),
    ).not.toBeNull();
    expect(within(view).getByRole("button", { name: /^Memory Leak - unavailable/ })).toHaveProperty(
      "disabled",
      true,
    );
    expect(
      within(view).getByRole("button", { name: /^Memory Leak, PID \d+ · state/ }),
    ).not.toBeNull();

    await user.click(within(view).getByRole("button", { name: "Dismiss chaos message" }));

    expect(
      within(view).queryByText("Memory Leak injected. Watch the kernel log for the scenario."),
    ).toBeNull();
  });

  it("surfaces a failed injection as an alert and dismisses it", async () => {
    const user = createUser();
    const actions = noopActions();

    actions.injectChaos = vi.fn(() => ({
      ok: false as const,
      error: {
        code: "INVALID_STATE" as const,
        message: "Boot the kernel first.",
      },
    }));

    render(<Controls snapshot={runtime(scenarios.boot.snapshot)} actions={actions} />);

    await user.click(screen.getByRole("button", { name: "Fork Bomb" }));

    expect(screen.getByRole("alert").textContent).toContain("Boot the kernel first.");

    await user.click(screen.getByRole("button", { name: "Dismiss chaos message" }));

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("X-Ray panels", () => {
  it("pins a process and restores its window from the lifecycle lane", async () => {
    const user = createUser();

    renderDesktop({ xrayOpen: true });
    await launchApp(user, "terminal");

    const view = panel();
    const chip = within(view).getByRole("button", {
      name: /^Terminal, PID \d+ · state/,
    });

    await user.click(chip);

    expect(within(view).getByText(/^Terminal, PID \d+ · state \w+ · priority/)).not.toBeNull();

    await user.click(screen.getByLabelText("Minimize Terminal"));

    expect(screen.queryByLabelText("Terminal window")).toBeNull();

    await user.click(chip);

    expect(windowOf("Terminal")).not.toBeNull();
  });

  it("inspects a free memory frame and shows its details", async () => {
    const user = createUser();

    renderDesktop({ xrayOpen: true });

    const view = panel();
    const freeFrames = within(view).getAllByLabelText(/^Frame \d+: free$/);
    const frame = freeFrames[0];

    if (frame === undefined) {
      throw new Error("Expected at least one free memory frame.");
    }

    const label = frame.getAttribute("aria-label") ?? "";

    await user.click(frame);

    expect(within(view).getByText(label)).not.toBeNull();
  });

  it("filters the kernel log and explains an empty result", async () => {
    const user = createUser();
    const kernel = createMockKernel({ boot: true });

    render(
      <XRayPanel
        snapshot={kernel.getSnapshot()}
        actions={noopActions()}
        onClose={() => {}}
        events={kernel.getEvents()}
      />,
    );

    expect(screen.getByText(/Mock kernel booted/)).not.toBeNull();

    await user.selectOptions(screen.getByLabelText("Level"), "error");

    expect(screen.getByText("No events match these filters.")).not.toBeNull();

    await user.selectOptions(screen.getByLabelText("Level"), "all");

    expect(screen.getByText(/Mock kernel booted/)).not.toBeNull();
  });

  it("renders empty states before boot and announces the booting status", () => {
    const emptyKernel: KernelSnapshot = {
      ...scenarios.boot.snapshot,
      booted: false,
      cpuTimeline: [],
    };

    const { rerender } = render(
      <XRayPanel snapshot={runtime(emptyKernel)} actions={noopActions()} onClose={() => {}} />,
    );

    expect(
      screen.getByText("No CPU slices yet. The timeline fills as the kernel ticks."),
    ).not.toBeNull();
    expect(screen.getByText("No decisions logged yet.")).not.toBeNull();
    expect(screen.getByText("0 processes · 0 running · 0 waiting")).not.toBeNull();

    for (const state of [
      "No new processes",
      "Ready queue empty",
      "CPU idle",
      "Nothing blocked",
      "Nothing finished",
    ]) {
      expect(screen.getByText(state)).not.toBeNull();
    }

    expect(panel().getAttribute("aria-busy")).toBe("true");
    expect(panelStatus()).toContain("Booting");
    expect(screen.getByText(/Boot the kernel first/)).not.toBeNull();

    rerender(
      <XRayPanel
        snapshot={runtime({ ...emptyKernel, booted: true })}
        actions={noopActions()}
        onClose={() => {}}
      />,
    );

    expect(panel().getAttribute("aria-busy")).toBeNull();
    expect(panelStatus()).toContain("Running");
  });
});
