import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createMockScenarios } from "../../src/mocks/scenarios";
import type {
  KernelEvent,
  KernelEventType,
  Tick,
} from "../../src/shared/contracts";
import {
  buildLogEntries,
  dedupeEvents,
  filterLogEntries,
  formatEvent,
  isNearBottom,
  KERNEL_LOG_LIMIT,
} from "../../src/ui/xray/kernel-log";
import { KernelLog } from "../../src/ui/xray/KernelLog";

const scenarios = createMockScenarios();

function makeEvent(
  seq: number,
  tick: Tick,
  type: KernelEventType,
  payload: KernelEvent["payload"],
): KernelEvent {
  return { seq, tick, type, payload } as KernelEvent;
}

function kernelLog(seq: number, tick: Tick, message: string): KernelEvent {
  return makeEvent(seq, tick, "kernel:log", {
    level: "info",
    source: "system",
    message,
  });
}

function render(events: readonly KernelEvent[]): string {
  return renderToStaticMarkup(<KernelLog events={events} />);
}

function rowCount(markup: string): number {
  return (markup.match(/data-log-row="/g) ?? []).length;
}

describe("kernel log formatting", () => {
  it("keeps narrative kernel logs with their level, source, and message", () => {
    const event = makeEvent(11, 12, "kernel:log", {
      level: "warn",
      source: "scheduler",
      message: "Preempted PID 3 for higher priority PID 4.",
    });

    expect(formatEvent(event)).toEqual({
      seq: 11,
      tick: 12,
      level: "warn",
      category: "scheduler",
      source: "scheduler",
      message: "Preempted PID 3 for higher priority PID 4.",
    });
  });

  it("formats page faults, evictions, and both swap directions", () => {
    const fault = makeEvent(1, 4, "memory:page-fault", {
      pid: 3,
      virtualPage: 2,
      frame: 7,
      evicted: { pid: 9, virtualPage: 1, frame: 7 },
    });
    const plainFault = makeEvent(2, 5, "memory:page-fault", {
      pid: 4,
      virtualPage: 0,
      frame: 8,
      evicted: null,
    });
    const out = makeEvent(3, 6, "memory:page-swapped-out", {
      pid: 4,
      virtualPage: 1,
      frame: 8,
      swapSlot: 3,
      policy: "LRU",
    });
    const backIn = makeEvent(4, 7, "memory:page-swapped-in", {
      pid: 4,
      virtualPage: 1,
      frame: 8,
      swapSlot: 3,
    });

    expect(formatEvent(fault)?.message).toBe(
      "PID 3 faulted page 2 into frame 7; evicted PID 9 page 1 from frame 7.",
    );
    expect(formatEvent(plainFault)?.message).toBe(
      "PID 4 faulted page 0 into frame 8.",
    );
    expect(formatEvent(out)?.message).toBe(
      "PID 4 page 1 swapped out from frame 8 to slot 3 (LRU).",
    );
    expect(formatEvent(backIn)?.message).toBe(
      "PID 4 page 1 swapped in from slot 3 to frame 8.",
    );
    expect(formatEvent(fault)?.level).toBe("info");
    expect(formatEvent(fault)?.category).toBe("paging");
  });

  it("formats OOM events with and without a victim", () => {
    const withVictim = makeEvent(5, 9, "memory:oom", {
      requesterPid: 4,
      victimPid: 2,
      neededMB: 128,
      freeMB: 0,
      swapFreeMB: 64,
    });
    const withoutVictim = makeEvent(6, 10, "memory:oom", {
      requesterPid: 5,
      victimPid: null,
      neededMB: 64,
      freeMB: 0,
      swapFreeMB: 0,
    });

    expect(formatEvent(withVictim)?.level).toBe("error");
    expect(formatEvent(withVictim)?.message).toContain(
      "OOM: PID 4 needed 128 MB with 0 MB free and 64 MB swap free; killed PID 2.",
    );
    expect(formatEvent(withoutVictim)?.message).toContain(
      "no victim available",
    );
  });

  it("formats deadlock detection and recovery", () => {
    const detected = makeEvent(7, 39, "deadlock:detected", {
      cycle: [6, 7],
      resources: ["R1", "R2"],
      freezeUntilTick: 42,
    });
    const recovered = makeEvent(8, 42, "deadlock:recovered", {
      victimPid: 6,
      releasedResources: ["R1", "R2"],
      cycle: [6, 7],
    });

    expect(formatEvent(detected)).toMatchObject({
      level: "error",
      category: "resources",
      source: "deadlock",
    });
    expect(formatEvent(detected)?.message).toBe(
      "Deadlock detected: cycle PID 6 → PID 7; resources R1, R2; frozen until t=42.",
    );
    expect(formatEvent(recovered)?.level).toBe("warn");
    expect(formatEvent(recovered)?.message).toBe(
      "Deadlock recovered: killed PID 6; released R1, R2; cycle PID 6 → PID 7.",
    );
  });

  it("logs failed and blocked syscalls but not successful ones", () => {
    const failed = makeEvent(9, 8, "syscall:exited", {
      pid: 3,
      name: "open",
      result: "error",
      errorCode: "NOT_FOUND",
    });
    const blocked = makeEvent(10, 9, "syscall:exited", {
      pid: 4,
      name: "read",
      result: "blocked",
      errorCode: null,
    });
    const ok = makeEvent(11, 10, "syscall:exited", {
      pid: 5,
      name: "write",
      result: "ok",
      errorCode: null,
    });

    expect(formatEvent(failed)?.level).toBe("error");
    expect(formatEvent(failed)?.message).toBe(
      "PID 3 open failed with NOT_FOUND.",
    );
    expect(formatEvent(blocked)?.level).toBe("warn");
    expect(formatEvent(blocked)?.message).toBe("PID 4 read blocked.");
    expect(formatEvent(ok)).toBeNull();
  });

  it("leaves non-decision events out of the log", () => {
    const tick = makeEvent(12, 12, "kernel:tick", {
      tick: 12,
      runningPid: 1,
      eventCount: 20,
    });

    expect(formatEvent(tick)).toBeNull();
  });
});

describe("kernel log selectors", () => {
  it("deduplicates by seq without changing the remaining order", () => {
    const events = [
      kernelLog(3, 3, "third"),
      kernelLog(1, 1, "first"),
      kernelLog(3, 3, "third again"),
      kernelLog(2, 2, "second"),
    ];

    expect(dedupeEvents(events).map((event) => event.seq)).toEqual([3, 1, 2]);
    expect(buildLogEntries(events).map((item) => item.message)).toEqual([
      "third",
      "first",
      "second",
    ]);
  });

  it("filters by level and category without reordering", () => {
    const entries = buildLogEntries([
      makeEvent(1, 1, "kernel:log", {
        level: "info",
        source: "scheduler",
        message: "dispatch",
      }),
      makeEvent(2, 2, "kernel:log", {
        level: "error",
        source: "memory",
        message: "oom",
      }),
      makeEvent(3, 3, "deadlock:detected", {
        cycle: [1],
        resources: ["R1"],
        freezeUntilTick: 6,
      }),
      makeEvent(4, 4, "kernel:log", {
        level: "error",
        source: "scheduler",
        message: "scheduler error",
      }),
    ]);

    expect(
      filterLogEntries(entries, "error", "all").map((item) => item.seq),
    ).toEqual([2, 3, 4]);
    expect(
      filterLogEntries(entries, "all", "scheduler").map((item) => item.seq),
    ).toEqual([1, 4]);
    expect(
      filterLogEntries(entries, "error", "resources").map((item) => item.seq),
    ).toEqual([3]);
  });

  it("treats the bottom of the list as following and a scroll-up as paused", () => {
    expect(
      isNearBottom({ scrollHeight: 1000, scrollTop: 600, clientHeight: 400 }),
    ).toBe(true);
    expect(
      isNearBottom({ scrollHeight: 1000, scrollTop: 592, clientHeight: 400 }),
    ).toBe(true);
    expect(
      isNearBottom({ scrollHeight: 1000, scrollTop: 591, clientHeight: 400 }),
    ).toBe(false);
    expect(
      isNearBottom({ scrollHeight: 1000, scrollTop: 400, clientHeight: 400 }),
    ).toBe(false);
  });
});

describe("kernel log rendering", () => {
  it("renders tick, level, source, and message for each row", () => {
    const markup = render(scenarios.deadlock.events);

    expect(markup).toContain('aria-label="Kernel log entries, newest last"');
    expect(markup).toContain("t=39");
    expect(markup).toContain(">error<");
    expect(markup).toContain(">deadlock<");
    expect(markup).toContain("Deadlock detected: cycle PID 6 → PID 7");
    expect(markup).toContain("Deadlock detected: PID 6 holds R1");
    expect(markup).toContain("Jump to latest");
    expect(markup).toContain("All levels");
    expect(markup).toContain("All categories");
  });

  it("caps the DOM at 200 rows after filtering", () => {
    const events = Array.from({ length: 250 }, (_, index) =>
      kernelLog(index + 1, index + 1, `Event ${index + 1}`),
    );
    const markup = render(events);

    expect(rowCount(markup)).toBe(KERNEL_LOG_LIMIT);
    expect(markup).toContain("latest 200 of 250");
    expect(markup).toContain("Event 250");
    expect(markup).not.toContain("Event 50");
    expect(markup).toContain("Event 51");
  });

  it("renders duplicate sequence numbers only once", () => {
    const events = [
      kernelLog(1, 1, "First"),
      kernelLog(1, 1, "First duplicate"),
      kernelLog(2, 2, "Second"),
    ];
    const markup = render(events);

    expect(rowCount(markup)).toBe(2);
    expect(markup).toContain("2 events");
    expect(markup).not.toContain("First duplicate");
  });

  it("shows an empty state before any decisions are logged", () => {
    const markup = render([]);

    expect(markup).toContain("0 events");
    expect(markup).toContain("No decisions logged yet.");
    expect(markup).toContain('disabled=""');
  });
});
