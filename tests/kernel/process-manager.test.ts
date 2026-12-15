import { describe, expect, it, vi } from "vitest";

import { createEventBus, type EventBus } from "../../src/kernel/events/event-bus";
import { createKernel } from "../../src/kernel/kernel";
import {
  createProcessManager,
  type ProcessManager,
  type ProcessManagerConfig,
} from "../../src/kernel/process/process-manager";
import { DONE_RETENTION_TICKS, FRAME_SIZE_MB, MAX_PROCESSES } from "../../src/shared/constants";
import type {
  AppKind,
  KernelEventMap,
  KernelEventType,
} from "../../src/shared/contracts";

interface Harness {
  manager: ProcessManager;
  bus: EventBus;
  advance(ticks?: number): void;
  tick(): number;
  eventCount(type: KernelEventType): number;
  payload<T extends KernelEventType>(type: T): KernelEventMap[T];
}

function setup(config: Partial<ProcessManagerConfig> = {}): Harness {
  let tick = 0;
  const bus = createEventBus(1000);
  const manager = createProcessManager({
    config: {
      maxProcesses: MAX_PROCESSES,
      doneRetentionTicks: DONE_RETENTION_TICKS,
      frameSizeMB: FRAME_SIZE_MB,
      ...config,
    },
    bus,
    now: () => tick,
  });

  return {
    manager,
    bus,
    advance(ticks = 1) {
      tick += ticks;
    },
    tick: () => tick,
    eventCount: (type) => bus.getEvents().filter((event) => event.type === type).length,
    payload<T extends KernelEventType>(type: T): KernelEventMap[T] {
      const event = bus
        .getEvents()
        .filter((candidate) => candidate.type === type)
        .at(-1);

      if (event === undefined) {
        throw new Error(`Expected a "${type}" event.`);
      }

      return event.payload as unknown as KernelEventMap[T];
    },
  };
}

function spawnPid(kernel: ReturnType<typeof createKernel>, kind: AppKind): number {
  const result = kernel.spawnApp(kind);

  if (!result.ok) {
    throw new Error(result.error.message);
  }

  return result.pid;
}

describe("process manager lifecycle", () => {
  it("spawns a process in READY with a unique, monotonically increasing PID", () => {
    const { manager, tick } = setup();

    const first = manager.spawn("terminal");
    const second = manager.spawn("notepad");

    expect(first).toEqual({ ok: true, pid: 1 });
    expect(second).toEqual({ ok: true, pid: 2 });
    expect(manager.get(1)?.state).toBe("READY");
    expect(manager.get(2)?.state).toBe("READY");
    expect(manager.snapshots().map((process) => process.pid)).toEqual([1, 2]);
    expect(manager.readyQueue()).toEqual([1, 2]);
    expect(manager.currentPid()).toBeNull();
    expect(manager.get(1)?.arrivalTick).toBe(tick());
  });

  it("applies workload defaults and clamps out-of-range priorities", () => {
    const { manager } = setup();

    manager.spawn("terminal");
    manager.spawn("calculator", { priority: 99 });
    manager.spawn("notepad", { priority: -5 });

    expect(manager.get(1)?.priority).toBe(3);
    expect(manager.get(1)?.burstTicks).toBe(4);
    expect(manager.get(1)?.memoryRequestedMB).toBe(96);
    expect(manager.get(2)?.priority).toBe(9);
    expect(manager.get(3)?.priority).toBe(0);
  });

  it("emits process:created before the NEW -> READY admission", () => {
    const { manager, bus } = setup();

    manager.spawn("files");

    const processEvents = bus
      .getEvents()
      .filter((event) => event.type.startsWith("process:"))
      .map((event) => event.type);

    expect(processEvents).toEqual(["process:created", "process:state-changed"]);
    expect(bus.getEvents()[0]?.type).toBe("process:created");
  });

  it("rejects spawns beyond the process limit with PROCESS_LIMIT", () => {
    const { manager } = setup({ maxProcesses: 2 });

    expect(manager.spawn("terminal").ok).toBe(true);
    expect(manager.spawn("notepad").ok).toBe(true);

    const rejected = manager.spawn("calculator");

    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.error.code).toBe("PROCESS_LIMIT");
    }
    expect(manager.count()).toBe(2);
  });

  it("does not count DONE processes against the limit", () => {
    const { manager } = setup({ maxProcesses: 1 });

    expect(manager.spawn("terminal").ok).toBe(true);
    manager.kill(1, "user");

    expect(manager.spawn("notepad")).toEqual({ ok: true, pid: 2 });
  });
});

describe("process manager termination", () => {
  it("kills a READY process and records exit metadata", () => {
    const { manager, advance, payload } = setup();

    manager.spawn("terminal");
    advance(2);

    expect(manager.kill(1, "user")).toEqual({
      ok: true,
      data: null,
      outcome: "completed",
    });

    const process = manager.get(1);
    expect(process?.state).toBe("DONE");
    expect(process?.exitReason).toBe("killed");
    expect(process?.exitCode).toBe(137);
    expect(process?.finishedAtTick).toBe(2);
    expect(process?.remainingTicks).toBe(0);
    expect(manager.readyQueue()).toEqual([]);
    expect(manager.currentPid()).toBeNull();
    expect(payload("process:killed")).toEqual({
      pid: 1,
      killedBy: "user",
      exitCode: 137,
    });
  });

  it("allows kill from RUNNING and clears the CPU in the same tick", () => {
    const { manager } = setup();

    manager.spawn("terminal");
    expect(manager.dispatch(1)).toBe(true);
    expect(manager.currentPid()).toBe(1);

    manager.kill(1, "user");

    expect(manager.currentPid()).toBeNull();
    expect(manager.get(1)?.state).toBe("DONE");
    expect(manager.dispatch(1)).toBe(false);
    expect(manager.get(1)?.state).toBe("DONE");
  });

  it("allows kill from WAITING", () => {
    const { manager } = setup();

    manager.spawn("terminal");
    manager.dispatch(1);
    expect(manager.transition(1, "WAITING", "burst-complete")).toBe(true);

    manager.kill(1, "user");

    expect(manager.get(1)?.state).toBe("DONE");
  });

  it("treats kill as idempotent for a DONE process", () => {
    const { manager, eventCount } = setup();

    manager.spawn("terminal");
    manager.kill(1, "user");
    const killedEvents = eventCount("process:killed");

    expect(manager.kill(1, "user")).toEqual({
      ok: true,
      data: null,
      outcome: "completed",
    });
    expect(manager.get(1)?.state).toBe("DONE");
    expect(eventCount("process:killed")).toBe(killedEvents);
  });

  it("returns NOT_FOUND when terminating an unknown PID", () => {
    const { manager } = setup();

    const killed = manager.kill(42, "user");
    const exited = manager.exit(42);

    expect(killed.ok).toBe(false);
    expect(exited.ok).toBe(false);
    if (!killed.ok) {
      expect(killed.error.code).toBe("NOT_FOUND");
    }
    if (!exited.ok) {
      expect(exited.error.code).toBe("NOT_FOUND");
    }
  });

  it("records a normal exit with the caller's code, CPU ticks, and turnaround", () => {
    const { manager, advance, payload } = setup();

    manager.spawn("terminal");
    advance(3);
    manager.exit(1, "normal", 7);

    expect(payload("process:exited")).toEqual({
      pid: 1,
      exitCode: 7,
      cpuTicks: 0,
      turnaroundTicks: 3,
    });
    expect(manager.get(1)?.exitReason).toBe("normal");
  });

  it("runs free hooks exactly once per terminated process", () => {
    const { manager } = setup();
    const freed: number[] = [];
    manager.onFree((pid) => freed.push(pid));

    manager.spawn("terminal");
    manager.spawn("notepad");
    manager.kill(1, "user");
    manager.kill(1, "user");
    manager.exit(2);

    expect(freed).toEqual([1, 2]);
  });

  it("maps OOM and deadlock kills to the matching exit reason", () => {
    const { manager } = setup();

    manager.spawn("terminal");
    manager.spawn("notepad");
    manager.kill(1, "oom");
    manager.kill(2, "deadlock");

    expect(manager.get(1)?.exitReason).toBe("oom");
    expect(manager.get(1)?.exitCode).toBe(137);
    expect(manager.get(2)?.exitReason).toBe("deadlock");
    expect(manager.get(2)?.exitCode).toBe(139);
  });
});

describe("process manager state machine", () => {
  it("allows exactly one RUNNING process", () => {
    const { manager, payload, eventCount } = setup();

    manager.spawn("terminal");
    manager.spawn("notepad");

    expect(manager.dispatch(1)).toBe(true);
    const warnings = eventCount("kernel:log");
    expect(manager.dispatch(2)).toBe(false);

    expect(manager.currentPid()).toBe(1);
    expect(manager.get(2)?.state).toBe("READY");
    expect(eventCount("kernel:log")).toBe(warnings + 1);
    expect(payload("kernel:log").level).toBe("warn");
    expect(payload("kernel:log").message).toContain("already RUNNING");
  });

  it("rejects invalid transitions and logs them", () => {
    const { manager, payload } = setup();

    manager.spawn("terminal");

    expect(manager.transition(1, "WAITING", "burst-complete")).toBe(false);
    expect(manager.get(1)?.state).toBe("READY");
    expect(payload("kernel:log").message).toContain("READY -> WAITING");

    expect(manager.transition(1, "DONE", "exited")).toBe(false);
    expect(manager.get(1)?.state).toBe("READY");

    manager.kill(1, "user");
    expect(manager.transition(1, "READY", "admitted")).toBe(false);
    expect(manager.get(1)?.state).toBe("DONE");
  });

  it("keeps RUNNING and DONE processes out of the ready queue", () => {
    const { manager } = setup();

    manager.spawn("terminal");
    manager.dispatch(1);
    expect(manager.readyQueue()).toEqual([]);

    manager.releaseCurrent("quantum-expired");
    expect(manager.readyQueue()).toEqual([1]);
    expect(manager.currentPid()).toBeNull();

    manager.dispatch(1);
    manager.kill(1, "user");
    expect(manager.readyQueue()).toEqual([]);
  });
});

describe("process manager retention", () => {
  it("keeps DONE processes for the retention window before reaping them", () => {
    const { manager, advance } = setup();

    manager.spawn("terminal");
    manager.kill(1, "user");

    advance(DONE_RETENTION_TICKS - 1);
    expect(manager.reapDone()).toEqual([]);
    expect(manager.snapshots().map((process) => process.pid)).toEqual([1]);

    advance(1);
    expect(manager.reapDone()).toEqual([1]);
    expect(manager.snapshots()).toEqual([]);
  });

  it("never reuses a PID after a process is reaped", () => {
    const { manager, advance } = setup();

    manager.spawn("terminal");
    manager.kill(1, "user");
    advance(DONE_RETENTION_TICKS);
    manager.reapDone();

    expect(manager.spawn("notepad")).toEqual({ ok: true, pid: 2 });
  });

  it("clears the table, queues, and PID sequence on reset", () => {
    const { manager } = setup();

    manager.spawn("terminal");
    manager.dispatch(1);
    manager.reset();

    expect(manager.count()).toBe(0);
    expect(manager.snapshots()).toEqual([]);
    expect(manager.readyQueue()).toEqual([]);
    expect(manager.currentPid()).toBeNull();
    expect(manager.spawn("notepad")).toEqual({ ok: true, pid: 1 });
  });
});

describe("kernel facade process wiring", () => {
  it("spawnApp creates a READY process in the next snapshot and notifies once", () => {
    const kernel = createKernel();
    const listener = vi.fn();
    kernel.boot();
    kernel.subscribe(listener);

    const result = kernel.spawnApp("terminal");

    expect(result).toEqual({ ok: true, pid: 1 });
    const snapshot = kernel.getSnapshot();
    expect(snapshot.kernel.processes.map((process) => process.pid)).toEqual([1]);
    expect(snapshot.kernel.processes[0]?.state).toBe("READY");
    expect(snapshot.kernel.scheduler.readyQueue).toEqual([1]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(snapshot.kernel.lastEventSeq).toBe(
      kernel.getEvents().at(-1)?.seq,
    );
  });

  it("closeApp kills the process and publishes the DONE snapshot", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnPid(kernel, "notepad");

    const closed = kernel.closeApp(pid);

    expect(closed).toEqual({ ok: true, data: null, outcome: "completed" });
    expect(
      kernel.getSnapshot().kernel.processes.find((process) => process.pid === pid)?.state,
    ).toBe("DONE");
    expect(kernel.getSnapshot().kernel.scheduler.readyQueue).toEqual([]);
  });

  it("removes a DONE process from the snapshot after the retention window", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnPid(kernel, "files");
    kernel.closeApp(pid);

    for (let index = 0; index < DONE_RETENTION_TICKS - 1; index += 1) {
      kernel.tick();
    }
    expect(
      kernel.getSnapshot().kernel.processes.some((process) => process.pid === pid),
    ).toBe(true);

    kernel.tick();
    expect(
      kernel.getSnapshot().kernel.processes.some((process) => process.pid === pid),
    ).toBe(false);

    const retireLogs = kernel.getEvents().filter(
      (event) =>
        event.type === "kernel:log" &&
        (event.payload as KernelEventMap["kernel:log"]).message.startsWith("Retired"),
    );
    expect(retireLogs).toHaveLength(1);
  });

  it("serves getpid, gettime, and listProcesses through the process syscalls", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.tick();
    kernel.tick();
    const pid = spawnPid(kernel, "calculator");

    expect(kernel.syscall(pid, "getpid", {})).toEqual({
      ok: true,
      data: { pid },
      outcome: "completed",
    });
    expect(kernel.syscall(pid, "gettime", {})).toEqual({
      ok: true,
      data: { tick: 2 },
      outcome: "completed",
    });

    const listed = kernel.syscall(pid, "listProcesses", {});
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.data.processes.map((process) => process.pid)).toEqual([pid]);
    }
  });

  it("spawns through the syscall with the caller as parent", () => {
    const kernel = createKernel();
    kernel.boot();
    const parentPid = spawnPid(kernel, "terminal");

    const spawned = kernel.syscall(parentPid, "spawn", { kind: "notepad" });

    expect(spawned).toEqual({
      ok: true,
      data: { pid: 2 },
      outcome: "completed",
    });
    expect(
      kernel.getSnapshot().kernel.processes.find((process) => process.pid === 2)?.parentPid,
    ).toBe(parentPid);
  });

  it("exit and kill through the syscall terminate processes", () => {
    const kernel = createKernel();
    kernel.boot();
    const firstPid = spawnPid(kernel, "terminal");
    const secondPid = spawnPid(kernel, "notepad");

    expect(kernel.syscall(firstPid, "exit", { code: 3 })).toEqual({
      ok: true,
      data: null,
      outcome: "completed",
    });
    expect(kernel.syscall(secondPid, "kill", { pid: secondPid })).toEqual({
      ok: true,
      data: null,
      outcome: "completed",
    });

    const processes = kernel.getSnapshot().kernel.processes;
    expect(processes.every((process) => process.state === "DONE")).toBe(true);
    expect(processes.find((process) => process.pid === firstPid)?.exitReason).toBe("normal");
    expect(processes.find((process) => process.pid === secondPid)?.exitReason).toBe("killed");
  });

  it("rejects yield for a process that is not RUNNING", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnPid(kernel, "terminal");

    const result = kernel.syscall(pid, "yield", {});

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_STATE");
    }
  });

  it("blocks a RUNNING process in sleep and wakes it after the requested ticks", () => {
    const kernel = createKernel();
    kernel.boot();
    const pid = spawnPid(kernel, "terminal");
    kernel.tick();

    expect(kernel.getSnapshot().kernel.processes[0]?.state).toBe("RUNNING");

    const result = kernel.syscall(pid, "sleep", { ticks: 2 });

    expect(result).toEqual({ ok: true, data: null, outcome: "blocked" });
    expect(kernel.getSnapshot().kernel.processes[0]?.state).toBe("WAITING");
    expect(kernel.getSnapshot().kernel.processes[0]?.waitingFor).toMatchObject({
      kind: "io",
      operation: "sleep",
      wakeAtTick: 3,
    });

    kernel.tick();
    expect(kernel.getSnapshot().kernel.processes[0]?.state).toBe("WAITING");

    kernel.tick();
    expect(kernel.getSnapshot().kernel.processes[0]?.state).toBe("RUNNING");
  });

  it("reset clears processes and emits reset before booted", () => {
    const kernel = createKernel();
    kernel.boot();
    kernel.spawnApp("terminal");

    kernel.reset();

    expect(kernel.getSnapshot().kernel.processes).toEqual([]);
    const types = kernel.getEvents().map((event) => event.type);
    expect(types.slice(-2)).toEqual(["kernel:reset", "kernel:booted"]);
  });
});
