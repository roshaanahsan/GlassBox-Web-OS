import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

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
  type ProcessKind,
} from "../../src/shared/contracts";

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
