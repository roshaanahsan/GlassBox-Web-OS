import { StrictMode, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  createClockDriver,
  delayForSpeed,
  type ClockTimers,
} from "../../src/runtime/clock-driver";
import { KernelProvider } from "../../src/runtime/kernel-provider";
import {
  createAppRuntime,
  createRuntimeController,
  selectKernelKind,
  type KernelKind,
  type RuntimeKernel,
} from "../../src/runtime/runtime-controller";
import {
  useEvents,
  useKernelActions,
  useProcess,
  useSnapshot,
} from "../../src/runtime/use-kernel";
import {
  CONTRACT_VERSION,
  KERNEL_VERSION,
  SPEED_DEFAULT,
  SPEED_MAX,
  SPEED_MIN,
  TICK_MS_AT_1X,
} from "../../src/shared/constants";
import type {
  ActionResult,
  KernelEvent,
  KernelEventMap,
  KernelEventType,
  KernelSnapshot,
  KernelStatsSnapshot,
  ProcessSnapshot,
  RuntimeSnapshot,
  SpawnResult,
  SyscallName,
  SyscallResult,
} from "../../src/shared/contracts";

interface ManualTimers {
  readonly timers: ClockTimers;
  readonly delays: number[];
  pending(): number;
  runNext(): boolean;
  lastDelay(): number | undefined;
}

function createManualTimers(): ManualTimers {
  let nextHandle = 1;
  const pending = new Map<number, () => void>();
  const delays: number[] = [];

  return {
    timers: {
      setTimeout(callback, delayMs) {
        const handle = nextHandle;
        nextHandle += 1;
        pending.set(handle, callback);
        delays.push(delayMs);
        return handle;
      },
      clearTimeout(handle) {
        pending.delete(handle as number);
      },
    },
    delays,
    pending: () => pending.size,
    runNext: () => {
      const first = pending.entries().next();
      if (first.done) {
        return false;
      }

      const [handle, callback] = first.value;
      pending.delete(handle);
      callback();
      return true;
    },
    lastDelay: () => delays[delays.length - 1],
  };
}

const ZERO_STATS: KernelStatsSnapshot = {
  processesCreated: 0,
  processesCompleted: 0,
  contextSwitches: 0,
  cpuBusyTicks: 0,
  cpuIdleTicks: 0,
  pageFaults: 0,
  swapsOut: 0,
  swapsIn: 0,
  oomKills: 0,
  deadlocksDetected: 0,
  deadlocksRecovered: 0,
  averageWaitTicks: 0,
  averageTurnaroundTicks: 0,
};

const PROCESS: ProcessSnapshot = {
  pid: 1,
  parentPid: null,
  name: "terminal",
  kind: "terminal",
  state: "READY",
  priority: 3,
  arrivalTick: 0,
  burstTicks: 4,
  remainingTicks: 4,
  quantumUsed: 0,
  memoryRequestedMB: 96,
  residentPages: 2,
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
};

function makeKernelSnapshot(
  tick: number,
  booted: boolean,
  processes: ProcessSnapshot[],
  lastEventSeq: number,
): KernelSnapshot {
  return {
    version: KERNEL_VERSION,
    contractVersion: CONTRACT_VERSION,
    booted,
    tick,
    mode: "USER",
    activeSyscall: null,
    processes,
    scheduler: {
      algorithm: "ROUND_ROBIN",
      quantumTicks: 4,
      readyQueue: [],
      currentPid: null,
    },
    memory: {
      totalMB: 1024,
      frameSizeMB: 64,
      frames: [],
      freeFrames: 16,
      usedFrames: 0,
      swapTotalMB: 2048,
      swapUsedMB: 0,
      swapFreeSlots: 32,
      policy: "FIFO",
      pageFaults: 0,
      swapsOut: 0,
      swapsIn: 0,
      internalFragmentationMB: 0,
      externalFragmentationMB: 0,
    },
    resources: [
      { id: "R1", name: "Printer", capacity: 1, holders: [], waiters: [] },
      { id: "R2", name: "Scanner", capacity: 1, holders: [], waiters: [] },
      { id: "R3", name: "Disk", capacity: 1, holders: [], waiters: [] },
    ],
    deadlock: {
      detected: false,
      cycle: [],
      resources: [],
      detectedAtTick: null,
      freezeUntilTick: null,
      victimPid: null,
      recoveredAtTick: null,
    },
    filesystem: {
      name: "/",
      path: "/",
      type: "directory",
      sizeBytes: 0,
      modifiedAtTick: 0,
      children: [],
    },
    stats: { ...ZERO_STATS },
    cpuTimeline: [],
    lastEventSeq,
  };
}

function makeRuntimeSnapshot(
  tick: number,
  booted: boolean,
  processes: ProcessSnapshot[],
  lastEventSeq: number,
): RuntimeSnapshot {
  return {
    paused: false,
    speed: SPEED_DEFAULT,
    kernel: makeKernelSnapshot(tick, booted, processes, lastEventSeq),
  };
}

interface TestKernel extends RuntimeKernel {
  readonly tickCalls: number;
  readonly bootCalls: number;
  emitLog(message: string): void;
  notify(): void;
}

function notImplemented(): {
  ok: false;
  error: { code: "NOT_IMPLEMENTED"; message: string };
} {
  return {
    ok: false,
    error: { code: "NOT_IMPLEMENTED", message: "test kernel" },
  };
}

function createTestKernel(
  options: { process?: ProcessSnapshot } = {},
): TestKernel {
  const processes = options.process ? [options.process] : [];
  const snapshotListeners = new Set<() => void>();
  const eventListeners = new Set<(event: KernelEvent) => void>();

  let booted = false;
  let tick = 0;
  let seq = 0;
  let tickCalls = 0;
  let bootCalls = 0;
  let events: KernelEvent[] = [];
  let snapshot = makeRuntimeSnapshot(tick, booted, processes, seq);

  function publish(): void {
    snapshot = makeRuntimeSnapshot(tick, booted, processes, seq);
    for (const listener of [...snapshotListeners]) {
      listener();
    }
  }

  function emit<T extends KernelEventType>(
    type: T,
    payload: KernelEventMap[T],
  ): void {
    seq += 1;
    const event = { seq, tick, type, payload } as unknown as KernelEvent;
    events.push(event);
    for (const listener of [...eventListeners]) {
      listener(event);
    }
  }

  return {
    get tickCalls() {
      return tickCalls;
    },
    get bootCalls() {
      return bootCalls;
    },
    boot() {
      bootCalls += 1;
      if (booted) {
        return;
      }

      booted = true;
      tick = 0;
      emit("kernel:booted", {
        version: KERNEL_VERSION,
        contractVersion: CONTRACT_VERSION,
      });
      publish();
    },
    tick() {
      tickCalls += 1;
      tick += 1;
      emit("kernel:tick", { tick, runningPid: null, eventCount: 1 });
      publish();
    },
    getSnapshot: () => snapshot,
    getEvents: (limit?: number) => {
      if (limit === undefined) {
        return events;
      }

      return events.slice(Math.max(0, events.length - limit));
    },
    subscribe(listener: () => void) {
      snapshotListeners.add(listener);
      return () => {
        snapshotListeners.delete(listener);
      };
    },
    subscribeEvents(listener: (event: KernelEvent) => void) {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    },
    pause() {},
    resume() {},
    step() {},
    setSpeed() {},
    setScheduler() {},
    setPageReplacement() {},
    injectChaos: (): ActionResult => notImplemented(),
    reset() {
      booted = true;
      tick = 0;
      events = [];
      emit("kernel:reset", { reason: "test" });
      emit("kernel:booted", {
        version: KERNEL_VERSION,
        contractVersion: CONTRACT_VERSION,
      });
      publish();
    },
    spawnApp: (): SpawnResult => notImplemented(),
    closeApp: (): SyscallResult<"kill"> => notImplemented(),
    syscall: <K extends SyscallName>(): SyscallResult<K> => notImplemented(),
    emitLog(message: string) {
      emit("kernel:log", { level: "info", source: "test", message });
      publish();
    },
    notify: () => {
      publish();
    },
  };
}

function createRuntime(process?: ProcessSnapshot) {
  const kernel = createTestKernel(process ? { process } : {});
  const clock = createManualTimers();
  const runtime = createRuntimeController({
    kernel,
    timers: clock.timers,
  });

  return { kernel, clock, runtime };
}

describe("createClockDriver", () => {
  it("starts one timeout chain and keeps ticking", () => {
    const clock = createManualTimers();
    let ticks = 0;
    const driver = createClockDriver({
      timers: clock.timers,
      tick: () => {
        ticks += 1;
      },
    });

    driver.start();
    expect(driver.running).toBe(true);
    expect(clock.pending()).toBe(1);
    expect(clock.lastDelay()).toBe(TICK_MS_AT_1X);

    expect(clock.runNext()).toBe(true);
    expect(ticks).toBe(1);
    expect(clock.pending()).toBe(1);

    expect(clock.runNext()).toBe(true);
    expect(ticks).toBe(2);
  });

  it("pause clears the pending timer and resume starts a new one", () => {
    const clock = createManualTimers();
    let ticks = 0;
    const driver = createClockDriver({
      timers: clock.timers,
      tick: () => {
        ticks += 1;
      },
    });

    driver.start();
    driver.pause();

    expect(driver.running).toBe(false);
    expect(clock.pending()).toBe(0);
    expect(clock.runNext()).toBe(false);

    driver.resume();
    expect(clock.pending()).toBe(1);
    clock.runNext();
    expect(ticks).toBe(1);
  });

  it("step advances exactly one tick only while paused", () => {
    const clock = createManualTimers();
    let ticks = 0;
    const driver = createClockDriver({
      timers: clock.timers,
      tick: () => {
        ticks += 1;
      },
    });

    driver.start();
    driver.pause();
    driver.step();
    expect(ticks).toBe(1);
    expect(clock.pending()).toBe(0);

    driver.step();
    expect(ticks).toBe(2);
    expect(clock.pending()).toBe(0);

    driver.start();
    driver.step();
    expect(ticks).toBe(2);
  });

  it("clamps speed and changes only the next delay", () => {
    const clock = createManualTimers();
    let ticks = 0;
    const driver = createClockDriver({
      timers: clock.timers,
      tick: () => {
        ticks += 1;
      },
    });

    driver.start();
    driver.setSpeed(2);
    expect(driver.speed).toBe(2);
    expect(clock.lastDelay()).toBe(250);
    expect(ticks).toBe(0);

    driver.setSpeed(100);
    expect(driver.speed).toBe(SPEED_MAX);
    expect(clock.lastDelay()).toBe(62.5);
    expect(ticks).toBe(0);

    driver.setSpeed(0);
    expect(driver.speed).toBe(SPEED_MIN);
    expect(clock.lastDelay()).toBe(2000);

    driver.setSpeed(Number.NaN);
    expect(driver.speed).toBe(SPEED_DEFAULT);
    expect(clock.lastDelay()).toBe(500);
    expect(ticks).toBe(0);

    clock.runNext();
    expect(ticks).toBe(1);
  });

  it("never runs two ticks concurrently", () => {
    const clock = createManualTimers();
    let ticks = 0;
    const driver = createClockDriver({
      timers: clock.timers,
      tick: () => {
        ticks += 1;
        if (ticks === 1) {
          driver.pause();
          driver.step();
        }
      },
    });

    driver.start();
    clock.runNext();

    expect(ticks).toBe(1);
    expect(clock.pending()).toBe(0);
  });

  it("dispose clears the timer and ignores later starts", () => {
    const clock = createManualTimers();
    const driver = createClockDriver({
      timers: clock.timers,
      tick: () => {},
    });

    driver.start();
    driver.dispose();
    expect(clock.pending()).toBe(0);
    expect(clock.runNext()).toBe(false);

    driver.start();
    expect(driver.running).toBe(false);
    expect(clock.pending()).toBe(0);
  });
});

describe("delayForSpeed", () => {
  it("uses 500 ms at 1x and clamps the speed range", () => {
    expect(delayForSpeed(1)).toBe(500);
    expect(delayForSpeed(2)).toBe(250);
    expect(delayForSpeed(0)).toBe(2000);
    expect(delayForSpeed(100)).toBe(62.5);
    expect(delayForSpeed(Number.POSITIVE_INFINITY)).toBe(62.5);
    expect(delayForSpeed(Number.NEGATIVE_INFINITY)).toBe(2000);
  });
});

describe("createRuntimeController", () => {
  it("boots once and starts a single timer chain", () => {
    const { kernel, clock, runtime } = createRuntime();

    runtime.start();
    expect(kernel.bootCalls).toBe(1);
    expect(runtime.started).toBe(true);
    expect(runtime.paused).toBe(false);
    expect(runtime.getSnapshot().kernel.booted).toBe(true);
    expect(clock.pending()).toBe(1);

    runtime.start();
    expect(kernel.bootCalls).toBe(1);
    expect(clock.pending()).toBe(1);

    clock.runNext();
    expect(kernel.tickCalls).toBe(1);
    expect(runtime.getSnapshot().kernel.tick).toBe(1);
    expect(clock.pending()).toBe(1);

    runtime.dispose();
  });

  it("pause stops ticks, and step advances exactly one while paused", () => {
    const { kernel, clock, runtime } = createRuntime();
    runtime.start();
    clock.runNext();
    expect(kernel.tickCalls).toBe(1);

    runtime.pause();
    expect(runtime.paused).toBe(true);
    expect(runtime.getSnapshot().paused).toBe(true);
    expect(clock.pending()).toBe(0);

    clock.runNext();
    expect(kernel.tickCalls).toBe(1);

    runtime.step();
    expect(kernel.tickCalls).toBe(2);
    expect(clock.pending()).toBe(0);

    runtime.step();
    expect(kernel.tickCalls).toBe(3);

    runtime.resume();
    expect(runtime.paused).toBe(false);
    expect(runtime.getSnapshot().paused).toBe(false);
    expect(clock.pending()).toBe(1);

    runtime.step();
    expect(kernel.tickCalls).toBe(3);

    clock.runNext();
    expect(kernel.tickCalls).toBe(4);
    runtime.dispose();
  });

  it("speed changes the delay without advancing the tick", () => {
    const { kernel, clock, runtime } = createRuntime();
    runtime.start();
    const before = kernel.tickCalls;

    runtime.setSpeed(2);
    expect(runtime.speed).toBe(2);
    expect(runtime.getSnapshot().speed).toBe(2);
    expect(clock.lastDelay()).toBe(250);
    expect(kernel.tickCalls).toBe(before);

    clock.runNext();
    expect(kernel.tickCalls).toBe(1);

    runtime.setSpeed(100);
    expect(runtime.speed).toBe(SPEED_MAX);
    expect(clock.lastDelay()).toBe(62.5);
    expect(kernel.tickCalls).toBe(1);

    runtime.dispose();
  });

  it("stop clears the timer and start resumes without re-booting", () => {
    const { kernel, clock, runtime } = createRuntime();

    runtime.start();
    runtime.stop();
    expect(runtime.paused).toBe(true);
    expect(clock.pending()).toBe(0);

    runtime.start();
    expect(kernel.bootCalls).toBe(1);
    expect(runtime.paused).toBe(false);
    expect(clock.pending()).toBe(1);

    runtime.dispose();
  });

  it("dispose clears the timer and drops the kernel subscription", () => {
    const { kernel, clock, runtime } = createRuntime();
    let notifications = 0;
    runtime.subscribe(() => {
      notifications += 1;
    });

    runtime.start();
    const before = notifications;
    kernel.notify();
    expect(notifications).toBe(before + 1);

    runtime.dispose();
    expect(clock.pending()).toBe(0);

    const after = notifications;
    kernel.notify();
    expect(notifications).toBe(after);
  });

  it("proxies events and host actions", () => {
    const { kernel, runtime } = createRuntime();
    const seen: KernelEvent[] = [];
    const unsubscribe = runtime.subscribeEvents((event) => {
      seen.push(event);
    });

    runtime.start();
    expect(runtime.spawnApp("terminal")).toEqual(notImplemented());
    expect(kernel.bootCalls).toBe(1);

    unsubscribe();
    runtime.dispose();
    expect(seen.map((event) => event.type)).toContain("kernel:booted");
  });
});

describe("kernel selection", () => {
  it("selects the mock kernel only when the flag is true", () => {
    expect(selectKernelKind({})).toBe("real");
    expect(selectKernelKind({ VITE_USE_MOCK_KERNEL: "false" })).toBe("real");
    expect(selectKernelKind({ VITE_USE_MOCK_KERNEL: "true" })).toBe("mock");
    expect(selectKernelKind({ VITE_USE_MOCK_KERNEL: true })).toBe("mock");
  });

  it("creates the selected kernel kind", () => {
    const kinds: KernelKind[] = [];
    const kernel = createTestKernel();
    const clock = createManualTimers();

    const runtime = createAppRuntime({
      createKernel: (kind) => {
        kinds.push(kind);
        return kernel;
      },
      kind: "mock",
      timers: clock.timers,
    });

    expect(kinds).toEqual(["mock"]);
    runtime.dispose();
  });
});

function RuntimeProbe() {
  const snapshot = useSnapshot();
  const actions = useKernelActions();
  const events = useEvents(10);
  const process = useProcess(1);

  return (
    <span data-tick={snapshot.kernel.tick} data-paused={String(snapshot.paused)}>
      {process?.name ?? "none"}|{events.length}|{typeof actions.pause}
    </span>
  );
}

function ActionOnlyProbe() {
  const actions = useKernelActions();
  return <span>{typeof actions.step}</span>;
}

function renderWithProvider(
  createRuntime: () => ReturnType<typeof createRuntimeController>,
  children: ReactNode,
) {
  return renderToStaticMarkup(
    <KernelProvider createRuntime={createRuntime}>{children}</KernelProvider>,
  );
}

describe("KernelProvider and hooks", () => {
  it("renders a snapshot, the action context, events, and a process", () => {
    const { kernel, clock, runtime } = createRuntime(PROCESS);
    kernel.emitLog("hello");

    const markup = renderWithProvider(
      () => runtime,
      <RuntimeProbe />,
    );

    expect(markup).toContain("terminal|1|function");
    expect(markup).toContain('data-tick="0"');
    expect(markup).toContain('data-paused="false"');
    expect(clock.pending()).toBe(0);
  });

  it("returns null for a missing process", () => {
    const { runtime } = createRuntime(PROCESS);

    const markup = renderWithProvider(
      () => runtime,
      <MissingProcessProbe />,
    );

    expect(markup).toContain("none");
  });

  it("creates the runtime once for a stable factory", () => {
    const { runtime } = createRuntime();
    let calls = 0;
    const factory = () => {
      calls += 1;
      return runtime;
    };

    const first = renderWithProvider(factory, <ActionOnlyProbe />);
    const second = renderWithProvider(factory, <ActionOnlyProbe />);

    expect(first).toContain("function");
    expect(second).toContain("function");
    expect(calls).toBe(1);
  });

  it("renders under StrictMode", () => {
    const { runtime } = createRuntime(PROCESS);
    const factory = () => runtime;

    const markup = renderToStaticMarkup(
      <StrictMode>
        <KernelProvider createRuntime={factory}>
          <RuntimeProbe />
        </KernelProvider>
      </StrictMode>,
    );

    expect(markup).toContain("terminal|0|function");
  });
});

function MissingProcessProbe() {
  const process = useProcess(99);
  return <span>{process?.name ?? "none"}</span>;
}
