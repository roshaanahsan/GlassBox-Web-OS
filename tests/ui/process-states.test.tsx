import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createMockScenarios } from "../../src/mocks/scenarios";
import type { ProcessSnapshot } from "../../src/shared/contracts";
import { ProcessStates } from "../../src/ui/xray/ProcessStates";

const scenarios = createMockScenarios();

function render(processes: readonly ProcessSnapshot[]): string {
  return renderToStaticMarkup(<ProcessStates processes={processes} />);
}

function chipCount(markup: string): number {
  return (markup.match(/aria-pressed="/g) ?? []).length;
}

describe("process state board", () => {
  it("places every process in exactly one of the five columns", () => {
    const processes = scenarios.deadlock.snapshot.processes;
    const markup = render(processes);

    expect(markup).toContain("7 processes · 0 running · 2 waiting");
    expect(markup).toContain('aria-label="New processes: 0"');
    expect(markup).toContain('aria-label="Ready processes: 5"');
    expect(markup).toContain('aria-label="Running processes: 0"');
    expect(markup).toContain('aria-label="Waiting processes: 2"');
    expect(markup).toContain('aria-label="Done processes: 0"');
    expect(chipCount(markup)).toBe(processes.length);

    for (const process of processes) {
      expect(
        (markup.match(new RegExp(`aria-label="${process.name}, PID ${process.pid}`, "g")) ??
          []).length,
      ).toBe(1);
    }
  });

  it("keeps the columns in lifecycle order", () => {
    const markup = render(scenarios.apps.snapshot.processes);
    const positions = ["New", "Ready", "Running", "Waiting", "Done"].map(
      (label) => markup.indexOf(`>${label}</h3>`),
    );

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
  });

  it("marks the running process with a glyph and current state, not just colour", () => {
    const markup = render(scenarios.apps.snapshot.processes);

    expect(markup).toContain('aria-label="Running processes: 1"');
    expect(markup).toContain('data-running="true"');
    expect(markup).toMatch(/data-running="true"[^>]*aria-current="true"/);
    expect(markup).toContain("▶");
    expect(markup).toContain("1 running");
  });

  it("shows a human-readable reason on every waiting chip", () => {
    const base = scenarios.deadlock.snapshot.processes[0] as ProcessSnapshot;
    const waiting: ProcessSnapshot[] = [
      {
        ...base,
        pid: 11,
        name: "Sleeper",
        state: "WAITING",
        waitingFor: { kind: "io", operation: "sleep", wakeAtTick: 55 },
      },
      {
        ...base,
        pid: 12,
        name: "Writer",
        state: "WAITING",
        waitingFor: {
          kind: "io",
          operation: "write",
          wakeAtTick: 60,
          path: "/notes.txt",
        },
      },
      {
        ...base,
        pid: 13,
        name: "Parent",
        state: "WAITING",
        waitingFor: { kind: "child", childPid: 21, wakeAtTick: 70 },
      },
      {
        ...base,
        pid: 14,
        name: "Stuck",
        state: "WAITING",
        waitingFor: { kind: "deadlock", cycle: [14, 15, 14] },
      },
      {
        ...base,
        pid: 15,
        name: "Queued",
        state: "WAITING",
        waitingFor: {
          kind: "resource",
          resourceId: "R3",
          holderPid: 14,
          queuePosition: 1,
        },
      },
    ];
    const markup = render(waiting);

    expect(markup).toContain('aria-label="Waiting processes: 5"');
    expect(markup).toContain(">sleep<");
    expect(markup).toContain(">I/O write<");
    expect(markup).toContain(">child 21<");
    expect(markup).toContain(">locked<");
    expect(markup).toContain(">needs R3<");
    expect(markup).toContain("sleeping until tick 55");
    expect(markup).toContain("I/O write /notes.txt, wakes at tick 60");
    expect(markup).toContain("waiting for child PID 21, wakes at tick 70");
    expect(markup).toContain("deadlock cycle PID 14 → PID 15 → PID 14");
    expect(markup).toContain(
      "needs Disk (R3), held by PID 14, queue position 2",
    );
  });

  it("shows exit details for done processes", () => {
    const markup = render(scenarios.recovery.snapshot.processes);

    expect(markup).toContain('aria-label="Done processes: 1"');
    expect(markup).toContain(">exit deadlock<");
    expect(markup).toContain("exit deadlock, code 139, finished at tick 42");
  });

  it("renders empty states and zero counts for an empty snapshot", () => {
    const markup = render([]);

    expect(markup).toContain("0 processes · 0 running · 0 waiting");
    expect(markup).toContain("No new processes");
    expect(markup).toContain("Ready queue empty");
    expect(markup).toContain("CPU idle");
    expect(markup).toContain("Nothing blocked");
    expect(markup).toContain("Nothing finished");
    expect(chipCount(markup)).toBe(0);
  });

  it("renders all 64 processes across the columns", () => {
    const base = scenarios.deadlock.snapshot.processes[0] as ProcessSnapshot;
    const states = ["NEW", "READY", "RUNNING", "WAITING", "DONE"] as const;
    const processes: ProcessSnapshot[] = Array.from({ length: 64 }, (_, index) => ({
      ...base,
      pid: index + 1,
      name: `Process ${index + 1}`,
      state: states[index % states.length] ?? "READY",
      waitingFor:
        index % states.length === 3
          ? { kind: "io", operation: "read", wakeAtTick: 100 + index }
          : null,
    }));
    const markup = render(processes);

    expect(chipCount(markup)).toBe(64);
    expect(markup).toContain("64 processes");
    expect(markup).toContain('aria-label="New processes: 13"');
    expect(markup).toContain('aria-label="Ready processes: 13"');
    expect(markup).toContain('aria-label="Running processes: 13"');
    expect(markup).toContain('aria-label="Waiting processes: 13"');
    expect(markup).toContain('aria-label="Done processes: 12"');
    expect(markup).toContain(">Process 64<");
  });
});
