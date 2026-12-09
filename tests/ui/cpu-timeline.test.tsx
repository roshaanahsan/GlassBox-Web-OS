import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createMockScenarios } from "../../src/mocks/scenarios";
import { CPU_TIMELINE_LIMIT } from "../../src/shared/constants";
import type { CpuSlice, ProcessSnapshot } from "../../src/shared/contracts";
import { pidColor, pidColorIndex } from "../../src/ui/pid-color";
import { CpuTimeline } from "../../src/ui/xray/CpuTimeline";

const scenarios = createMockScenarios();
const apps = scenarios.apps.snapshot;

function render(
  slices: readonly CpuSlice[],
  processes: readonly ProcessSnapshot[] = apps.processes,
  tick = apps.tick,
): string {
  return renderToStaticMarkup(
    <CpuTimeline slices={slices} processes={processes} tick={tick} />,
  );
}

describe("CPU timeline", () => {
  it("renders one block per tick and keeps only the newest 120 slices", () => {
    const slices: CpuSlice[] = Array.from(
      { length: CPU_TIMELINE_LIMIT + 10 },
      (_, index) => ({
        tick: index,
        pid: index % 4 === 0 ? null : (index % 3) + 1,
      }),
    );

    const markup = render(slices, apps.processes, CPU_TIMELINE_LIMIT + 9);

    expect((markup.match(/role="img"/g) ?? []).length).toBe(
      CPU_TIMELINE_LIMIT,
    );
    expect(markup).toContain("120 / 120 slices");
    expect(markup).toContain("Tick 10:");
    expect(markup).not.toContain("Tick 9:");
    expect(markup).toContain("Now t=129");
  });

  it("marks the slice matching the current tick exactly once", () => {
    const slices: CpuSlice[] = [
      { tick: 1, pid: 1 },
      { tick: 2, pid: null },
      { tick: 3, pid: 2 },
    ];

    const markup = render(slices, apps.processes, 3);

    expect((markup.match(/data-current="true"/g) ?? []).length).toBe(1);
    expect(markup).toContain(
      'aria-label="Tick 3: Calculator, PID 2, READY"',
    );
    expect(markup).toContain('aria-current="true"');
    expect(markup).toContain("Now t=3");
  });

  it("maps legend colours to live process names and PIDs", () => {
    const markup = render(apps.cpuTimeline, apps.processes, apps.tick);

    expect(markup).toContain("Task Manager");
    expect(markup).toContain("Calculator");
    expect(markup).toContain("Terminal");
    expect(markup).toContain("PID 1");
    expect(markup).toContain(pidColor(1));
    expect(markup).toContain(pidColor(3));
    expect(markup).toContain(">Idle<");
  });

  it("shows an empty state before the first slice", () => {
    const markup = render([], [], 0);

    expect(markup).toContain("No CPU slices yet.");
    expect(markup).not.toContain('role="img"');
  });

  it("renders idle slices with a label and a distinct hatch", () => {
    const markup = render([{ tick: 4, pid: null }], apps.processes, 4);

    expect(markup).toContain('data-idle="true"');
    expect(markup).toContain("Tick 4: Idle");
    expect(markup).toContain(">Idle<");
  });

  it("falls back to the PID when the process left the snapshot", () => {
    const markup = render([{ tick: 5, pid: 99 }], apps.processes, 5);

    expect(markup).toContain("Tick 5: PID 99");
    expect(markup).toContain("PID 99");
  });
});

describe("PID palette", () => {
  it("wraps every PID into the twelve stable colour slots", () => {
    expect(pidColorIndex(0)).toBe(0);
    expect(pidColorIndex(12)).toBe(0);
    expect(pidColorIndex(13)).toBe(1);
    expect(pidColorIndex(-1)).toBe(11);
    expect(pidColor(1)).toBe("var(--pid-color-1)");
  });
});
