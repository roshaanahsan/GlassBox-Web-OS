import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { selectOomVictim } from "../../src/kernel/memory/oom";
import type {
  AppKind,
  KernelEventOf,
  KernelEventType,
  Pid,
  ProcessSnapshot,
  SpawnOptions,
} from "../../src/shared/contracts";

const FRAME_MB = 64;
const SWAP_SLOTS = 32;

function snapshot(pid: Pid, overrides: Partial<ProcessSnapshot> = {}): ProcessSnapshot {
  return {
    pid,
    parentPid: null,
    name: `process-${pid}`,
    kind: "calculator",
    state: "READY",
    priority: 2,
    arrivalTick: 0,
    burstTicks: 3,
    remainingTicks: 3,
    quantumUsed: 0,
    memoryRequestedMB: FRAME_MB,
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
    ...overrides,
  };
}

const selection = { requesterPid: 100, frameSizeMB: FRAME_MB };

function okPid(
  kernel: ReturnType<typeof createKernel>,
  kind: AppKind,
  options: SpawnOptions = {},
): Pid {
  const result = kernel.spawnApp(kind, options);

  if (!result.ok) {
    throw new Error(`spawn failed: ${result.error.message}`);
  }

  return result.pid;
}

function eventsOfType<T extends KernelEventType>(
  kernel: ReturnType<typeof createKernel>,
  type: T,
): KernelEventOf<T>[] {
  return kernel.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

function processRow(kernel: ReturnType<typeof createKernel>, pid: Pid) {
  return kernel.getSnapshot().kernel.processes.find((process) => process.pid === pid);
}

describe("OOM victim selection", () => {
  it("prefers the lowest priority even when another process has more memory", () => {
    const victim = selectOomVictim(
      [snapshot(1, { priority: 9 }), snapshot(2, { priority: 2, residentPages: 4 })],
      selection,
    );

    expect(victim?.pid).toBe(1);
  });

  it("breaks priority ties by the largest resident footprint", () => {
    const victim = selectOomVictim(
      [
        snapshot(1, { residentPages: 2, swappedPages: 3 }),
        snapshot(2, { residentPages: 3, swappedPages: 0 }),
        snapshot(3, { residentPages: 1, swappedPages: 4 }),
      ],
      selection,
    );

    expect(victim?.pid).toBe(2);
  });

  it("breaks full ties by the highest PID", () => {
    const victim = selectOomVictim([snapshot(4), snapshot(7), snapshot(2)], selection);

    expect(victim?.pid).toBe(7);
  });

  it("never selects the requester, a DONE process, or a finished process", () => {
    const victim = selectOomVictim(
      [
        snapshot(10, { priority: 9, residentPages: 8 }),
        snapshot(11, { priority: 8, residentPages: 8, state: "DONE", finishedAtTick: 5 }),
        snapshot(12, { priority: 7, residentPages: 8, finishedAtTick: 6 }),
        snapshot(13, { priority: 2, residentPages: 1 }),
      ],
      { requesterPid: 10, frameSizeMB: FRAME_MB },
    );

    expect(victim?.pid).toBe(13);
  });

  it("returns null when nobody can be sacrificed", () => {
    expect(selectOomVictim([], selection)).toBeNull();
    expect(
      selectOomVictim([snapshot(1, { state: "DONE", finishedAtTick: 3 })], selection),
    ).toBeNull();
    expect(selectOomVictim([snapshot(100)], selection)).toBeNull();
  });

  it("keeps the input order untouched", () => {
    const processes = [snapshot(1), snapshot(2), snapshot(3)];

    selectOomVictim(processes, selection);

    expect(processes.map((process) => process.pid)).toEqual([1, 2, 3]);
  });
});

describe("kernel OOM orchestration", () => {
  it("kills the lowest-priority victim and reports the failure when the retry cannot fit", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "notepad"); // PID 1, priority 4, the least important row
    okPid(kernel, "calculator"); // PID 2, priority 2

    const failed = kernel.spawnApp("calculator", { memoryMB: 17 * FRAME_MB });

    expect(failed).toMatchObject({ ok: false, error: { code: "OUT_OF_MEMORY" } });

    const oom = eventsOfType(kernel, "memory:oom");
    const killed = eventsOfType(kernel, "process:killed");

    expect(oom).toHaveLength(1);
    expect(oom[0]?.payload).toEqual({
      requesterPid: 3,
      victimPid: 1,
      neededMB: 17 * FRAME_MB,
      freeMB: 13 * FRAME_MB,
      swapFreeMB: SWAP_SLOTS * FRAME_MB,
    });
    expect(killed).toHaveLength(1);
    expect(killed[0]?.payload).toMatchObject({ pid: 1, killedBy: "oom" });
    expect(processRow(kernel, 1)?.state).toBe("DONE");
    expect(processRow(kernel, 2)?.state).toBe("READY");
    expect(processRow(kernel, 3)).toBeUndefined();
    expect(kernel.getSnapshot().kernel.stats.oomKills).toBe(1);

    const log = kernel
      .getEvents()
      .filter((event) => event.type === "kernel:log")
      .find((event) => event.payload.message.includes("Killing PID 1"));

    expect(log?.payload.level).toBe("error");
  });

  it("retries once and completes the spawn after a victim frees a frame", () => {
    const kernel = createKernel();
    kernel.boot();

    for (let index = 0; index < 48; index += 1) {
      okPid(kernel, "calculator"); // 48 pages: 16 resident, 32 swapped
    }

    expect(kernel.getSnapshot().kernel.memory).toMatchObject({
      usedFrames: 16,
      freeFrames: 0,
      swapFreeSlots: 0,
    });

    const spawned = kernel.spawnApp("calculator");

    expect(spawned).toMatchObject({ ok: true, pid: 49 });

    const oom = eventsOfType(kernel, "memory:oom");

    expect(oom).toHaveLength(1);
    expect(oom[0]?.payload).toEqual({
      requesterPid: 49,
      victimPid: 48,
      neededMB: FRAME_MB,
      freeMB: 0,
      swapFreeMB: 0,
    });
    expect(eventsOfType(kernel, "process:killed")).toHaveLength(1);
    expect(processRow(kernel, 48)?.state).toBe("DONE");
    expect(processRow(kernel, 49)).toMatchObject({
      state: "READY",
      residentPages: 1,
      swappedPages: 0,
    });
    expect(kernel.getSnapshot().kernel.memory).toMatchObject({
      usedFrames: 16,
      freeFrames: 0,
      swapUsedMB: SWAP_SLOTS * FRAME_MB,
      swapFreeSlots: 0,
    });
    expect(kernel.getSnapshot().kernel.stats.oomKills).toBe(1);
  });

  it("releases a swapped victim's slot before the retry", () => {
    const kernel = createKernel();
    kernel.boot();
    okPid(kernel, "notepad"); // PID 1, priority 4, 2 pages, swapped out first

    for (let index = 0; index < 46; index += 1) {
      okPid(kernel, "calculator"); // 48 pages fill frames and every slot
    }

    expect(kernel.getSnapshot().kernel.memory).toMatchObject({
      usedFrames: 16,
      swapFreeSlots: 0,
    });
    expect(processRow(kernel, 1)).toMatchObject({ residentPages: 1, swappedPages: 1 });

    const spawned = kernel.spawnApp("calculator");

    expect(spawned).toMatchObject({ ok: true, pid: 48 });

    const oom = eventsOfType(kernel, "memory:oom");

    expect(oom).toHaveLength(1);
    expect(oom[0]?.payload).toMatchObject({ requesterPid: 48, victimPid: 1 });
    expect(processRow(kernel, 1)?.state).toBe("DONE");
    expect(processRow(kernel, 48)).toMatchObject({ state: "READY", residentPages: 1 });
    expect(kernel.getSnapshot().kernel.memory.swapFreeSlots).toBe(1);
    expect(kernel.getSnapshot().kernel.stats.oomKills).toBe(1);
  });

  it("reports OOM without a victim when the request can never fit", () => {
    const kernel = createKernel();
    kernel.boot();

    const failed = kernel.spawnApp("calculator", { memoryMB: 17 * FRAME_MB });

    expect(failed).toMatchObject({ ok: false, error: { code: "OUT_OF_MEMORY" } });

    const oom = eventsOfType(kernel, "memory:oom");

    expect(oom).toHaveLength(1);
    expect(oom[0]?.payload).toEqual({
      requesterPid: 1,
      victimPid: null,
      neededMB: 17 * FRAME_MB,
      freeMB: 16 * FRAME_MB,
      swapFreeMB: SWAP_SLOTS * FRAME_MB,
    });
    expect(eventsOfType(kernel, "process:killed")).toHaveLength(0);
    expect(kernel.getSnapshot().kernel.stats.oomKills).toBe(0);
  });

  it("kills a victim to satisfy a page fault and keeps the requester alive", () => {
    const kernel = createKernel();
    kernel.boot();

    for (let index = 0; index < 48; index += 1) {
      okPid(kernel, "calculator");
    }

    // Every process accesses its first page on its third executed tick. PID 1
    // is swapped out, so its access faults with no frame and no swap slot free.
    for (let tick = 0; tick < 3; tick += 1) {
      kernel.tick();
    }

    const oom = eventsOfType(kernel, "memory:oom");
    const faults = eventsOfType(kernel, "memory:page-fault");

    expect(oom).toHaveLength(1);
    expect(oom[0]?.payload).toMatchObject({ requesterPid: 1, victimPid: 48 });
    expect(faults).toHaveLength(1);
    expect(faults[0]?.payload).toMatchObject({ pid: 1, virtualPage: 0 });
    expect(processRow(kernel, 1)?.state).not.toBe("DONE");
    expect(processRow(kernel, 1)).toMatchObject({ residentPages: 1, swappedPages: 0 });
    expect(processRow(kernel, 48)?.state).toBe("DONE");
    expect(kernel.getSnapshot().kernel.stats.oomKills).toBe(1);
  });
});
