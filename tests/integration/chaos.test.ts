import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { assertKernelInvariants } from "../contract/invariants";
import { CHAOS } from "../../src/shared/constants";
import type {
  ChaosKind,
  KernelEventOf,
  KernelEventType,
  Pid,
  ProcessKind,
  ProcessSnapshot,
} from "../../src/shared/contracts";

type Kernel = ReturnType<typeof createKernel>;

function eventsOfType<T extends KernelEventType>(kernel: Kernel, type: T): KernelEventOf<T>[] {
  return kernel.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

function logsFrom(kernel: Kernel, source: string): KernelEventOf<"kernel:log">[] {
  return eventsOfType(kernel, "kernel:log").filter((event) => event.payload.source === source);
}

function processOf(kernel: Kernel, pid: Pid): ProcessSnapshot {
  const process = kernel.getSnapshot().kernel.processes.find((row) => row.pid === pid);

  if (process === undefined) {
    throw new Error(`PID ${pid} is not in the snapshot.`);
  }

  return process;
}

function onlyKind(kernel: Kernel, kind: ProcessKind): ProcessSnapshot {
  const matches = kernel.getSnapshot().kernel.processes.filter((row) => row.kind === kind);

  if (matches.length !== 1) {
    throw new Error(`Expected one ${kind} process, found ${matches.length}.`);
  }

  return matches[0] as ProcessSnapshot;
}

function kinds(kernel: Kernel): ProcessKind[] {
  return kernel.getSnapshot().kernel.processes.map((row) => row.kind);
}

describe("chaos scenarios", () => {
  it("rejects every chaos action before boot without emitting events", () => {
    const kernel = createKernel();
    const kindsToTry: ChaosKind[] = ["memory-leak", "fork-bomb", "force-deadlock"];

    for (const kind of kindsToTry) {
      expect(kernel.injectChaos(kind)).toMatchObject({
        ok: false,
        error: { code: "INVALID_STATE" },
      });
    }

    expect(kernel.getEvents()).toEqual([]);
    expect(kernel.getSnapshot().kernel.processes).toEqual([]);
  });

  it("spawns a low-priority memory leak that grows 32 MB every 5 ticks", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(kernel.injectChaos("memory-leak")).toEqual({ ok: true });

    const leak = onlyKind(kernel, "memory-leak");
    expect(leak.priority).toBe(9);
    expect(leak.memoryRequestedMB).toBe(64);
    expect(leak.state).toBe("READY");
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(1);

    const injected = eventsOfType(kernel, "chaos:injected");
    expect(injected).toHaveLength(1);
    expect(injected[0]?.payload.kind).toBe("memory-leak");
    expect(injected[0]?.payload.details).toContain("32 MB");
    expect(injected[0]?.payload.details).toContain("5 ticks");
    expect(
      logsFrom(kernel, "chaos").some(
        (log) => log.payload.level === "warn" && log.payload.message.includes(`PID ${leak.pid}`),
      ),
    ).toBe(true);

    expect(kernel.injectChaos("memory-leak")).toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(1);
    expect(kinds(kernel)).toEqual(["memory-leak"]);

    for (let tick = 1; tick <= 30; tick += 1) {
      kernel.tick();

      if (tick === 4) {
        expect(processOf(kernel, leak.pid).memoryRequestedMB).toBe(64);
      }

      if (tick === 5) {
        expect(processOf(kernel, leak.pid).memoryRequestedMB).toBe(96);
      }
    }

    const grown = processOf(kernel, leak.pid);
    expect(grown.memoryRequestedMB).toBe(64 + (30 / CHAOS.memoryLeak.intervalTicks) * 32);
    expect(grown.residentPages).toBe(4);
    expect(grown.state).not.toBe("DONE");

    const growthLogs = logsFrom(kernel, "chaos").filter((log) =>
      log.payload.message.includes("grew by 32 MB"),
    );
    expect(growthLogs).toHaveLength(6);
    expect(growthLogs.at(-1)?.payload.message).toContain("to 256 MB");
    expect(eventsOfType(kernel, "memory:allocated")).toHaveLength(4);
  });

  it("fills memory, spills to swap, and is finally killed when it leaks alone", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.injectChaos("memory-leak");

    for (let index = 0; index < 800; index += 1) {
      kernel.tick();
      const { stats, processes } = kernel.getSnapshot().kernel;
      assertKernelInvariants(kernel.getSnapshot().kernel);

      if (stats.oomKills > 0) {
        expect(stats.swapsOut).toBeGreaterThan(0);
        expect(processes.find((process) => process.kind === "memory-leak")).toMatchObject({
          state: "DONE",
          exitReason: "oom",
        });
        return;
      }
    }

    throw new Error("Expected the leak to exhaust memory.");
  });

  it("fills swap and invokes OOM when memory leak growth exhausts memory", () => {
    const kernel = createKernel({ memoryTotalMB: 128, swapTotalMB: 64 });
    kernel.boot();
    const victim = kernel.spawnApp("terminal", { burstTicks: 1, idleTicks: 50 });

    if (!victim.ok) {
      throw new Error("The victim process failed to spawn.");
    }

    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(2);
    expect(kernel.injectChaos("memory-leak")).toEqual({ ok: true });

    const leak = onlyKind(kernel, "memory-leak");
    let memory = kernel.getSnapshot().kernel.memory;
    expect(memory.usedFrames).toBe(2);
    expect(memory.swapUsedMB).toBe(64);
    expect(memory.swapFreeSlots).toBe(0);
    expect(eventsOfType(kernel, "memory:page-swapped-out")).toHaveLength(1);

    for (let tick = 0; tick < 4; tick += 1) {
      kernel.tick();
    }

    expect(eventsOfType(kernel, "memory:oom")).toHaveLength(0);
    expect(processOf(kernel, leak.pid).memoryRequestedMB).toBe(64);

    kernel.tick();

    const oom = eventsOfType(kernel, "memory:oom");
    expect(oom).toHaveLength(1);
    expect(oom[0]?.payload).toMatchObject({
      requesterPid: leak.pid,
      victimPid: victim.pid,
      neededMB: 64,
    });
    expect(processOf(kernel, victim.pid).state).toBe("DONE");
    expect(processOf(kernel, victim.pid).exitReason).toBe("oom");
    expect(eventsOfType(kernel, "process:killed").at(-1)?.payload).toMatchObject({
      pid: victim.pid,
      killedBy: "oom",
    });
    expect(processOf(kernel, leak.pid).memoryRequestedMB).toBe(96);
    expect(kernel.getSnapshot().kernel.stats.oomKills).toBe(1);

    memory = kernel.getSnapshot().kernel.memory;
    expect(memory.usedFrames).toBe(2);
    expect(memory.swapUsedMB).toBe(0);
    expect(logsFrom(kernel, "memory").some((log) => log.payload.message.startsWith("OOM:"))).toBe(
      true,
    );
    expect(
      logsFrom(kernel, "chaos").some(
        (log) =>
          log.payload.level === "warn" &&
          log.payload.message.includes(`PID ${leak.pid} grew by 32 MB to 96 MB`),
      ),
    ).toBe(true);
  });

  it("spawns two fork-bomb children every two ticks and rejects a duplicate", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(kernel.injectChaos("fork-bomb")).toEqual({ ok: true });

    const parent = onlyKind(kernel, "fork-bomb");
    expect(parent.priority).toBe(8);
    expect(parent.burstTicks).toBe(2);
    expect(parent.memoryRequestedMB).toBe(64);

    const injected = eventsOfType(kernel, "chaos:injected");
    expect(injected).toHaveLength(1);
    expect(injected[0]?.payload.kind).toBe("fork-bomb");
    expect(injected[0]?.payload.details).toContain("2 children");
    expect(injected[0]?.payload.details).toContain("2 ticks");
    expect(
      logsFrom(kernel, "chaos").some(
        (log) => log.payload.level === "warn" && log.payload.message.includes("Fork Bomb"),
      ),
    ).toBe(true);

    expect(kernel.injectChaos("fork-bomb")).toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(1);
    expect(kinds(kernel)).toEqual(["fork-bomb"]);

    for (let tick = 0; tick < 30; tick += 1) {
      kernel.tick();
    }

    const snapshot = kernel.getSnapshot().kernel;
    const children = snapshot.processes.filter((row) => row.kind === "fork-bomb-child");

    expect(children).toHaveLength(30);
    expect(children.every((child) => child.parentPid === parent.pid)).toBe(true);
    expect(children.every((child) => child.priority === 8 && child.burstTicks === 1)).toBe(true);
    expect(snapshot.processes).toHaveLength(31);
    expect(snapshot.stats.processesCreated).toBe(31);
  });

  it("stops the fork bomb cleanly at the 64-process limit", () => {
    // 64 frames let 64 one-page chaos processes fit, so the process limit is
    // reached before memory pressure can trigger OOM.
    const kernel = createKernel({ memoryTotalMB: 4096, swapTotalMB: 0 });
    kernel.boot();

    expect(kernel.injectChaos("fork-bomb")).toEqual({ ok: true });

    for (let tick = 0; tick < 64; tick += 1) {
      kernel.tick();
    }

    let snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.processes).toHaveLength(64);
    expect(snapshot.processes.filter((row) => row.kind === "fork-bomb-child")).toHaveLength(63);
    expect(snapshot.memory.usedFrames).toBe(64);
    expect(snapshot.memory.freeFrames).toBe(0);
    expect(eventsOfType(kernel, "memory:oom")).toHaveLength(0);

    const warnings = logsFrom(kernel, "chaos").filter((log) => log.payload.level === "warn");
    expect(
      warnings.some(
        (log) =>
          log.payload.message.includes("stopped spawning") &&
          log.payload.message.includes("Process limit of 64 reached"),
      ),
    ).toBe(true);

    for (let tick = 0; tick < 6; tick += 1) {
      kernel.tick();
    }

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.processes).toHaveLength(64);
    expect(snapshot.processes.filter((row) => row.kind === "fork-bomb-child")).toHaveLength(63);
    expect(snapshot.stats.processesCreated).toBe(64);
  });

  it("delegates force-deadlock to the K-017 scenario and recovers within 30 ticks", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(kernel.injectChaos("force-deadlock")).toEqual({ ok: true });

    const [a, b] = kernel
      .getSnapshot()
      .kernel.processes.filter((row) => row.kind === "deadlock-a" || row.kind === "deadlock-b");
    expect(a?.kind).toBe("deadlock-a");
    expect(b?.kind).toBe("deadlock-b");

    const injected = eventsOfType(kernel, "chaos:injected");
    expect(injected).toHaveLength(1);
    expect(injected[0]?.payload.kind).toBe("force-deadlock");
    expect(
      logsFrom(kernel, "chaos").some(
        (log) => log.payload.level === "warn" && log.payload.message.includes("Force-deadlock"),
      ),
    ).toBe(true);

    for (let tick = 0; tick < 30; tick += 1) {
      kernel.tick();
    }

    const snapshot = kernel.getSnapshot().kernel;
    expect(eventsOfType(kernel, "deadlock:detected")).toHaveLength(1);
    expect(eventsOfType(kernel, "deadlock:recovered")).toHaveLength(1);
    expect(snapshot.deadlock).toMatchObject({
      detected: false,
      cycle: [],
      resources: [],
      detectedAtTick: null,
      freezeUntilTick: null,
      victimPid: b?.pid,
      recoveredAtTick: 9,
    });
    expect(snapshot.stats.deadlocksDetected).toBe(1);
    expect(snapshot.stats.deadlocksRecovered).toBe(1);
    expect(processOf(kernel, a?.pid as Pid).state).not.toBe("DONE");
  });

  it("reset clears every chaos scenario, pending script, and effect", () => {
    const kernel = createKernel();
    kernel.boot();

    expect(kernel.injectChaos("force-deadlock")).toEqual({ ok: true });
    expect(kernel.injectChaos("memory-leak")).toEqual({ ok: true });
    expect(kernel.injectChaos("fork-bomb")).toEqual({ ok: true });
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(3);

    for (let tick = 0; tick < 7; tick += 1) {
      kernel.tick();
    }

    const before = kernel.getSnapshot().kernel;
    const leakBefore = before.processes.find((row) => row.kind === "memory-leak");
    expect(leakBefore?.memoryRequestedMB).toBeGreaterThan(64);
    expect(before.processes.some((row) => row.kind === "fork-bomb-child")).toBe(true);
    expect(before.processes.length).toBeGreaterThan(4);

    kernel.reset();

    const fresh = createKernel();
    fresh.boot();
    const freshKernel = fresh.getSnapshot().kernel;
    const after = kernel.getSnapshot().kernel;

    expect(after.tick).toBe(0);
    expect(after.processes).toEqual([]);
    expect(after.memory.usedFrames).toBe(0);
    expect(after.memory.swapUsedMB).toBe(0);
    expect(after.memory.frames).toEqual(freshKernel.memory.frames);
    expect(after.deadlock).toMatchObject({
      detected: false,
      cycle: [],
      resources: [],
      detectedAtTick: null,
      freezeUntilTick: null,
      victimPid: null,
      recoveredAtTick: null,
    });
    expect(after.resources).toEqual(freshKernel.resources);
    expect(after.stats).toEqual(freshKernel.stats);
    expect(after.filesystem).toEqual(freshKernel.filesystem);

    const resetIndex = kernel.getEvents().findIndex((event) => event.type === "kernel:reset");
    expect(resetIndex).toBeGreaterThanOrEqual(0);
    expect(kernel.getEvents()[resetIndex + 1]?.type).toBe("kernel:booted");

    for (let tick = 0; tick < 12; tick += 1) {
      kernel.tick();
    }

    const quiet = kernel.getSnapshot().kernel;
    expect(quiet.processes).toEqual([]);
    expect(quiet.memory.usedFrames).toBe(0);
    expect(quiet.stats.processesCreated).toBe(0);
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(0);
    expect(eventsOfType(kernel, "memory:allocated")).toHaveLength(0);
    expect(eventsOfType(kernel, "deadlock:detected")).toHaveLength(0);
    expect(logsFrom(kernel, "chaos")).toHaveLength(0);

    expect(kernel.injectChaos("memory-leak")).toEqual({ ok: true });
    expect(kernel.injectChaos("fork-bomb")).toEqual({ ok: true });
    expect(kinds(kernel).sort()).toEqual(["fork-bomb", "memory-leak"]);
    expect(eventsOfType(kernel, "chaos:injected")).toHaveLength(2);
  });
});
