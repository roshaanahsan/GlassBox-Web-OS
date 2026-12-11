import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createMockScenarios } from "../../src/mocks/scenarios";
import type { KernelSnapshot, RuntimeSnapshot } from "../../src/shared/contracts";
import type { ControlActions } from "../../src/ui/xray/control-model";
import { ModeBadge } from "../../src/ui/xray/ModeBadge";
import { StatsHeader } from "../../src/ui/xray/StatsHeader";
import { cpuUtilisationPercent, formatPercent } from "../../src/ui/xray/stats";
import { XRayPanel } from "../../src/ui/xray/XRayPanel";
import { XRaySection } from "../../src/ui/xray/XRaySection";

const scenarios = createMockScenarios();

const controlActions: ControlActions = {
  pause() {},
  resume() {},
  step() {},
  setSpeed() {},
  setScheduler() {},
  setPageReplacement() {},
  injectChaos() {
    return { ok: true };
  },
};

function runtime(
  kernel: KernelSnapshot,
  paused = false,
  speed = 1,
): RuntimeSnapshot {
  return { paused, speed, kernel };
}

function renderPanel(
  kernel: KernelSnapshot,
  paused = false,
  speed = 1,
): string {
  return renderToStaticMarkup(
    <XRayPanel
      snapshot={runtime(kernel, paused, speed)}
      actions={controlActions}
      onClose={() => {}}
    />,
  );
}

describe("X-Ray shell", () => {
  it("renders the chrome, live stats, and section containers", () => {
    const markup = renderPanel(scenarios.apps.snapshot);

    expect(markup).toContain('aria-label="X-Ray panel"');
    expect(markup).toContain("X-Ray");
    expect(markup).toContain(">USER<");
    expect(markup).toContain("Tick");
    expect(markup).toContain(">12</dd>");
    expect(markup).toContain("92%");
    expect(markup).toContain("PID 1");
    expect(markup).toContain("0 out");
    expect(markup).toContain("Clear");
    expect(markup).toContain("Controls");
    expect(markup).toContain("Pause");
    expect(markup).toContain("CPU timeline");
    expect(markup).toContain("12 / 120 slices");
    expect(markup).toContain("Now t=12");
    expect(markup).toContain("Memory and swap");
    expect(markup).toContain("9 / 16 frames used");
    expect(markup).toContain(">FIFO<");
    expect(markup).toContain("Process states");
    expect(markup).toContain("5 processes · 1 running · 0 waiting");
    expect(markup).toContain('aria-label="Ready processes: 4"');
    expect(markup).toContain("▶");
    expect(markup).toContain("Kernel log");
    expect(markup).toContain("Deadlock graph");
    expect(markup).toContain("Running");
    expect(markup).toContain("1×");
    expect(markup).toContain("seq 20");
  });

  it("shows KERNEL mode with the active syscall from the snapshot", () => {
    const kernel: KernelSnapshot = {
      ...scenarios.apps.snapshot,
      mode: "KERNEL",
      activeSyscall: { pid: 3, name: "read", startedTick: 9 },
    };

    const markup = renderPanel(kernel);

    expect(markup).toContain(">KERNEL<");
    expect(markup).toContain("PID 3");
    expect(markup).toContain(">read<");
    expect(markup).toContain("Execution mode KERNEL, PID 3 in read");
  });

  it("reports a detected deadlock from the snapshot", () => {
    const markup = renderPanel(scenarios.deadlock.snapshot);

    expect(markup).toContain("Detected");
    expect(markup).toContain('data-deadlock="detected"');
  });

  it("reflects pause state and speed in the footer", () => {
    const markup = renderPanel(scenarios.apps.snapshot, true, 0.25);

    expect(markup).toContain("Paused");
    expect(markup).toContain("0.25×");
    expect(markup).toContain('data-state="paused"');
    expect(markup).toContain('role="status"');
  });

  it("becomes a modal dialog in drawer mode", () => {
    const markup = renderToStaticMarkup(
      <XRayPanel
        snapshot={runtime(scenarios.apps.snapshot)}
        actions={controlActions}
        onClose={() => {}}
        modal
      />,
    );

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain('aria-label="X-Ray panel"');
    expect(markup).toContain('role="status"');
  });
});

describe("mode badge", () => {
  it("does not invent a syscall when the snapshot has none", () => {
    const markup = renderToStaticMarkup(
      <ModeBadge mode="USER" activeSyscall={null} />,
    );

    expect(markup).toContain("USER");
    expect(markup).not.toContain("PID ");
  });
});

describe("stats selectors", () => {
  it("derives CPU utilisation from busy and idle ticks", () => {
    const stats = scenarios.apps.snapshot.stats;

    expect(cpuUtilisationPercent(stats)).toBe(92);
    expect(
      cpuUtilisationPercent({ ...stats, cpuBusyTicks: 0, cpuIdleTicks: 4 }),
    ).toBe(0);
    expect(
      cpuUtilisationPercent({ ...stats, cpuBusyTicks: 4, cpuIdleTicks: 0 }),
    ).toBe(100);
    expect(
      cpuUtilisationPercent({ ...stats, cpuBusyTicks: 0, cpuIdleTicks: 0 }),
    ).toBeNull();
  });

  it("formats unknown utilisation without inventing a number", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(42)).toBe("42%");
  });

  it("renders stats from the supplied snapshot", () => {
    const markup = renderToStaticMarkup(
      <StatsHeader kernel={scenarios.deadlock.snapshot} />,
    );

    expect(markup).toContain(">40</dd>");
    expect(markup).toContain("85%");
    expect(markup).toContain(">3</dd>");
    expect(markup).toContain("0 out");
    expect(markup).toContain("Idle");
    expect(markup).toContain("Detected");
  });
});

describe("X-Ray section", () => {
  it("renders live children instead of the empty state", () => {
    const markup = renderToStaticMarkup(
      <XRaySection eyebrow="Scheduler" title="CPU timeline">
        <span>live slices</span>
      </XRaySection>,
    );

    expect(markup).toContain("live slices");
    expect(markup).not.toContain("No data yet.");
  });

  it("falls back to a readable empty state", () => {
    const markup = renderToStaticMarkup(
      <XRaySection empty="No decisions yet." title="Kernel log" />,
    );

    expect(markup).toContain("No decisions yet.");
  });
});
