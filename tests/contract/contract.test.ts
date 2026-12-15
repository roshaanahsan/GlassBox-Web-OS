import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import { createMockKernel } from "../../src/mocks/mock-kernel";
import {
  CHAOS,
  CONTRACT_VERSION,
  CPU_TIMELINE_LIMIT,
  DEADLOCK_FREEZE_TICKS,
  DEFAULT_PAGE_REPLACEMENT,
  DEFAULT_QUANTUM_TICKS,
  DEFAULT_SCHEDULER,
  DONE_RETENTION_TICKS,
  EVENT_HISTORY_LIMIT,
  FILE_IO_LATENCY_TICKS,
  FRAME_COUNT,
  FRAME_SIZE_MB,
  KERNEL_VERSION,
  MAX_FILE_SIZE_BYTES,
  MAX_PROCESSES,
  MEMORY_TOTAL_MB,
  PRIORITY_MAX,
  PRIORITY_MIN,
  SPEED_DEFAULT,
  SPEED_MAX,
  SPEED_MIN,
  SWAP_SLOT_COUNT,
  SWAP_TOTAL_MB,
  TICK_MS_AT_1X,
} from "../../src/shared/constants";
import {
  DEFAULT_KERNEL_CONFIG,
  DEFAULT_WORKLOAD_PROFILES,
  type KernelEvent,
  type KernelEventType,
  type ProcessKind,
} from "../../src/shared/contracts";
import { assertKernelInvariants, assertObserverInvariants } from "./invariants";
import { runObserverContractSuite } from "./observer-suite";

runObserverContractSuite("real kernel", () => createKernel(), { clockControls: "runtime" });
runObserverContractSuite("mock kernel", () => createMockKernel(), { clockControls: "kernel" });

const KERNEL_FACTORIES = [
  { name: "real kernel", create: () => createKernel() },
  { name: "mock kernel", create: () => createMockKernel() },
] as const;

function assertNoUndefined(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertNoUndefined(entry, `${path}[${index}]`));
    return;
  }

  if (value !== null && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      expect(entry, `${path}.${key} must not be undefined`).not.toBeUndefined();
      assertNoUndefined(entry, `${path}.${key}`);
    }
  }
}

const KERNEL_EVENT_TYPES: readonly KernelEventType[] = [
  "kernel:booted",
  "kernel:reset",
  "kernel:tick",
  "kernel:mode-changed",
  "kernel:log",
  "process:created",
  "process:state-changed",
  "process:dispatched",
  "process:preempted",
  "process:exited",
  "process:killed",
  "scheduler:changed",
  "memory:allocated",
  "memory:freed",
  "memory:page-fault",
  "memory:page-swapped-out",
  "memory:page-swapped-in",
  "memory:oom",
  "memory:policy-changed",
  "resource:requested",
  "resource:granted",
  "resource:released",
  "deadlock:detected",
  "deadlock:recovered",
  "syscall:entered",
  "syscall:exited",
  "fs:file-created",
  "fs:file-written",
  "fs:file-deleted",
  "fs:directory-created",
  "chaos:injected",
];

describe("shared contract constants", () => {
  it("exposes the frozen contract versions", () => {
    expect(KERNEL_VERSION).toBe("0.1.0");
    expect(CONTRACT_VERSION).toBe("1.0.0");
  });

  it("keeps memory and swap arithmetic consistent", () => {
    expect(FRAME_COUNT * FRAME_SIZE_MB).toBe(MEMORY_TOTAL_MB);
    expect(SWAP_SLOT_COUNT * FRAME_SIZE_MB).toBe(SWAP_TOTAL_MB);
    expect(MEMORY_TOTAL_MB / FRAME_SIZE_MB).toBe(FRAME_COUNT);
    expect(SWAP_TOTAL_MB / FRAME_SIZE_MB).toBe(SWAP_SLOT_COUNT);
  });

  it("keeps limits and speeds inside documented ranges", () => {
    expect(SPEED_MIN).toBeLessThan(SPEED_DEFAULT);
    expect(SPEED_DEFAULT).toBeLessThan(SPEED_MAX);
    expect(PRIORITY_MIN).toBe(0);
    expect(PRIORITY_MAX).toBe(9);

    for (const value of [
      TICK_MS_AT_1X,
      MAX_PROCESSES,
      DEFAULT_QUANTUM_TICKS,
      EVENT_HISTORY_LIMIT,
      CPU_TIMELINE_LIMIT,
      DONE_RETENTION_TICKS,
      FILE_IO_LATENCY_TICKS,
      DEADLOCK_FREEZE_TICKS,
      MAX_FILE_SIZE_BYTES,
    ]) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThan(0);
    }
  });

  it("keeps chaos timings aligned with the workload rules", () => {
    expect(CHAOS.memoryLeak.growthMB).toBe(32);
    expect(CHAOS.memoryLeak.intervalTicks).toBe(5);
    expect(CHAOS.forkBomb.childrenPerSpawn).toBe(2);
    expect(CHAOS.forkBomb.intervalTicks).toBe(2);
    expect(CHAOS.deadlock.resources).toEqual(["R1", "R2"]);
  });
});

describe("shared contract defaults", () => {
  it("derives the default kernel config from the shared constants", () => {
    expect(DEFAULT_KERNEL_CONFIG.version).toBe(KERNEL_VERSION);
    expect(DEFAULT_KERNEL_CONFIG.contractVersion).toBe(CONTRACT_VERSION);
    expect(DEFAULT_KERNEL_CONFIG.memoryTotalMB).toBe(MEMORY_TOTAL_MB);
    expect(DEFAULT_KERNEL_CONFIG.swapTotalMB).toBe(SWAP_TOTAL_MB);
    expect(DEFAULT_KERNEL_CONFIG.maxProcesses).toBe(MAX_PROCESSES);
    expect(DEFAULT_KERNEL_CONFIG.defaultQuantumTicks).toBe(DEFAULT_QUANTUM_TICKS);
    expect(DEFAULT_KERNEL_CONFIG.defaultScheduler).toBe(DEFAULT_SCHEDULER);
    expect(DEFAULT_KERNEL_CONFIG.defaultPageReplacement).toBe(DEFAULT_PAGE_REPLACEMENT);
    expect(DEFAULT_KERNEL_CONFIG.initialApps).toEqual([]);
  });

  it("provides a profile for every process kind", () => {
    const processKinds = [
      "terminal",
      "notepad",
      "calculator",
      "files",
      "task-manager",
      "memory-leak",
      "fork-bomb",
      "fork-bomb-child",
      "deadlock-a",
      "deadlock-b",
    ] as const satisfies readonly ProcessKind[];

    expect(Object.keys(DEFAULT_WORKLOAD_PROFILES).sort()).toEqual([...processKinds].sort());

    for (const kind of processKinds) {
      const profile = DEFAULT_WORKLOAD_PROFILES[kind];
      expect(profile.priority).toBeGreaterThanOrEqual(PRIORITY_MIN);
      expect(profile.priority).toBeLessThanOrEqual(PRIORITY_MAX);
      expect(profile.burstTicks).toBeGreaterThan(0);
      expect(profile.idleTicks).toBeGreaterThanOrEqual(0);
      expect(profile.memoryMB).toBeGreaterThan(0);
      expect(profile.memoryAccessEveryTicks).toBeGreaterThan(0);
    }
  });

  it("builds a discriminated KernelEvent union", () => {
    const booted: KernelEvent = {
      seq: 1,
      tick: 0,
      type: "kernel:booted",
      payload: { version: KERNEL_VERSION, contractVersion: CONTRACT_VERSION },
    };

    expect(booted.type).toBe("kernel:booted");
    expect(booted.payload.contractVersion).toBe(CONTRACT_VERSION);
  });
});

describe("shared layer boundaries", () => {
  it("does not import React or implementation modules", () => {
    const sharedDir = fileURLToPath(new URL("../../src/shared", import.meta.url));
    const files = readdirSync(sharedDir).filter((file) => file.endsWith(".ts"));

    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const source = readFileSync(join(sharedDir, file), "utf8");
      expect(source, file).not.toMatch(/from\s+["']react(-dom)?(\/[^"']*)?["']/);
      expect(source, file).not.toMatch(/require\(\s*["']react(-dom)?/);
    }
  });
});

describe.each(KERNEL_FACTORIES)("$name shared shapes", ({ create }) => {
  it("populates every snapshot field for a booted system", () => {
    const kernel = create();
    kernel.boot();

    const snapshot = kernel.getSnapshot();
    expect(snapshot.paused).toBe(false);
    expect(snapshot.speed).toBe(SPEED_DEFAULT);

    const state = snapshot.kernel;
    expect(state.version).toBe(KERNEL_VERSION);
    expect(state.contractVersion).toBe(CONTRACT_VERSION);
    expect(state.booted).toBe(true);
    expect(state.tick).toBe(0);
    expect(state.mode).toBe("USER");
    expect(state.activeSyscall).toBeNull();
    expect(state.processes).toEqual([]);
    expect(state.scheduler).toEqual({
      algorithm: DEFAULT_SCHEDULER,
      quantumTicks: DEFAULT_QUANTUM_TICKS,
      readyQueue: [],
      currentPid: null,
    });
    expect(state.memory.totalMB).toBe(MEMORY_TOTAL_MB);
    expect(state.memory.frameSizeMB).toBe(FRAME_SIZE_MB);
    expect(state.memory.frames).toHaveLength(FRAME_COUNT);
    expect(state.memory.freeFrames).toBe(FRAME_COUNT);
    expect(state.memory.usedFrames).toBe(0);
    expect(state.memory.policy).toBe(DEFAULT_PAGE_REPLACEMENT);
    expect(state.memory.swapTotalMB).toBe(SWAP_TOTAL_MB);
    expect(state.memory.swapUsedMB).toBe(0);
    expect(state.memory.swapFreeSlots).toBe(SWAP_SLOT_COUNT);
    expect(state.memory.pageFaults).toBe(0);
    expect(state.memory.swapsOut).toBe(0);
    expect(state.memory.swapsIn).toBe(0);
    expect(state.memory.internalFragmentationMB).toBe(0);
    expect(state.memory.externalFragmentationMB).toBe(0);
    expect(state.resources.map((resource) => resource.id)).toEqual(["R1", "R2", "R3"]);
    expect(state.deadlock).toMatchObject({
      detected: false,
      cycle: [],
      resources: [],
      freezeUntilTick: null,
      victimPid: null,
      recoveredAtTick: null,
    });
    expect(state.filesystem.type).toBe("directory");
    expect(state.stats.processesCreated).toBe(0);
    expect(state.stats.cpuBusyTicks).toBe(0);
    expect(state.stats.cpuIdleTicks).toBe(0);
    expect(state.cpuTimeline).toEqual([]);

    const events = kernel.getEvents();
    expect(events[0]?.type).toBe("kernel:booted");
    expect(events[0]?.seq).toBe(1);
    expect(state.lastEventSeq).toBe(events[events.length - 1]?.seq);
    assertKernelInvariants(state);
    assertObserverInvariants(kernel);
  });

  it("emits only contract event types with defined payload fields", () => {
    const kernel = create();
    kernel.boot();

    for (const kind of ["terminal", "notepad", "calculator", "files", "task-manager"] as const) {
      expect(kernel.spawnApp(kind).ok).toBe(true);
    }

    kernel.tick();
    kernel.setScheduler("PRIORITY");
    kernel.setPageReplacement("LRU");
    expect(kernel.injectChaos("memory-leak").ok).toBe(true);

    for (let index = 0; index < 8; index += 1) {
      kernel.tick();
    }

    const known = new Set<string>(KERNEL_EVENT_TYPES);
    const events = kernel.getEvents();
    expect(events.length).toBeGreaterThan(0);

    for (const event of events) {
      expect(known.has(event.type), `unknown event type ${event.type}`).toBe(true);
      expect(Number.isInteger(event.seq)).toBe(true);
      expect(event.seq).toBeGreaterThan(0);
      expect(Number.isInteger(event.tick)).toBe(true);
      expect(event.tick).toBeGreaterThanOrEqual(0);
      expect(event.tick).toBeLessThanOrEqual(kernel.getSnapshot().kernel.tick);
      assertNoUndefined(event.payload, `${event.type}#${event.seq}.payload`);
    }
  });

  it("returns the newest events in chronological order", () => {
    const kernel = create();
    kernel.boot();
    expect(kernel.spawnApp("terminal").ok).toBe(true);
    expect(kernel.spawnApp("notepad").ok).toBe(true);
    kernel.tick();

    const all = kernel.getEvents();
    const newest = kernel.getEvents(3);
    expect(newest).toHaveLength(3);
    expect(newest).toEqual(all.slice(-3));

    for (let index = 1; index < newest.length; index += 1) {
      expect(newest[index]?.seq ?? 0).toBeGreaterThan(newest[index - 1]?.seq ?? 0);
    }

    expect(kernel.getEvents(0)).toEqual([]);
  });

  it("unsubscribes one listener without affecting another", () => {
    const kernel = create();
    kernel.boot();

    const firstEvents: KernelEvent[] = [];
    const secondEvents: KernelEvent[] = [];
    let firstSnapshots = 0;
    let secondSnapshots = 0;

    const unsubscribeFirstEvents = kernel.subscribeEvents((event) => {
      firstEvents.push(event);
    });
    kernel.subscribeEvents((event) => {
      secondEvents.push(event);
    });
    const unsubscribeFirstSnapshots = kernel.subscribe(() => {
      firstSnapshots += 1;
    });
    kernel.subscribe(() => {
      secondSnapshots += 1;
    });

    unsubscribeFirstEvents();
    unsubscribeFirstSnapshots();

    expect(kernel.spawnApp("calculator").ok).toBe(true);

    expect(firstEvents).toEqual([]);
    expect(secondEvents.some((event) => event.type === "process:created")).toBe(true);
    expect(firstSnapshots).toBe(0);
    expect(secondSnapshots).toBeGreaterThan(0);
  });

  it("resets to the same snapshot as a fresh boot except seq", () => {
    const fresh = create();
    fresh.boot();
    const freshSnapshot = fresh.getSnapshot().kernel;

    const kernel = create();
    kernel.boot();
    expect(kernel.spawnApp("terminal").ok).toBe(true);
    expect(kernel.spawnApp("notepad").ok).toBe(true);
    kernel.tick();
    kernel.setScheduler("PRIORITY");
    kernel.setPageReplacement("LRU");
    kernel.injectChaos("memory-leak");
    kernel.tick();

    const seqBeforeReset = kernel.getSnapshot().kernel.lastEventSeq;
    kernel.reset();

    const resetSnapshot = kernel.getSnapshot().kernel;
    expect({ ...resetSnapshot, lastEventSeq: 0 }).toEqual({
      ...freshSnapshot,
      lastEventSeq: 0,
    });
    expect(resetSnapshot.lastEventSeq).toBeGreaterThan(seqBeforeReset);

    const eventTypes = kernel.getEvents().map((event) => event.type);
    expect(eventTypes.slice(0, 2)).toEqual(["kernel:reset", "kernel:booted"]);
    expect(
      eventTypes.every(
        (type) => type === "kernel:reset" || type === "kernel:booted" || type === "kernel:log",
      ),
    ).toBe(true);
    assertObserverInvariants(kernel);
  });
});
