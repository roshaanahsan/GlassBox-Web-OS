import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import type { AppKind, Pid, RuntimeSnapshot } from "../../src/shared/contracts";

type Kernel = ReturnType<typeof createKernel>;

const APP_KINDS: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

function spawnOk(kernel: Kernel, kind: AppKind): Pid {
  const result = kernel.spawnApp(kind);

  if (!result.ok) {
    throw new Error(`Spawn of ${kind} failed: ${result.error.code} ${result.error.message}`);
  }

  return result.pid;
}

function withRunning(kernel: Kernel, action: (pid: Pid) => void): void {
  const pid = kernel.getSnapshot().kernel.scheduler.currentPid;

  if (pid !== null) {
    action(pid);
  }
}

type ScriptAction = (kernel: Kernel) => void;

const SCRIPT: ReadonlyMap<number, readonly ScriptAction[]> = new Map([
  [
    1,
    [
      (kernel: Kernel) => {
        for (const kind of APP_KINDS) {
          spawnOk(kernel, kind);
        }
      },
    ],
  ],
  [2, [(kernel: Kernel) => kernel.setScheduler("PRIORITY")]],
  [
    3,
    [
      (kernel: Kernel) =>
        withRunning(kernel, (pid) => {
          kernel.syscall(pid, "mkdir", { path: "/tmp/det" });
          const opened = kernel.syscall(pid, "open", { path: "/tmp/det/log.txt", mode: "w" });

          if (opened.ok) {
            kernel.syscall(pid, "write", { handle: opened.data.handle, data: "deterministic\n" });
            kernel.syscall(pid, "close", { handle: opened.data.handle });
          }
        }),
    ],
  ],
  [5, [(kernel: Kernel) => kernel.setScheduler("SJF")]],
  [9, [(kernel: Kernel) => kernel.setScheduler("ROUND_ROBIN")]],
  [12, [(kernel: Kernel) => kernel.injectChaos("memory-leak")]],
  [15, [(kernel: Kernel) => kernel.setPageReplacement("LRU")]],
  [
    20,
    [
      (kernel: Kernel) =>
        withRunning(kernel, (pid) => {
          kernel.syscall(pid, "requestResource", { resourceId: "R1" });
          kernel.syscall(pid, "releaseResource", { resourceId: "R1" });
        }),
    ],
  ],
  [30, [(kernel: Kernel) => kernel.injectChaos("force-deadlock")]],
  [60, [(kernel: Kernel) => kernel.setPageReplacement("FIFO")]],
  [
    70,
    [
      (kernel: Kernel) =>
        withRunning(kernel, (pid) => {
          kernel.syscall(pid, "requestResource", { resourceId: "R2" });
          kernel.syscall(pid, "releaseResource", { resourceId: "R2" });
        }),
    ],
  ],
  [90, [(kernel: Kernel) => kernel.injectChaos("fork-bomb")]],
  [120, [(kernel: Kernel) => kernel.setScheduler("PRIORITY")]],
  [150, [(kernel: Kernel) => kernel.setScheduler("ROUND_ROBIN")]],
]);

const TOTAL_TICKS = 200;
const CHECKPOINT_INTERVAL = 25;

interface SessionResult {
  readonly events: ReturnType<Kernel["getEvents"]>;
  readonly finalSnapshot: RuntimeSnapshot;
  readonly checkpoints: readonly RuntimeSnapshot[];
}

function runSession(): SessionResult {
  const kernel = createKernel({ seed: 7 });
  kernel.boot();
  const checkpoints: RuntimeSnapshot[] = [];

  for (let tick = 1; tick <= TOTAL_TICKS; tick += 1) {
    for (const action of SCRIPT.get(tick) ?? []) {
      action(kernel);
    }

    kernel.tick();

    if (tick % CHECKPOINT_INTERVAL === 0) {
      checkpoints.push(kernel.getSnapshot());
    }
  }

  return {
    events: kernel.getEvents(),
    finalSnapshot: kernel.getSnapshot(),
    checkpoints,
  };
}

describe("determinism", () => {
  it("produces identical event sequences and snapshots across 200 ticks", () => {
    const first = runSession();
    const second = runSession();

    const firstTriples = first.events.map((event) => ({
      type: event.type,
      seq: event.seq,
      tick: event.tick,
    }));
    const secondTriples = second.events.map((event) => ({
      type: event.type,
      seq: event.seq,
      tick: event.tick,
    }));

    expect(firstTriples.length).toBeGreaterThan(0);
    expect(secondTriples).toEqual(firstTriples);
    expect(second.events).toEqual(first.events);
    expect(second.checkpoints).toEqual(first.checkpoints);
    expect(second.finalSnapshot).toEqual(first.finalSnapshot);

    const finalTick = first.finalSnapshot.kernel.tick;
    expect(finalTick).toBe(TOTAL_TICKS);
    expect(first.checkpoints).toHaveLength(TOTAL_TICKS / CHECKPOINT_INTERVAL);
  });
});
