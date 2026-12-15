import { describe, expect, it } from "vitest";

import { createKernel } from "../../src/kernel/kernel";
import type { KernelEventType, Pid } from "../../src/shared/contracts";

type Kernel = ReturnType<typeof createKernel>;

const ALL_EVENT_TYPES = [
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
] as const satisfies readonly KernelEventType[];

type MissingEventType = Exclude<KernelEventType, (typeof ALL_EVENT_TYPES)[number]>;

function spawnOk(
  kernel: Kernel,
  kind: Parameters<Kernel["spawnApp"]>[0],
  options?: Parameters<Kernel["spawnApp"]>[1],
): Pid {
  const result = kernel.spawnApp(kind, options);

  if (!result.ok) {
    throw new Error(`Spawn of ${kind} failed: ${result.error.code} ${result.error.message}`);
  }

  return result.pid;
}

function requireProcessState(kernel: Kernel, pid: Pid, state: string): void {
  const process = kernel.getSnapshot().kernel.processes.find((row) => row.pid === pid);

  if (process?.state !== state) {
    throw new Error(`Expected PID ${pid} to be ${state}, found ${process?.state ?? "missing"}.`);
  }
}

function tickUntilRunning(kernel: Kernel, pid: Pid): void {
  for (let index = 0; index < 20; index += 1) {
    const state = kernel.getSnapshot().kernel.processes.find((row) => row.pid === pid)?.state;

    if (state === "RUNNING") {
      return;
    }

    kernel.tick();
  }

  throw new Error(`PID ${pid} never became RUNNING.`);
}

describe("event type coverage", () => {
  it("emits every KernelEventType across deliberate scenarios", () => {
    const coverageComplete: MissingEventType extends never ? true : never = true;
    expect(coverageComplete).toBe(true);

    const seen = new Set<KernelEventType>();
    const record = (kernel: Kernel): void => {
      for (const event of kernel.getEvents()) {
        seen.add(event.type);
      }
    };

    // Lifecycle, scheduler switches, preemption, exit, kill, chaos, policy, reset.
    {
      const kernel = createKernel();
      kernel.boot();
      record(kernel);

      const worker = spawnOk(kernel, "terminal", { burstTicks: 100, idleTicks: 0 });

      // Five RR ticks cross the 4-tick quantum and emit process:preempted.
      for (let index = 0; index < 5; index += 1) {
        kernel.tick();
      }

      kernel.setScheduler("PRIORITY");
      kernel.setScheduler("SJF");
      kernel.setScheduler("ROUND_ROBIN");
      kernel.setPageReplacement("LRU");
      kernel.setPageReplacement("FIFO");
      tickUntilRunning(kernel, worker);
      record(kernel);

      expect(kernel.syscall(worker, "exit", { code: 0 }).ok).toBe(true);
      record(kernel);
      requireProcessState(kernel, worker, "DONE");

      const victim = spawnOk(kernel, "calculator");
      expect(kernel.closeApp(victim).ok).toBe(true);
      expect(kernel.injectChaos("memory-leak").ok).toBe(true);
      record(kernel);

      kernel.reset();
      record(kernel);
    }

    // Filesystem, resources, and syscall entry/exit.
    {
      const kernel = createKernel();
      kernel.boot();
      const worker = spawnOk(kernel, "terminal");

      kernel.tick();
      tickUntilRunning(kernel, worker);

      expect(kernel.syscall(worker, "mkdir", { path: "/tmp/coverage" }).ok).toBe(true);
      const opened = kernel.syscall(worker, "open", {
        path: "/tmp/coverage/log.txt",
        mode: "w",
      });
      expect(opened.ok).toBe(true);

      if (!opened.ok) {
        throw new Error("open failed.");
      }

      expect(
        kernel.syscall(worker, "write", { handle: opened.data.handle, data: "coverage\n" }).ok,
      ).toBe(true);
      expect(kernel.syscall(worker, "close", { handle: opened.data.handle }).ok).toBe(true);
      kernel.tick();
      kernel.tick();
      expect(kernel.syscall(worker, "unlink", { path: "/tmp/coverage/log.txt" }).ok).toBe(true);

      tickUntilRunning(kernel, worker);
      expect(kernel.syscall(worker, "requestResource", { resourceId: "R1" }).ok).toBe(true);
      expect(kernel.syscall(worker, "releaseResource", { resourceId: "R1" }).ok).toBe(true);
      record(kernel);
    }

    // Memory pressure: page faults, swap out/in, and freeing frames.
    {
      const kernel = createKernel();
      kernel.boot();

      for (let index = 0; index < 8; index += 1) {
        spawnOk(kernel, "task-manager");
      }

      spawnOk(kernel, "task-manager");

      for (let index = 0; index < 6; index += 1) {
        kernel.tick();
      }

      expect(kernel.closeApp(1).ok).toBe(true);
      record(kernel);
    }

    // OOM: a small kernel with a growing leak forces a victim kill.
    {
      const kernel = createKernel({ memoryTotalMB: 128, swapTotalMB: 64 });
      kernel.boot();
      const victim = spawnOk(kernel, "terminal");

      if (victim !== 1) {
        throw new Error(`Expected the terminal to be PID 1, got ${victim}.`);
      }

      expect(kernel.injectChaos("memory-leak").ok).toBe(true);

      for (let index = 0; index < 6; index += 1) {
        kernel.tick();
      }

      record(kernel);
      expect(kernel.getSnapshot().kernel.stats.oomKills).toBeGreaterThanOrEqual(1);
    }

    // Deadlock detection, freeze, and recovery.
    {
      const kernel = createKernel();
      kernel.boot();
      expect(kernel.injectChaos("force-deadlock").ok).toBe(true);

      for (let index = 0; index < 20; index += 1) {
        kernel.tick();

        if (kernel.getSnapshot().kernel.stats.deadlocksRecovered > 0) {
          break;
        }
      }

      record(kernel);
      expect(kernel.getSnapshot().kernel.stats.deadlocksRecovered).toBe(1);
    }

    const missing = ALL_EVENT_TYPES.filter((type) => !seen.has(type));
    expect(missing).toEqual([]);
    expect([...seen].sort()).toEqual([...ALL_EVENT_TYPES].sort());
  });
});
