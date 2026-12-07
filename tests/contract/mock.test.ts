import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { createMockKernel } from "../../src/mocks/mock-kernel";
import {
  MOCK_SCENARIO_NAMES,
  createMockScenarios,
} from "../../src/mocks/scenarios";
import {
  CPU_TIMELINE_LIMIT,
  FRAME_COUNT,
  FRAME_SIZE_MB,
  SPEED_MAX,
  SPEED_MIN,
  SWAP_TOTAL_MB,
} from "../../src/shared/constants";
import type {
  AppKind,
  KernelClient,
  KernelEvent,
  KernelSnapshot,
  Pid,
  ProcessState,
  SyscallName,
  SyscallResult,
} from "../../src/shared/contracts";

const APP_KINDS: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

interface ContractKernel extends KernelClient {
  boot(): void;
  tick(): void;
}

function pidOf(result: { ok: boolean; pid?: Pid }): Pid {
  if (!result.ok || result.pid === undefined) {
    throw new Error("Expected spawn to succeed.");
  }

  return result.pid;
}

function expectOk<K extends SyscallName>(result: SyscallResult<K>): void {
  if (!result.ok) {
    throw new Error(`Expected syscall to succeed, got ${result.error.code}.`);
  }
}

function processStates(snapshot: KernelSnapshot): ProcessState[] {
  return snapshot.processes.map((process) => process.state);
}

function assertKernelInvariants(snapshot: KernelSnapshot): void {
  const running = snapshot.processes.filter(
    (process) => process.state === "RUNNING",
  );

  expect(snapshot.booted).toBe(true);
  expect(running.length).toBeLessThanOrEqual(1);

  if (snapshot.scheduler.currentPid !== null) {
    const current = snapshot.processes.find(
      (process) => process.pid === snapshot.scheduler.currentPid,
    );
    expect(current?.state).toBe("RUNNING");
  }

  if (running[0]) {
    expect(snapshot.scheduler.currentPid).toBe(running[0].pid);
  } else {
    expect(snapshot.scheduler.currentPid).toBeNull();
  }

  const readyPids = snapshot.scheduler.readyQueue;
  expect(new Set(readyPids).size).toBe(readyPids.length);

  for (const pid of readyPids) {
    expect(
      snapshot.processes.find((process) => process.pid === pid)?.state,
    ).toBe("READY");
  }

  const sortedPids = snapshot.processes.map((process) => process.pid);
  expect(sortedPids).toEqual([...sortedPids].sort((left, right) => left - right));

  for (const process of snapshot.processes) {
    if (process.state !== "DONE") {
      continue;
    }

    expect(process.heldResources).toEqual([]);
    expect(process.openFileCount).toBe(0);
    expect(process.waitingFor).toBeNull();
    expect(
      snapshot.memory.frames.some((frame) => frame.ownerPid === process.pid),
    ).toBe(false);
  }

  expect(snapshot.memory.frames).toHaveLength(FRAME_COUNT);
  expect(
    snapshot.memory.freeFrames + snapshot.memory.usedFrames,
  ).toBe(snapshot.memory.frames.length);
  expect(
    snapshot.memory.swapUsedMB +
      snapshot.memory.swapFreeSlots * FRAME_SIZE_MB,
  ).toBe(SWAP_TOTAL_MB);
  expect(snapshot.memory.internalFragmentationMB).toBeGreaterThanOrEqual(0);
  expect(snapshot.memory.externalFragmentationMB).toBe(0);

  expect(snapshot.resources.map((resource) => resource.id)).toEqual([
    "R1",
    "R2",
    "R3",
  ]);

  if (snapshot.deadlock.cycle.length > 0) {
    for (const pid of snapshot.deadlock.cycle) {
      expect(
        snapshot.processes.find((process) => process.pid === pid)?.state,
      ).toBe("WAITING");
    }
  }

  expect(snapshot.cpuTimeline.length).toBeLessThanOrEqual(CPU_TIMELINE_LIMIT);

  for (let index = 1; index < snapshot.cpuTimeline.length; index += 1) {
    const previous = snapshot.cpuTimeline[index - 1];
    const current = snapshot.cpuTimeline[index];

    if (previous && current) {
      expect(current.tick).toBeGreaterThan(previous.tick);
    }
  }

  expect(snapshot.stats.cpuBusyTicks + snapshot.stats.cpuIdleTicks)
    .toBeGreaterThanOrEqual(0);
  expect(snapshot.lastEventSeq).toBeGreaterThanOrEqual(0);
}

function assertObserverInvariants(kernel: ContractKernel): void {
  const events = kernel.getEvents();

  for (let index = 1; index < events.length; index += 1) {
    expect(events[index]!.seq).toBeGreaterThan(events[index - 1]!.seq);
  }

  assertKernelInvariants(kernel.getSnapshot().kernel);
}

/**
 * The reusable observer contract suite. K-021 can call the same function with
 * `createKernel()` once the real facade exposes `tick()`.
 */
export function runObserverContractSuite(
  label: string,
  createKernel: () => ContractKernel,
): void {
  describe(`${label} observer contract`, () => {
    it("boots once and returns a stable snapshot between changes", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.boot();

      const first = kernel.getSnapshot();
      expect(kernel.getSnapshot()).toBe(first);
      expect(first.kernel.booted).toBe(true);
      expect(first.kernel.tick).toBe(0);

      kernel.tick();
      expect(kernel.getSnapshot()).not.toBe(first);
      assertObserverInvariants(kernel);
    });

    it("spawns, lists, and kills processes through the client", () => {
      const kernel = createKernel();
      kernel.boot();
      const spawned = kernel.spawnApp("terminal");
      const pid = pidOf(spawned);

      let snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.processes).toHaveLength(1);
      expect(snapshot.processes[0]?.pid).toBe(pid);
      expect(snapshot.processes[0]?.state).toBe("READY");
      expect(snapshot.memory.usedFrames).toBeGreaterThan(0);
      expect(snapshot.scheduler.readyQueue).toContain(pid);

      const listed = kernel.syscall(pid, "listProcesses", {});
      expectOk(listed);
      if (!listed.ok) {
        throw new Error("listProcesses failed.");
      }
      expect(listed.data.processes.map((process) => process.pid)).toContain(pid);

      expectOk(kernel.closeApp(pid));
      snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.processes[0]?.state).toBe("DONE");
      expect(snapshot.scheduler.readyQueue).not.toContain(pid);
      expect(snapshot.memory.frames.some((frame) => frame.ownerPid === pid)).toBe(
        false,
      );

      expectOk(kernel.closeApp(pid));
      assertObserverInvariants(kernel);
    });

    it("pauses, steps exactly once, resumes, and clamps speed", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.spawnApp("calculator");
      kernel.pause();

      const before = kernel.getSnapshot().kernel.tick;
      kernel.tick();
      expect(kernel.getSnapshot().kernel.tick).toBe(before);

      kernel.step();
      expect(kernel.getSnapshot().kernel.tick).toBe(before + 1);
      kernel.step();
      expect(kernel.getSnapshot().kernel.tick).toBe(before + 2);

      kernel.resume();
      kernel.tick();
      expect(kernel.getSnapshot().kernel.tick).toBe(before + 3);

      kernel.setSpeed(100);
      expect(kernel.getSnapshot().speed).toBe(SPEED_MAX);
      kernel.setSpeed(0);
      expect(kernel.getSnapshot().speed).toBe(SPEED_MIN);
      assertObserverInvariants(kernel);
    });

    it("publishes events and supports unsubscribing listeners", () => {
      const kernel = createKernel();
      kernel.boot();
      const events: KernelEvent[] = [];
      let snapshotChanges = 0;

      const unsubscribeEvents = kernel.subscribeEvents((event) => {
        events.push(event);
      });
      const unsubscribeSnapshots = kernel.subscribe(() => {
        snapshotChanges += 1;
      });

      const pid = pidOf(kernel.spawnApp("notepad"));
      expect(snapshotChanges).toBeGreaterThan(0);
      expect(events.some((event) => event.type === "process:created")).toBe(
        true,
      );

      const eventCount = events.length;
      const changeCount = snapshotChanges;
      unsubscribeEvents();
      unsubscribeSnapshots();
      kernel.closeApp(pid);
      kernel.tick();

      expect(events.length).toBe(eventCount);
      expect(snapshotChanges).toBe(changeCount);
      assertObserverInvariants(kernel);
    });

    it("returns the newest events in chronological order", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.spawnApp("terminal");
      kernel.spawnApp("notepad");

      const all = kernel.getEvents();
      const newest = kernel.getEvents(3);
      expect(newest).toHaveLength(3);
      expect(newest).toEqual(all.slice(-3));

      for (let index = 1; index < newest.length; index += 1) {
        expect(newest[index]!.seq).toBeGreaterThan(newest[index - 1]!.seq);
      }

      expect(kernel.getEvents(0)).toEqual([]);
    });

    it("resets to a clean boot", () => {
      const kernel = createKernel();
      kernel.boot();
      kernel.spawnApp("terminal");
      kernel.spawnApp("notepad");
      kernel.tick();
      kernel.injectChaos("memory-leak");
      kernel.setScheduler("PRIORITY");
      kernel.setPageReplacement("LRU");
      kernel.reset();

      const snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.booted).toBe(true);
      expect(snapshot.tick).toBe(0);
      expect(snapshot.processes).toEqual([]);
      expect(snapshot.scheduler.readyQueue).toEqual([]);
      expect(snapshot.scheduler.currentPid).toBeNull();
      expect(snapshot.memory.usedFrames).toBe(0);
      expect(snapshot.memory.swapUsedMB).toBe(0);
      expect(snapshot.stats.processesCreated).toBe(0);
      expect(snapshot.deadlock.detected).toBe(false);

      const eventTypes = kernel.getEvents().map((event) => event.type);
      expect(eventTypes).toContain("kernel:reset");
      expect(eventTypes).toContain("kernel:booted");
      assertObserverInvariants(kernel);
    });

    it("keeps invariants while ticking five apps", () => {
      const kernel = createKernel();
      kernel.boot();

      for (const kind of APP_KINDS) {
        expect(kernel.spawnApp(kind).ok).toBe(true);
      }

      for (let index = 0; index < 40; index += 1) {
        kernel.tick();
        assertObserverInvariants(kernel);
      }

      const snapshot = kernel.getSnapshot().kernel;
      expect(snapshot.stats.processesCreated).toBe(APP_KINDS.length);
      expect(snapshot.cpuTimeline.length).toBe(40);
      expect(
        snapshot.stats.cpuBusyTicks + snapshot.stats.cpuIdleTicks,
      ).toBe(40);
      expect(snapshot.memory.usedFrames).toBeGreaterThan(0);
    });
  });
}

runObserverContractSuite("mock kernel", () => createMockKernel());

describe("mock scenarios", () => {
  const scenarios = createMockScenarios();

  for (const name of MOCK_SCENARIO_NAMES) {
    it(`provides panel-ready data for "${name}"`, () => {
      const fixture = scenarios[name];

      assertKernelInvariants(fixture.snapshot);
      expect(fixture.snapshot.cpuTimeline.length).toBeGreaterThan(0);
      expect(fixture.snapshot.filesystem.type).toBe("directory");
      expect(fixture.snapshot.filesystem.children?.length).toBeGreaterThan(0);
      expect(fixture.events.length).toBeGreaterThan(0);

      const sequences = fixture.events.map((event) => event.seq);
      expect(sequences).toEqual([...sequences].sort((left, right) => left - right));
      expect(fixture.snapshot.lastEventSeq).toBeGreaterThanOrEqual(
        sequences[sequences.length - 1] ?? 0,
      );
    });
  }

  it("describes the clean boot with free frames and no processes", () => {
    const boot = scenarios.boot.snapshot;
    expect(boot.processes).toEqual([]);
    expect(boot.memory.freeFrames).toBe(FRAME_COUNT);
    expect(boot.memory.usedFrames).toBe(0);
    expect(boot.stats.processesCreated).toBe(0);
  });

  it("describes five apps with a live timeline and memory frames", () => {
    const apps = scenarios.apps.snapshot;
    expect(apps.processes).toHaveLength(5);
    expect(processStates(apps)).toContain("RUNNING");
    expect(processStates(apps)).toContain("READY");
    expect(apps.memory.frames.filter((frame) => frame.ownerPid !== null))
      .toHaveLength(apps.memory.usedFrames);
    expect(apps.cpuTimeline.length).toBeGreaterThan(1);
    expect(apps.stats.processesCreated).toBe(5);
  });

  it("describes memory pressure with swapped pages and a full frame table", () => {
    const pressure = scenarios["memory-pressure"].snapshot;
    expect(pressure.memory.swapUsedMB).toBeGreaterThan(0);
    expect(pressure.memory.pageFaults).toBeGreaterThan(0);
    expect(pressure.memory.frames.some((frame) => frame.ownerPid !== null)).toBe(
      true,
    );
    expect(
      pressure.processes.some((process) => process.swappedPages > 0),
    ).toBe(true);
  });

  it("describes a detected deadlock cycle with resources held inside it", () => {
    const deadlock = scenarios.deadlock.snapshot;
    expect(deadlock.deadlock.detected).toBe(true);
    expect(deadlock.deadlock.cycle).toHaveLength(2);
    expect(deadlock.deadlock.resources).toEqual(
      expect.arrayContaining(["R1", "R2"]),
    );
    expect(deadlock.deadlock.freezeUntilTick).not.toBeNull();
    expect(deadlock.deadlock.victimPid).not.toBeNull();
    expect(deadlock.deadlock.recoveredAtTick).toBeNull();
  });

  it("describes recovery with a dead victim and no active cycle", () => {
    const recovery = scenarios.recovery.snapshot;
    expect(recovery.deadlock.detected).toBe(false);
    expect(recovery.deadlock.cycle).toEqual([]);
    expect(recovery.deadlock.recoveredAtTick).not.toBeNull();
    expect(recovery.deadlock.victimPid).not.toBeNull();

    const victim = recovery.processes.find(
      (process) => process.pid === recovery.deadlock.victimPid,
    );
    expect(victim?.state).toBe("DONE");
    expect(victim?.exitReason).toBe("deadlock");
  });
});

describe("mock kernel live scenarios", () => {
  it("spawns five apps and updates the timeline and stats", () => {
    const kernel = createMockKernel({ boot: true });

    for (const kind of APP_KINDS) {
      expect(kernel.spawnApp(kind).ok).toBe(true);
    }

    let snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.processes).toHaveLength(5);
    expect(snapshot.stats.processesCreated).toBe(5);
    expect(snapshot.memory.usedFrames).toBe(9);

    for (let index = 0; index < 12; index += 1) {
      kernel.tick();
    }

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.cpuTimeline).toHaveLength(12);
    expect(snapshot.stats.cpuBusyTicks + snapshot.stats.cpuIdleTicks).toBe(12);
    expect(processStates(snapshot)).toContain("RUNNING");
    expect(kernel.getEvents().some((event) => event.type === "process:dispatched"))
      .toBe(true);
    assertObserverInvariants(kernel);
  });

  it("switches schedulers without breaking the ready queue", () => {
    const kernel = createMockKernel({ boot: true });

    for (const kind of APP_KINDS) {
      kernel.spawnApp(kind);
    }

    kernel.tick();
    kernel.setScheduler("PRIORITY");
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("PRIORITY");
    kernel.tick();
    kernel.setScheduler("SJF");
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("SJF");
    kernel.tick();
    kernel.setScheduler("ROUND_ROBIN");
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe(
      "ROUND_ROBIN",
    );

    const eventTypes = kernel.getEvents().map((event) => event.type);
    expect(eventTypes.filter((type) => type === "scheduler:changed")).toHaveLength(
      3,
    );
    assertObserverInvariants(kernel);
  });

  it("fills memory and swaps a page when the leak needs a frame", () => {
    const kernel = createMockKernel({ boot: true });

    for (const kind of APP_KINDS) {
      kernel.spawnApp(kind);
    }

    for (let index = 0; index < 7; index += 1) {
      kernel.spawnApp("calculator");
    }

    let snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.memory.usedFrames).toBe(FRAME_COUNT);
    expect(snapshot.memory.freeFrames).toBe(0);

    const injected = kernel.injectChaos("memory-leak");
    expect(injected.ok).toBe(true);

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.memory.swapUsedMB).toBeGreaterThan(0);
    expect(snapshot.stats.swapsOut).toBeGreaterThan(0);
    expect(kernel.getEvents().some((event) => event.type === "memory:page-swapped-out"))
      .toBe(true);

    for (let index = 0; index < 10; index += 1) {
      kernel.tick();
    }

    assertObserverInvariants(kernel);
  });

  it("detects the forced deadlock, freezes, and recovers", () => {
    const kernel = createMockKernel({ boot: true });
    kernel.spawnApp("terminal");

    const injected = kernel.injectChaos("force-deadlock");
    expect(injected.ok).toBe(true);

    let snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.deadlock.detected).toBe(true);
    expect(snapshot.deadlock.cycle).toHaveLength(2);
    expect(snapshot.deadlock.resources).toEqual(
      expect.arrayContaining(["R1", "R2"]),
    );
    expect(snapshot.deadlock.victimPid).not.toBeNull();

    const freezeUntil = snapshot.deadlock.freezeUntilTick;
    expect(freezeUntil).not.toBeNull();

    for (let index = 0; index < 3; index += 1) {
      kernel.tick();
    }

    snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.tick).toBe(3);
    expect(snapshot.deadlock.detected).toBe(false);
    expect(snapshot.deadlock.cycle).toEqual([]);
    expect(snapshot.deadlock.recoveredAtTick).not.toBeNull();
    expect(snapshot.stats.deadlocksDetected).toBe(1);
    expect(snapshot.stats.deadlocksRecovered).toBe(1);

    const victim = snapshot.processes.find(
      (process) => process.pid === snapshot.deadlock.victimPid,
    );
    expect(victim?.state).toBe("DONE");
    expect(
      kernel.getEvents().some((event) => event.type === "deadlock:recovered"),
    ).toBe(true);
    assertObserverInvariants(kernel);
  });

  it("spawns fork-bomb children deterministically", () => {
    const kernel = createMockKernel({ boot: true });
    expect(kernel.injectChaos("fork-bomb").ok).toBe(true);

    for (let index = 0; index < 4; index += 1) {
      kernel.tick();
    }

    const snapshot = kernel.getSnapshot().kernel;
    const children = snapshot.processes.filter(
      (process) => process.kind === "fork-bomb-child",
    );
    expect(children.length).toBeGreaterThanOrEqual(4);
    expect(snapshot.stats.processesCreated).toBeGreaterThanOrEqual(5);
    assertObserverInvariants(kernel);
  });

  it("serves file-system syscalls with typed results", () => {
    const kernel = createMockKernel({ boot: true });
    const pid = pidOf(kernel.spawnApp("notepad"));

    const opened = kernel.syscall(pid, "open", {
      path: "/home/notes/os-notes.txt",
      mode: "r",
    });
    expectOk(opened);
    if (!opened.ok) {
      throw new Error("open failed.");
    }

    const handle = opened.data.handle;
    const read = kernel.syscall(pid, "read", { handle });
    expectOk(read);
    if (!read.ok) {
      throw new Error("read failed.");
    }
    expect(read.data.data).toContain("Process states");
    expect(read.outcome).toBe("blocked");

    kernel.tick();
    kernel.tick();

    const readdir = kernel.syscall(pid, "readdir", { path: "/home" });
    expectOk(readdir);
    if (!readdir.ok) {
      throw new Error("readdir failed.");
    }
    expect(readdir.data.entries.map((entry) => entry.name)).toEqual(
      expect.arrayContaining(["notes", "readme.txt"]),
    );

    const stat = kernel.syscall(pid, "stat", { path: "/home/readme.txt" });
    expectOk(stat);
    if (!stat.ok) {
      throw new Error("stat failed.");
    }
    expect(stat.data.entry.type).toBe("file");

    const mkdir = kernel.syscall(pid, "mkdir", { path: "/home/demo" });
    expectOk(mkdir);

    const writable = kernel.syscall(pid, "open", {
      path: "/home/demo/hello.txt",
      mode: "w",
    });
    expectOk(writable);
    if (!writable.ok) {
      throw new Error("open for write failed.");
    }

    const write = kernel.syscall(pid, "write", {
      handle: writable.data.handle,
      data: "hello from the mock\n",
    });
    expectOk(write);
    if (!write.ok) {
      throw new Error("write failed.");
    }
    expect(write.data.bytesWritten).toBeGreaterThan(0);

    kernel.tick();
    kernel.tick();

    const written = kernel.syscall(pid, "stat", {
      path: "/home/demo/hello.txt",
    });
    expectOk(written);
    if (!written.ok) {
      throw new Error("stat after write failed.");
    }
    expect(written.data.entry.sizeBytes).toBeGreaterThan(0);
    expectOk(kernel.syscall(pid, "close", { handle: writable.data.handle }));
    assertObserverInvariants(kernel);
  });

  it("returns typed errors instead of throwing", () => {
    const kernel = createMockKernel({ boot: true });
    const pid = pidOf(kernel.spawnApp("terminal"));

    const missing = kernel.syscall(pid, "stat", { path: "/missing" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
    }

    const badApp = kernel.spawnApp("calculator", { priority: 99 });
    expect(badApp.ok).toBe(false);
    if (!badApp.ok) {
      expect(badApp.error.code).toBe("INVALID_ARGUMENT");
    }

    const missingProcess = kernel.closeApp(999);
    expect(missingProcess.ok).toBe(false);
    if (!missingProcess.ok) {
      expect(missingProcess.error.code).toBe("NOT_FOUND");
    }

    expect(kernel.getSnapshot().kernel.booted).toBe(true);
  });

  it("requires a boot before serving actions", () => {
    const kernel = createMockKernel();

    expect(kernel.getSnapshot().kernel.booted).toBe(false);
    expect(kernel.spawnApp("terminal").ok).toBe(false);
    expect(kernel.injectChaos("memory-leak").ok).toBe(false);
    expect(kernel.getEvents()).toEqual([]);
  });

  it("keeps invariants through a long mixed chaos run", () => {
    const kernel = createMockKernel({ boot: true });

    for (const kind of APP_KINDS) {
      expect(kernel.spawnApp(kind).ok).toBe(true);
    }

    expect(kernel.injectChaos("fork-bomb").ok).toBe(true);
    expect(kernel.injectChaos("memory-leak").ok).toBe(true);

    for (let index = 0; index < 120; index += 1) {
      kernel.tick();
      assertObserverInvariants(kernel);
    }

    const snapshot = kernel.getSnapshot().kernel;
    expect(snapshot.tick).toBe(120);
    expect(snapshot.stats.processesCreated).toBeGreaterThan(10);
    expect(snapshot.processes.length).toBeLessThanOrEqual(64);
  });
});

function sourceFiles(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...sourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }

  return files;
}

describe("mock module boundaries", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  const mockDir = join(root, "src/mocks");

  it("imports only shared contracts and constants", () => {
    const sources = readdirSync(mockDir).filter((file) => file.endsWith(".ts"));

    for (const file of sources) {
      const source = readFileSync(join(mockDir, file), "utf8");
      const specifiers = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map(
        (match) => match[1],
      );

      for (const specifier of specifiers) {
        expect(
          specifier?.startsWith("../shared/") || specifier?.startsWith("./"),
        ).toBe(true);
      }
    }
  });

  it("is not imported by production source outside src/mocks", () => {
    const productionFiles = sourceFiles(join(root, "src")).filter(
      (file) => !file.startsWith(mockDir),
    );

    expect(productionFiles.length).toBeGreaterThan(0);

    for (const file of productionFiles) {
      const source = readFileSync(file, "utf8");
      expect(source).not.toMatch(/(?:from\s+|import\s*\()\s*["'][^"']*mocks/);
    }
  });
});
