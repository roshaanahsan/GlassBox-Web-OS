import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { createMockKernel } from "../../src/mocks/mock-kernel";
import { createMockScenarios } from "../../src/mocks/scenarios";
import { createRuntimeController } from "../../src/runtime/runtime-controller";
import type { KernelSnapshot, ProcessSnapshot, RuntimeSnapshot } from "../../src/shared/contracts";
import { ControlsView, type ControlsViewProps } from "../../src/ui/xray/Controls";
import {
  applyPageReplacement,
  applyScheduler,
  applySpeed,
  chaosControls,
  feedbackForChaos,
  formatSpeedLabel,
  type ControlActions,
} from "../../src/ui/xray/control-model";

const scenarios = createMockScenarios();

function runtime(kernel: KernelSnapshot, paused = false, speed = 1): RuntimeSnapshot {
  return { paused, speed, kernel };
}

function createActions(): ControlActions {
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

function renderControls(
  snapshot: RuntimeSnapshot,
  feedback: ControlsViewProps["feedback"] = null,
): string {
  return renderToStaticMarkup(
    <ControlsView
      snapshot={snapshot}
      actions={createActions()}
      feedback={feedback}
      onChaos={() => {}}
      onDismissFeedback={() => {}}
    />,
  );
}

function processOfKind(kind: ProcessSnapshot["kind"]): ProcessSnapshot {
  const template = scenarios.apps.snapshot.processes[0];

  if (template === undefined) {
    throw new Error("The apps fixture must contain at least one process.");
  }

  return {
    ...template,
    pid: 99,
    name: kind,
    kind,
    state: "RUNNING",
    heldResources: [],
    waitingFor: null,
  };
}

function disabledButton(markup: string, label: string): boolean {
  const pattern = new RegExp(
    `<button[^>]*disabled=""[^>]*>${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</button>`,
  );
  return pattern.test(markup);
}

describe("formatSpeedLabel", () => {
  it("uses the clock driver delay for the label", () => {
    expect(formatSpeedLabel(1)).toBe("1\u00d7 \u00b7 500 ms/tick");
    expect(formatSpeedLabel(0.25)).toBe("0.25\u00d7 \u00b7 2000 ms/tick");
    expect(formatSpeedLabel(8)).toBe("8\u00d7 \u00b7 62.5 ms/tick");
    expect(formatSpeedLabel(3)).toBe("3\u00d7 \u00b7 ~167 ms/tick");
  });
});

describe("ControlsView", () => {
  it("renders the running state, speed, policy selects, and chaos buttons", () => {
    const markup = renderControls(runtime(scenarios.boot.snapshot));

    expect(markup).toContain(">Pause<");
    expect(markup).toContain("Pause to enable single-step.");
    expect(markup).toContain('type="range"');
    expect(markup).toContain('min="0.25"');
    expect(markup).toContain('max="8"');
    expect(markup).toContain('step="0.25"');
    expect(markup).toContain("1\u00d7 \u00b7 500 ms/tick");
    expect(markup).toContain("Scheduler");
    expect(markup).toContain("Round Robin (RR)");
    expect(markup).toContain("Priority");
    expect(markup).toContain("Shortest Job First (SJF)");
    expect(markup).toContain("Page replacement");
    expect(markup).toContain("FIFO - first in, first out");
    expect(markup).toContain("LRU - least recently used");
    expect(markup).toContain("Memory Leak");
    expect(markup).toContain("Fork Bomb");
    expect(markup).toContain("Force Deadlock");
    expect(disabledButton(markup, "Step")).toBe(true);
  });

  it("shows Resume and enables Step only while the snapshot is paused", () => {
    const paused = renderControls(runtime(scenarios.boot.snapshot, true, 0.25));

    expect(paused).toContain(">Resume<");
    expect(paused).toContain("Paused: Step advances exactly one tick.");
    expect(paused).toContain("0.25\u00d7 \u00b7 2000 ms/tick");
    expect(disabledButton(paused, "Step")).toBe(false);
  });

  it("reflects the selected scheduler and page replacement policy", () => {
    const kernel: KernelSnapshot = {
      ...scenarios.boot.snapshot,
      scheduler: {
        ...scenarios.boot.snapshot.scheduler,
        algorithm: "PRIORITY",
      },
      memory: {
        ...scenarios.boot.snapshot.memory,
        policy: "LRU",
      },
    };

    const markup = renderControls(runtime(kernel));

    expect(markup).toMatch(/<option value="PRIORITY" selected="">Priority<\/option>/);
    expect(markup).toMatch(/<option value="LRU" selected="">LRU - least recently used<\/option>/);
  });

  it("disables Memory Leak while a leak owns a live process", () => {
    const kernel: KernelSnapshot = {
      ...scenarios.boot.snapshot,
      processes: [processOfKind("memory-leak")],
    };

    const markup = renderControls(runtime(kernel));

    expect(disabledButton(markup, "Memory Leak")).toBe(true);
    expect(disabledButton(markup, "Fork Bomb")).toBe(false);
    expect(disabledButton(markup, "Force Deadlock")).toBe(false);
    expect(markup).toContain("Memory Leak: A Memory Leak scenario is already active.");
  });

  it("disables Fork Bomb while a fork bomb owns a live process", () => {
    const kernel: KernelSnapshot = {
      ...scenarios.boot.snapshot,
      processes: [processOfKind("fork-bomb")],
    };

    const markup = renderControls(runtime(kernel));

    expect(disabledButton(markup, "Fork Bomb")).toBe(true);
    expect(disabledButton(markup, "Memory Leak")).toBe(false);
    expect(markup).toContain("Fork Bomb: A Fork Bomb scenario is already active.");
  });

  it("disables Force Deadlock while a deadlock is being handled", () => {
    const markup = renderControls(runtime(scenarios.deadlock.snapshot));

    expect(disabledButton(markup, "Force Deadlock")).toBe(true);
    expect(markup).toContain("A deadlock is already being handled.");
  });

  it("disables Force Deadlock while R1 or R2 is busy", () => {
    const kernel: KernelSnapshot = {
      ...scenarios.boot.snapshot,
      resources: scenarios.boot.snapshot.resources.map((resource) =>
        resource.id === "R1" ? { ...resource, holders: [1] } : resource,
      ),
    };

    const markup = renderControls(runtime(kernel));

    expect(disabledButton(markup, "Force Deadlock")).toBe(true);
    expect(markup).toContain("R1 and R2 must both be free.");
  });

  it("disables every chaos action before boot", () => {
    const kernel: KernelSnapshot = {
      ...scenarios.boot.snapshot,
      booted: false,
    };

    const markup = renderControls(runtime(kernel));

    expect(disabledButton(markup, "Memory Leak")).toBe(true);
    expect(disabledButton(markup, "Fork Bomb")).toBe(true);
    expect(disabledButton(markup, "Force Deadlock")).toBe(true);
    expect(markup).toContain("Boot the kernel first.");
  });

  it("renders chaos success as a status and failure as an alert", () => {
    const success = renderControls(runtime(scenarios.boot.snapshot), {
      tone: "success",
      message: "Memory Leak injected. Watch the kernel log for the scenario.",
    });
    const failure = renderControls(runtime(scenarios.boot.snapshot), {
      tone: "error",
      message: "A Memory Leak scenario is already active.",
    });

    expect(success).toContain('role="status"');
    expect(success).toContain("Memory Leak injected.");
    expect(failure).toContain('role="alert"');
    expect(failure).toContain("A Memory Leak scenario is already active.");
  });
});

describe("control action model", () => {
  it("turns a successful injection into a success message", () => {
    const injectChaos = vi.fn(() => ({ ok: true }));
    const feedback = feedbackForChaos({ injectChaos }, "fork-bomb");

    expect(injectChaos).toHaveBeenCalledWith("fork-bomb");
    expect(feedback).toEqual({
      tone: "success",
      message: "Fork Bomb injected. Watch the kernel log for the scenario.",
    });
  });

  it("surfaces the ActionResult error unchanged", () => {
    const feedback = feedbackForChaos(
      {
        injectChaos: () => ({
          ok: false,
          error: {
            code: "INVALID_STATE",
            message: "A Fork Bomb scenario is already active.",
          },
        }),
      },
      "fork-bomb",
    );

    expect(feedback).toEqual({
      tone: "error",
      message: "A Fork Bomb scenario is already active.",
    });
  });

  it("falls back to a readable message when the result has no error", () => {
    const feedback = feedbackForChaos({ injectChaos: () => ({ ok: false }) }, "force-deadlock");

    expect(feedback).toEqual({
      tone: "error",
      message: "Force Deadlock could not be injected.",
    });
  });

  it("forwards valid scheduler, policy, and speed values only", () => {
    const scheduler = vi.fn();
    const policy = vi.fn();
    const speed = vi.fn();

    applyScheduler({ setScheduler: scheduler }, "PRIORITY");
    applyScheduler({ setScheduler: scheduler }, "NOT_A_SCHEDULER");
    applyPageReplacement({ setPageReplacement: policy }, "LRU");
    applyPageReplacement({ setPageReplacement: policy }, "CLOCK");
    applySpeed({ setSpeed: speed }, "4");
    applySpeed({ setSpeed: speed }, "NaN");
    applySpeed({ setSpeed: speed }, "0");

    expect(scheduler).toHaveBeenCalledTimes(1);
    expect(scheduler).toHaveBeenCalledWith("PRIORITY");
    expect(policy).toHaveBeenCalledTimes(1);
    expect(policy).toHaveBeenCalledWith("LRU");
    expect(speed).toHaveBeenCalledTimes(1);
    expect(speed).toHaveBeenCalledWith(4);
  });

  it("switches the mock scheduler and policy immediately with log events", () => {
    const kernel = createMockKernel({ boot: true });

    kernel.setScheduler("PRIORITY");
    kernel.setPageReplacement("LRU");

    const snapshot = kernel.getSnapshot().kernel;
    const events = kernel.getEvents();

    expect(snapshot.scheduler.algorithm).toBe("PRIORITY");
    expect(snapshot.memory.policy).toBe("LRU");
    expect(
      events.some((event) => event.type === "scheduler:changed" && event.payload.to === "PRIORITY"),
    ).toBe(true);
    expect(
      events.some((event) => event.type === "memory:policy-changed" && event.payload.to === "LRU"),
    ).toBe(true);
    expect(
      events.some((event) => event.type === "kernel:log" && event.payload.source === "scheduler"),
    ).toBe(true);
  });

  it("steps exactly once through the runtime action while paused", () => {
    const kernel = createMockKernel({ boot: true });
    const runtimeController = createRuntimeController({
      kernel,
      timers: {
        setTimeout: () => 0,
        clearTimeout: () => {},
      },
    });

    runtimeController.start();
    runtimeController.pause();
    const before = runtimeController.getSnapshot().kernel.tick;

    runtimeController.step();

    expect(runtimeController.getSnapshot().paused).toBe(true);
    expect(runtimeController.getSnapshot().kernel.tick).toBe(before + 1);
    runtimeController.dispose();
  });

  it("handles success and failure from the live mock kernel", () => {
    const kernel = createMockKernel({ boot: true });

    const injected = feedbackForChaos(kernel, "memory-leak");
    const duplicate = feedbackForChaos(kernel, "memory-leak");

    expect(injected.tone).toBe("success");
    expect(duplicate).toEqual({
      tone: "error",
      message: "A Memory Leak scenario is already active.",
    });
    expect(
      kernel
        .getSnapshot()
        .kernel.processes.some(
          (process) => process.kind === "memory-leak" && process.state !== "DONE",
        ),
    ).toBe(true);
  });

  it("reset clears the deadlock, policies, and chaos availability", () => {
    const kernel = createMockKernel({ boot: true });

    kernel.spawnApp("terminal");
    kernel.setScheduler("SJF");
    kernel.setPageReplacement("LRU");
    expect(kernel.injectChaos("force-deadlock").ok).toBe(true);

    let snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.deadlock.detected).toBe(true);
    expect(
      chaosControls(snapshot).find((control) => control.kind === "force-deadlock")?.disabled,
    ).toBe(true);

    kernel.reset("test");
    snapshot = kernel.getSnapshot().kernel;

    expect(snapshot.deadlock.detected).toBe(false);
    expect(snapshot.deadlock.freezeUntilTick).toBeNull();
    expect(snapshot.scheduler.algorithm).toBe("ROUND_ROBIN");
    expect(snapshot.memory.policy).toBe("FIFO");
    expect(chaosControls(snapshot).every((control) => !control.disabled)).toBe(true);
  });
});
