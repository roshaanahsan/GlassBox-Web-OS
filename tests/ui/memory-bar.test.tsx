import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createMockScenarios } from "../../src/mocks/scenarios";
import type {
  FrameSnapshot,
  MemorySnapshot,
  ProcessSnapshot,
} from "../../src/shared/contracts";
import { pidColor } from "../../src/ui/pid-color";
import { MemoryBar } from "../../src/ui/xray/MemoryBar";

const scenarios = createMockScenarios();
const pressure = scenarios["memory-pressure"].snapshot;

function render(
  memory: MemorySnapshot = pressure.memory,
  processes: readonly ProcessSnapshot[] = pressure.processes,
): string {
  return renderToStaticMarkup(
    <MemoryBar memory={memory} processes={processes} />,
  );
}

function frame(
  index: number,
  overrides: Partial<FrameSnapshot> = {},
): FrameSnapshot {
  return {
    index,
    ownerPid: null,
    virtualPage: null,
    loadTick: null,
    lastAccessTick: null,
    ...overrides,
  };
}

describe("memory bar", () => {
  it("always renders sixteen frame cells from a partial snapshot", () => {
    const memory: MemorySnapshot = {
      ...pressure.memory,
      frames: pressure.memory.frames.slice(0, 3),
    };
    const markup = render(memory);

    expect((markup.match(/data-frame="/g) ?? []).length).toBe(16);
    expect(markup).toContain("3 / 16 frames used");
    expect(markup).toContain("Physical memory frames: 3 used, 13 free");
    expect(markup).toContain('aria-label="Frame 15: free"');
  });

  it("ignores frames outside the physical frame range", () => {
    const memory: MemorySnapshot = {
      ...pressure.memory,
      frames: [...pressure.memory.frames, frame(99, { ownerPid: 4 })],
    };
    const markup = render(memory);

    expect((markup.match(/data-frame="/g) ?? []).length).toBe(16);
    expect(markup).not.toContain('data-frame="99"');
  });

  it("colours owned frames with the shared CPU timeline palette", () => {
    const markup = render();

    expect(markup).toContain(`background-color:${pidColor(1)}`);
    expect(markup).toContain(`background-color:${pidColor(9)}`);
    expect(markup).toContain('aria-label="Frame 0: ');
    expect(markup).toContain("PID 1");
    expect(markup).toContain("PID 9");
    expect(markup).toContain('aria-label="Frame 15: free"');
  });

  it("exposes each frame to the keyboard with page details", () => {
    const markup = render();

    expect((markup.match(/tabindex="0"/g) ?? []).length).toBe(16);
    expect(markup).toMatch(
      /aria-label="Frame 5: [^"]+PID 4 · page 0 · loaded t=4 · accessed t=24"/,
    );
    expect(markup).toContain("Hover or focus a frame to inspect its page.");
  });

  it("derives the swap bar from swapUsedMB and the free slots", () => {
    const markup = render();

    expect(markup).toContain('role="meter"');
    expect(markup).toContain('aria-label="Swap usage"');
    expect(markup).toContain('aria-valuenow="128"');
    expect(markup).toContain('aria-valuemax="2048"');
    expect(markup).toContain('style="width:6.25%"');
    expect(markup).toContain("2 / 32 slots used");
    expect(markup).toContain("30 free");
  });

  it("renders the paging counters and policy label", () => {
    const markup = render();

    expect(markup).toContain("15 / 16 frames used");
    expect(markup).toContain("Page faults");
    expect(markup).toContain("Swapped out");
    expect(markup).toContain("Swapped in");
    expect(markup).toContain(">7</dd>");
    expect(markup).toContain(">160 MB</dd>");
    expect(markup).toContain(">FIFO<");
    expect(markup).toContain("Page replacement policy: FIFO");
  });

  it("renders a neutral, entirely free memory", () => {
    const freeMemory: MemorySnapshot = {
      ...pressure.memory,
      frames: pressure.memory.frames.map((entry) => frame(entry.index)),
      swapUsedMB: 0,
      swapFreeSlots: 32,
      pageFaults: 0,
      swapsOut: 0,
      swapsIn: 0,
      internalFragmentationMB: 0,
    };
    const markup = render(freeMemory, pressure.processes);

    expect(markup).toContain("0 / 16 frames used");
    expect((markup.match(/aria-label="Frame \d+: free"/g) ?? []).length).toBe(
      16,
    );
    expect(markup).toContain("0 / 2048 MB");
    expect(markup).toContain('style="width:0%"');
    expect(markup).toContain("0 / 32 slots used");
    expect(markup).toContain("32 free");
    expect(markup).toContain(">Free<");
    expect(markup).not.toContain("background-color:var(--pid-color-");
  });

  it("shows LRU and a full swap without changing the frame count", () => {
    const memory: MemorySnapshot = {
      ...pressure.memory,
      policy: "LRU",
      swapUsedMB: pressure.memory.swapTotalMB,
      swapFreeSlots: 0,
    };
    const markup = render(memory);

    expect(markup).toContain(">LRU<");
    expect(markup).toContain('style="width:100%"');
    expect(markup).toContain("32 / 32 slots used");
    expect((markup.match(/data-frame="/g) ?? []).length).toBe(16);
  });

  it("re-renders owners in stable frame slots after allocation and release", () => {
    const allocated: FrameSnapshot[] = Array.from(
      { length: 16 },
      (_, index) => frame(index),
    );
    allocated[0] = frame(0, {
      ownerPid: 3,
      virtualPage: 7,
      loadTick: 10,
      lastAccessTick: 12,
    });

    const allocatedMarkup = render(
      { ...pressure.memory, frames: allocated },
      pressure.processes,
    );
    const releasedMarkup = render(
      { ...pressure.memory, frames: allocated.map((entry) => frame(entry.index)) },
      pressure.processes,
    );

    expect((allocatedMarkup.match(/data-frame="/g) ?? []).length).toBe(16);
    expect(allocatedMarkup).toContain("1 / 16 frames used");
    expect(allocatedMarkup).toContain(`background-color:${pidColor(3)}`);
    expect(allocatedMarkup).toContain(
      'aria-label="Frame 0: Terminal · PID 3 · page 7 · loaded t=10 · accessed t=12"',
    );
    expect((releasedMarkup.match(/data-frame="/g) ?? []).length).toBe(16);
    expect(releasedMarkup).toContain("0 / 16 frames used");
    expect(releasedMarkup).not.toContain(pidColor(3));
  });
});
