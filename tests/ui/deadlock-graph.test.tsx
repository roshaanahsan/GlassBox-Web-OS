import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createMockScenarios } from "../../src/mocks/scenarios";
import { MAX_PROCESSES } from "../../src/shared/constants";
import type { KernelSnapshot, ProcessSnapshot, ResourceSnapshot } from "../../src/shared/contracts";
import {
  computeGraphLayout,
  GRAPH_VIEW_SIZE,
  RESOURCE_NODE_HALF_SIZE,
} from "../../src/ui/xray/deadlock-graph";
import { DeadlockGraph } from "../../src/ui/xray/DeadlockGraph";

const scenarios = createMockScenarios();

function renderGraph(snapshot: KernelSnapshot, tick = snapshot.tick): string {
  return renderToStaticMarkup(
    <DeadlockGraph
      processes={snapshot.processes}
      resources={snapshot.resources}
      deadlock={snapshot.deadlock}
      tick={tick}
    />,
  );
}

function processFixture(pid: number): ProcessSnapshot {
  return {
    pid,
    parentPid: null,
    name: `Process ${pid}`,
    kind: "calculator",
    state: "READY",
    priority: 2,
    arrivalTick: 0,
    burstTicks: 3,
    remainingTicks: 0,
    quantumUsed: 0,
    memoryRequestedMB: 64,
    residentPages: 1,
    swappedPages: 0,
    cpuTicks: 0,
    waitTicks: 0,
    heldResources: [],
    waitingFor: null,
    openFileCount: 0,
    exitReason: null,
    exitCode: null,
    finishedAtTick: null,
    lastTransitionTick: 0,
  };
}

function resourceFixture(
  id: ResourceSnapshot["id"],
  name: string,
  holders: readonly number[] = [],
  waiters: readonly number[] = [],
): ResourceSnapshot {
  return {
    id,
    name,
    capacity: 1,
    holders: [...holders],
    waiters: [...waiters],
  };
}

describe("deadlock graph", () => {
  it("renders a neutral graph when no process holds or requests a resource", () => {
    const markup = renderGraph(scenarios.boot.snapshot);

    expect(markup).toContain('aria-label="Deadlock graph"');
    expect(markup).toContain(">CLEAR<");
    expect(markup).not.toContain(">DEADLOCK<");
    expect(markup).toContain("No resource activity yet");
    expect((markup.match(/data-node="resource"/g) ?? []).length).toBe(3);
    expect(markup).not.toContain('data-node="process"');
    expect(markup).not.toContain("data-edge=");
    expect(markup).toContain(`viewBox="0 0 ${GRAPH_VIEW_SIZE} ${GRAPH_VIEW_SIZE}"`);
  });

  it("draws assignment and request edges from the deadlock fixture", () => {
    const markup = renderGraph(scenarios.deadlock.snapshot);

    expect(markup).toContain(">DEADLOCK<");
    expect(markup).toContain("Freeze ends at t=42 - 2 ticks left");
    expect((markup.match(/data-node="process"/g) ?? []).length).toBe(2);
    expect((markup.match(/data-node="resource"/g) ?? []).length).toBe(3);
    expect((markup.match(/data-edge="assignment"/g) ?? []).length).toBe(2);
    expect((markup.match(/data-edge="request"/g) ?? []).length).toBe(2);
    expect((markup.match(/data-edge="assignment"[^>]*data-cycle="true"/g) ?? []).length).toBe(2);
    expect((markup.match(/data-edge="request"[^>]*data-cycle="true"/g) ?? []).length).toBe(2);

    expect(markup).toContain('data-node="process" data-pid="6" data-cycle="true"');
    expect(markup).toContain('data-node="resource" data-resource="R2" data-cycle="true"');
    expect(markup).toContain('data-node="resource" data-resource="R3"');
    expect(markup).not.toContain('data-node="resource" data-resource="R3" data-cycle');
  });

  it("announces the deadlock, its cycle, freeze, and victim in text", () => {
    const markup = renderGraph(scenarios.deadlock.snapshot);

    expect(markup).toContain("Deadlock detected at t=39");
    expect(markup).toContain("PID 6 (Deadlock A)");
    expect(markup).toContain("PID 7 (Deadlock B)");
    expect(markup).toContain("Victim: PID 7.");
    expect(markup).toContain("PID 6 Deadlock A holds R1 (Printer), waits for R2 (Scanner).");
    expect(markup).toContain("PID 7 Deadlock B holds R2 (Scanner), waits for R1 (Printer).");
    expect(markup).toContain(
      'aria-label="PID 6, Deadlock A, WAITING; holds R1 (Printer); waits for R2 (Scanner)"',
    );
    expect(markup).toContain('aria-label="R1, Printer; held by PID 6; waiters PID 7"');
  });

  it("counts the freeze down and switches to recovery wording at the deadline", () => {
    expect(renderGraph(scenarios.deadlock.snapshot, 39)).toContain(
      "Freeze ends at t=42 - 3 ticks left",
    );
    expect(renderGraph(scenarios.deadlock.snapshot, 41)).toContain(
      "Freeze ends at t=42 - 1 tick left",
    );
    expect(renderGraph(scenarios.deadlock.snapshot, 42)).toContain("Recovery due at t=42");
  });

  it("returns to a neutral state after recovery", () => {
    const markup = renderGraph(scenarios.recovery.snapshot);

    expect(markup).not.toContain(">DEADLOCK<");
    expect(markup).toContain(">CLEAR<");
    expect(markup).not.toContain('data-cycle="true"');
    expect(markup).not.toContain("Deadlock cycle");
    expect(markup).not.toContain('data-node="process"');
    expect(markup).toContain("No deadlock detected. Last cycle recovered at t=42. Victim: PID 6.");
  });

  it("keeps 64 process nodes and 3 resource nodes apart without labels", () => {
    const pids = Array.from({ length: MAX_PROCESSES }, (_, index) => index + 1);
    const layout = computeGraphLayout(pids, ["R1", "R2", "R3"]);
    const points = pids.map((pid) => layout.processPositions.get(pid));

    for (const point of points) {
      expect(point).toBeDefined();
    }

    for (let left = 0; left < pids.length; left += 1) {
      const first = points[left];
      const secondPoint = points[left + 1];

      if (first && secondPoint) {
        expect(Math.hypot(secondPoint.x - first.x, secondPoint.y - first.y)).toBeGreaterThan(
          layout.processRadius * 2,
        );
      }

      for (let right = left + 1; right < pids.length; right += 1) {
        const a = points[left];
        const b = points[right];

        if (!a || !b) {
          continue;
        }

        const distance = Math.hypot(b.x - a.x, b.y - a.y);

        expect(distance).toBeGreaterThanOrEqual(layout.processRadius * 2);
      }
    }

    for (const point of points) {
      if (!point) {
        continue;
      }

      expect(point.x).toBeGreaterThanOrEqual(layout.processRadius);
      expect(point.x).toBeLessThanOrEqual(GRAPH_VIEW_SIZE - layout.processRadius);
      expect(point.y).toBeGreaterThanOrEqual(layout.processRadius);
      expect(point.y).toBeLessThanOrEqual(GRAPH_VIEW_SIZE - layout.processRadius);

      for (const resourceId of ["R1", "R2", "R3"] as const) {
        const resourcePoint = layout.resourcePositions.get(resourceId);

        expect(resourcePoint).toBeDefined();

        if (resourcePoint) {
          expect(Math.hypot(resourcePoint.x - point.x, resourcePoint.y - point.y)).toBeGreaterThan(
            layout.processRadius + RESOURCE_NODE_HALF_SIZE,
          );
        }
      }
    }

    const processes = pids.map((pid) => processFixture(pid));
    const resources = [
      resourceFixture("R1", "Printer", pids),
      resourceFixture("R2", "Scanner"),
      resourceFixture("R3", "Disk"),
    ];
    const markup = renderToStaticMarkup(
      <DeadlockGraph
        processes={processes}
        resources={resources}
        deadlock={scenarios.boot.snapshot.deadlock}
        tick={0}
      />,
    );

    expect((markup.match(/data-node="process"/g) ?? []).length).toBe(MAX_PROCESSES);
    expect((markup.match(/data-edge="assignment"/g) ?? []).length).toBe(MAX_PROCESSES);
    expect(markup).not.toContain("data-label-pid");
    expect(markup).toContain("1 of 3 resources held; 0 processes waiting.");
  });
});
