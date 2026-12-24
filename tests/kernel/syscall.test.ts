import { describe, expect, it } from "vitest";

import { createEventBus } from "../../src/kernel/events/event-bus";
import { createLogger } from "../../src/kernel/events/logger";
import { createKernel } from "../../src/kernel/kernel";
import type { SyscallHandlers } from "../../src/kernel/syscall/handlers";
import { createSyscallLayer } from "../../src/kernel/syscall/dispatch";
import { ok } from "../../src/kernel/syscall/errors";
import type {
  KernelEventOf,
  KernelEventType,
  Pid,
  ProcessState,
  SyscallResult,
} from "../../src/shared/contracts";

function eventsOfType<T extends KernelEventType>(
  kernel: ReturnType<typeof createKernel>,
  type: T,
): KernelEventOf<T>[] {
  return kernel.getEvents().filter((event): event is KernelEventOf<T> => event.type === type);
}

function stateOf(kernel: ReturnType<typeof createKernel>, pid: Pid): ProcessState | undefined {
  return kernel.getSnapshot().kernel.processes.find((row) => row.pid === pid)?.state;
}

/** Spawn one app and advance one tick so it is RUNNING. */
function spawnRunning(
  kernel: ReturnType<typeof createKernel>,
  kind: "terminal" | "calculator" = "terminal",
) {
  const spawned = kernel.spawnApp(kind);

  if (!spawned.ok) {
    throw new Error("The test process failed to spawn.");
  }

  kernel.tick();
  expect(stateOf(kernel, spawned.pid)).toBe("RUNNING");
  return spawned.pid;
}

describe("syscall dispatch", () => {
  it("sets KERNEL mode and activeSyscall only while the handler runs", () => {
    const bus = createEventBus(200);
    const logger = createLogger(bus, () => 5);
    let observed: { mode: string; active: unknown } | null = null;
    const handlers = {
      execute: (pid: Pid) => {
        observed = { mode: layer.mode(), active: layer.activeSyscall() };
        return ok<"getpid">({ pid }) as never;
      },
    } as unknown as SyscallHandlers;

    const layer = createSyscallLayer({
      bus,
      now: () => 5,
      logger,
      process: { get: () => ({ state: "RUNNING" }) },
      handlers,
    });

    const result = layer.syscall(7, "getpid", {});

    expect(result).toEqual({ ok: true, data: { pid: 7 }, outcome: "completed" });
    expect(observed).toEqual({
      mode: "KERNEL",
      active: { pid: 7, name: "getpid", startedTick: 5 },
    });
    expect(layer.mode()).toBe("USER");
    expect(layer.activeSyscall()).toBeNull();
    expect(bus.getEvents().map((event) => event.type)).toEqual([
      "syscall:entered",
      "kernel:mode-changed",
      "kernel:mode-changed",
      "syscall:exited",
    ]);
    expect(bus.getEvents()[1]?.payload).toEqual({ mode: "KERNEL", pid: 7, syscall: "getpid" });
    expect(bus.getEvents()[2]?.payload).toEqual({ mode: "USER", pid: null, syscall: null });
  });

  it("rejects an unknown PID before entering KERNEL mode", () => {
    const bus = createEventBus(200);
    const logger = createLogger(bus, () => 0);
    const handlers = {
      execute: () => ok<"getpid">({ pid: 1 }) as never,
    } as unknown as SyscallHandlers;

    const layer = createSyscallLayer({
      bus,
      now: () => 0,
      logger,
      process: { get: () => undefined },
      handlers,
    });

    const result = layer.syscall(99, "getpid", {});

    expect(result).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(layer.mode()).toBe("USER");
    expect(
      bus
        .getEvents()
        .filter(
          (event) => event.type === "syscall:entered" || event.type === "kernel:mode-changed",
        ),
    ).toEqual([]);
    expect(bus.getEvents()).toHaveLength(1);
    expect(bus.getEvents()[0]?.payload).toMatchObject({ level: "warn", source: "syscall" });
  });

  it("emits an error result and a warning log when a handler fails", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnRunning(kernel);

    const result = kernel.syscall(pid, "yield", {});
    expect(result).toEqual({ ok: true, data: null, outcome: "completed" });

    // The process is READY now; a second yield is a state error.
    const failed = kernel.syscall(pid, "yield", {});

    expect(failed).toMatchObject({ ok: false, error: { code: "INVALID_STATE" } });

    const exited = eventsOfType(kernel, "syscall:exited").at(-1);
    expect(exited?.payload).toMatchObject({
      pid,
      name: "yield",
      result: "error",
      errorCode: "INVALID_STATE",
    });
    expect(
      kernel
        .getEvents()
        .filter(
          (event) =>
            event.type === "kernel:log" &&
            event.payload.source === "syscall" &&
            event.payload.message.includes("INVALID_STATE"),
        ),
    ).toHaveLength(1);
    expect(kernel.getSnapshot().kernel.mode).toBe("USER");
    expect(kernel.getSnapshot().kernel.activeSyscall).toBeNull();
  });

  it("returns NOT_IMPLEMENTED for a name outside the contract", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnRunning(kernel);
    const call = kernel.syscall as unknown as (
      pid: Pid,
      name: string,
      args: Record<string, unknown>,
    ) => SyscallResult;

    expect(call(pid, "teleport", {})).toMatchObject({
      ok: false,
      error: { code: "NOT_IMPLEMENTED" },
    });
  });
});

describe("process and memory syscalls", () => {
  it("serves getpid, gettime, and sorted listProcesses without DONE rows", () => {
    const kernel = createKernel();
    kernel.boot();
    const first = spawnRunning(kernel);
    const second = kernel.spawnApp("calculator");

    if (!second.ok) {
      throw new Error("Spawn failed.");
    }

    expect(kernel.syscall(first, "getpid", {})).toEqual({
      ok: true,
      data: { pid: first },
      outcome: "completed",
    });
    expect(kernel.syscall(first, "gettime", {})).toEqual({
      ok: true,
      data: { tick: 1 },
      outcome: "completed",
    });

    kernel.syscall(second.pid, "exit", {});
    const listed = kernel.syscall(first, "listProcesses", {});

    expect(listed.ok).toBe(true);

    if (listed.ok) {
      expect(listed.data.processes.map((row) => row.pid)).toEqual([first]);
    }
  });

  it("spawns through the syscall with the caller as parent and rejects bad arguments", () => {
    const kernel = createKernel();
    kernel.boot();
    const parent = spawnRunning(kernel);

    const spawned = kernel.syscall(parent, "spawn", { kind: "calculator", burstTicks: 2 });
    expect(spawned).toMatchObject({ ok: true, data: { pid: 2 }, outcome: "completed" });
    expect(kernel.getSnapshot().kernel.processes.find((row) => row.pid === 2)?.parentPid).toBe(
      parent,
    );

    const unknownKind = kernel.syscall as unknown as (
      pid: Pid,
      name: "spawn",
      args: { kind: string },
    ) => SyscallResult<"spawn">;
    expect(unknownKind(parent, "spawn", { kind: "penguin" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });

    expect(kernel.syscall(parent, "spawn", { kind: "calculator", memoryMB: -1 })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(kernel.syscall(parent, "spawn", { kind: "calculator", priority: 1.5 })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
  });

  it("rejects invalid exit and kill arguments", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnRunning(kernel);

    expect(kernel.syscall(pid, "exit", { code: -1 })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(kernel.syscall(pid, "kill", { pid: 0 })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(kernel.syscall(pid, "kill", { pid: 999 })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("allocates and frees memory through the syscalls", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnRunning(kernel);
    const before = kernel.getSnapshot().kernel.processes[0]?.memoryRequestedMB ?? 0;
    const beforeFrames = kernel.getSnapshot().kernel.memory.usedFrames;

    const allocated = kernel.syscall(pid, "alloc", { mb: 64 });

    expect(allocated.ok).toBe(true);

    if (allocated.ok) {
      expect(allocated.data.allocatedMB).toBe(64);
      expect(allocated.data.frames).toHaveLength(1);
      expect(allocated.data.internalFragmentationMB).toBe(
        Math.ceil((before + 64) / 64) * 64 - (before + 64),
      );
    }

    expect(kernel.getSnapshot().kernel.processes[0]?.memoryRequestedMB).toBe(before + 64);
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(beforeFrames + 1);

    const freed = kernel.syscall(pid, "free", { mb: 64 });

    expect(freed).toMatchObject({ ok: true, data: { freedMB: 64 } });
    expect(kernel.getSnapshot().kernel.processes[0]?.memoryRequestedMB).toBe(before);
    expect(kernel.getSnapshot().kernel.memory.usedFrames).toBe(beforeFrames);

    expect(kernel.syscall(pid, "alloc", { mb: 0 })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(kernel.syscall(pid, "free", { mb: -5 })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
  });

  it("refuses an allocation larger than memory and swap without changing the request", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnRunning(kernel);
    const before = kernel.getSnapshot().kernel.processes[0]?.memoryRequestedMB ?? 0;

    expect(kernel.syscall(pid, "alloc", { mb: 8192 })).toMatchObject({
      ok: false,
      error: { code: "OUT_OF_MEMORY" },
    });
    expect(kernel.getSnapshot().kernel.processes[0]?.memoryRequestedMB).toBe(before);
  });

  it("blocks on wait and wakes when the child exits", () => {
    const kernel = createKernel();
    kernel.boot();
    const parent = spawnRunning(kernel);

    const child = kernel.syscall(parent, "spawn", { kind: "calculator", burstTicks: 10 });

    if (!child.ok) {
      throw new Error("Child spawn failed.");
    }

    const waited = kernel.syscall(parent, "wait", { pid: child.data.pid });

    expect(waited).toMatchObject({
      ok: true,
      outcome: "blocked",
      data: { childPid: child.data.pid },
    });
    expect(stateOf(kernel, parent)).toBe("WAITING");
    expect(
      kernel.getSnapshot().kernel.processes.find((row) => row.pid === parent)?.waitingFor,
    ).toMatchObject({
      kind: "child",
      childPid: child.data.pid,
    });

    expect(kernel.syscall(child.data.pid, "exit", { code: 0 })).toMatchObject({ ok: true });

    kernel.tick();
    expect(stateOf(kernel, parent)).toBe("RUNNING");

    expect(kernel.syscall(parent, "wait", { pid: child.data.pid })).toMatchObject({
      ok: true,
      outcome: "completed",
      data: { childPid: child.data.pid, state: "DONE" },
    });
    expect(kernel.syscall(parent, "wait", { pid: 999 })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });
});

describe("file-system syscalls", () => {
  it("runs the full open/write/read/close cycle, blocking read and write for two ticks", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnRunning(kernel);

    const opened = kernel.syscall(pid, "open", { path: "/tmp/demo.txt", mode: "w" });
    expect(opened).toMatchObject({ ok: true, outcome: "completed" });

    if (!opened.ok) {
      throw new Error("open failed");
    }

    const wrote = kernel.syscall(pid, "write", { handle: opened.data.handle, data: "hello" });

    expect(wrote).toMatchObject({ ok: true, outcome: "blocked", data: { bytesWritten: 5 } });
    expect(stateOf(kernel, pid)).toBe("WAITING");
    expect(kernel.getSnapshot().kernel.processes[0]?.waitingFor).toMatchObject({
      kind: "io",
      operation: "write",
      wakeAtTick: kernel.getSnapshot().kernel.tick + 2,
    });

    kernel.tick();
    expect(stateOf(kernel, pid)).toBe("WAITING");

    kernel.tick();
    expect(stateOf(kernel, pid)).toBe("RUNNING");

    expect(kernel.syscall(pid, "close", { handle: opened.data.handle })).toMatchObject({
      ok: true,
      outcome: "completed",
    });

    const reading = kernel.syscall(pid, "open", { path: "/tmp/demo.txt", mode: "r" });
    expect(reading.ok).toBe(true);

    if (!reading.ok) {
      throw new Error("open for read failed");
    }

    const read = kernel.syscall(pid, "read", { handle: reading.data.handle, bytes: 3 });

    expect(read).toMatchObject({ ok: true, outcome: "blocked", data: { data: "hel", bytes: 3 } });
    expect(stateOf(kernel, pid)).toBe("WAITING");

    kernel.tick();
    kernel.tick();
    expect(stateOf(kernel, pid)).toBe("RUNNING");

    expect(kernel.syscall(pid, "close", { handle: reading.data.handle })).toMatchObject({
      ok: true,
    });
  });

  it("serves readdir, stat, mkdir, and unlink with typed errors", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnRunning(kernel);

    expect(kernel.syscall(pid, "readdir", { path: "/home" })).toMatchObject({
      ok: true,
      data: { entries: expect.arrayContaining([expect.objectContaining({ name: "readme.txt" })]) },
    });
    expect(kernel.syscall(pid, "stat", { path: "/home/readme.txt" })).toMatchObject({
      ok: true,
      data: { entry: { type: "file" } },
    });
    expect(kernel.syscall(pid, "mkdir", { path: "/tmp/syscall" })).toMatchObject({
      ok: true,
      data: { path: "/tmp/syscall" },
    });
    expect(kernel.syscall(pid, "mkdir", { path: "/tmp/syscall" })).toMatchObject({
      ok: false,
      error: { code: "IO_ERROR" },
    });
    expect(kernel.syscall(pid, "unlink", { path: "/tmp/syscall" })).toMatchObject({ ok: true });
    expect(kernel.syscall(pid, "stat", { path: "/tmp/syscall" })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(kernel.syscall(pid, "open", { path: "home/x.txt", mode: "w" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
    expect(kernel.syscall(pid, "close", { handle: 999 })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("serves file I/O to a READY caller and charges the wait when it next runs", () => {
    const kernel = createKernel({ defaultQuantumTicks: 1 });
    kernel.boot();
    const running = spawnRunning(kernel);
    const idle = kernel.spawnApp("calculator");

    if (!idle.ok) {
      throw new Error("Spawn failed.");
    }

    const opened = kernel.syscall(idle.pid, "open", { path: "/home/readme.txt", mode: "r" });

    if (!opened.ok) {
      throw new Error("open failed");
    }

    expect(kernel.syscall(idle.pid, "read", { handle: opened.data.handle })).toMatchObject({
      ok: true,
      outcome: "completed",
    });
    expect(stateOf(kernel, running)).toBe("RUNNING");
    expect(stateOf(kernel, idle.pid)).toBe("READY");

    kernel.tick();

    const waiting = kernel
      .getSnapshot()
      .kernel.processes.find((process) => process.pid === idle.pid);
    expect(waiting?.state).toBe("WAITING");
    expect(waiting?.waitingFor).toMatchObject({ kind: "io", operation: "read" });

    kernel.tick();
    kernel.tick();
    expect(stateOf(kernel, idle.pid)).not.toBe("WAITING");
  });

  it("never loses a save made while the caller is READY", () => {
    const kernel = createKernel();
    kernel.boot();
    const running = spawnRunning(kernel);
    const idle = kernel.spawnApp("calculator");

    if (!idle.ok) {
      throw new Error("Spawn failed.");
    }

    const openedByIdle = kernel.syscall(idle.pid, "open", {
      path: "/home/readme.txt",
      mode: "w",
    });

    if (!openedByIdle.ok) {
      throw new Error("open failed");
    }

    expect(
      kernel.syscall(idle.pid, "write", {
        handle: openedByIdle.data.handle,
        data: "MUTATED",
      }),
    ).toMatchObject({ ok: true, data: { bytesWritten: 7 } });

    const openedByRunning = kernel.syscall(running, "open", {
      path: "/home/readme.txt",
      mode: "r",
    });

    if (!openedByRunning.ok) {
      throw new Error("open failed");
    }

    const read = kernel.syscall(running, "read", { handle: openedByRunning.data.handle });

    expect(read).toMatchObject({ ok: true, outcome: "blocked", data: { data: "MUTATED" } });
  });
});

describe("resource syscalls", () => {
  it("grants, blocks, and wakes through the dispatch layer", () => {
    const kernel = createKernel({ defaultQuantumTicks: 1 });
    kernel.boot();
    const first = spawnRunning(kernel);
    const second = kernel.spawnApp("calculator");

    if (!second.ok) {
      throw new Error("Spawn failed.");
    }

    expect(kernel.syscall(first, "requestResource", { resourceId: "R1" })).toMatchObject({
      ok: true,
      data: { granted: true, waiting: false },
    });

    kernel.tick(); // quantum expires on first, second runs
    expect(stateOf(kernel, second.pid)).toBe("RUNNING");

    expect(kernel.syscall(second.pid, "requestResource", { resourceId: "R1" })).toMatchObject({
      ok: true,
      outcome: "blocked",
      data: { granted: false, waiting: true },
    });
    expect(stateOf(kernel, second.pid)).toBe("WAITING");

    kernel.tick(); // first runs and releases
    expect(kernel.syscall(first, "releaseResource", { resourceId: "R1" })).toMatchObject({
      ok: true,
      data: { released: true },
    });
    expect(stateOf(kernel, second.pid)).toBe("READY");

    expect(kernel.syscall(first, "requestResource", { resourceId: "R9" as never })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
  });

  it("rejects a resource request from a READY process", () => {
    const kernel = createKernel();
    kernel.boot();
    const ready = kernel.spawnApp("terminal");

    if (!ready.ok) {
      throw new Error("Spawn failed.");
    }

    expect(kernel.syscall(ready.pid, "requestResource", { resourceId: "R1" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_STATE" },
    });
  });
});
