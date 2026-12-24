import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { createMockKernel } from "../../src/mocks/mock-kernel";
import { MOCK_SCENARIO_NAMES, createMockScenarios } from "../../src/mocks/scenarios";
import { FRAME_COUNT } from "../../src/shared/constants";
import type { KernelSnapshot, ProcessState } from "../../src/shared/contracts";
import { assertKernelInvariants, assertObserverInvariants } from "./invariants";
import { APP_KINDS, expectOk, pidOf } from "./observer-suite";

function processStates(snapshot: KernelSnapshot): ProcessState[] {
  return snapshot.processes.map((process) => process.state);
}

describe("mock scenarios", () => {
  const scenarios = createMockScenarios();

  for (const name of MOCK_SCENARIO_NAMES) {
    it(`provides panel-ready data for "${name}"`, () => {
      const fixture = scenarios[name];

      assertKernelInvariants(fixture.snapshot, { allowMockFixturePageDrift: true });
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
    expect(apps.memory.frames.filter((frame) => frame.ownerPid !== null)).toHaveLength(
      apps.memory.usedFrames,
    );
    expect(apps.cpuTimeline.length).toBeGreaterThan(1);
    expect(apps.stats.processesCreated).toBe(5);
  });

  it("describes memory pressure with swapped pages and a full frame table", () => {
    const pressure = scenarios["memory-pressure"].snapshot;
    expect(pressure.memory.swapUsedMB).toBeGreaterThan(0);
    expect(pressure.memory.pageFaults).toBeGreaterThan(0);
    expect(pressure.memory.frames.some((frame) => frame.ownerPid !== null)).toBe(true);
    expect(pressure.processes.some((process) => process.swappedPages > 0)).toBe(true);
  });

  it("describes a detected deadlock cycle with resources held inside it", () => {
    const deadlock = scenarios.deadlock.snapshot;
    expect(deadlock.deadlock.detected).toBe(true);
    expect(deadlock.deadlock.cycle).toHaveLength(2);
    expect(deadlock.deadlock.resources).toEqual(expect.arrayContaining(["R1", "R2"]));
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
    expect(kernel.getEvents().some((event) => event.type === "process:dispatched")).toBe(true);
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
    expect(kernel.getSnapshot().kernel.scheduler.algorithm).toBe("ROUND_ROBIN");

    const eventTypes = kernel.getEvents().map((event) => event.type);
    expect(eventTypes.filter((type) => type === "scheduler:changed")).toHaveLength(3);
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
    expect(kernel.getEvents().some((event) => event.type === "memory:page-swapped-out")).toBe(true);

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
    expect(snapshot.deadlock.resources).toEqual(expect.arrayContaining(["R1", "R2"]));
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
    expect(kernel.getEvents().some((event) => event.type === "deadlock:recovered")).toBe(true);
    assertObserverInvariants(kernel);
  });

  it("spawns fork-bomb children deterministically", () => {
    const kernel = createMockKernel({ boot: true });
    expect(kernel.injectChaos("fork-bomb").ok).toBe(true);

    for (let index = 0; index < 4; index += 1) {
      kernel.tick();
    }

    const snapshot = kernel.getSnapshot().kernel;
    const children = snapshot.processes.filter((process) => process.kind === "fork-bomb-child");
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
      const specifiers = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1]);

      for (const specifier of specifiers) {
        expect(specifier?.startsWith("../shared/") || specifier?.startsWith("./")).toBe(true);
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
