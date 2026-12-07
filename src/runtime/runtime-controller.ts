/**
 * Runtime controller — ARCHITECTURE.md §7.1 and §8.6.
 *
 * Wires one tickable kernel to the clock driver and exposes the observer and
 * client APIs. `paused` and `speed` are runtime-owned overlay state; kernel
 * state is read only through `getSnapshot()`.
 */

import type {
  ActionResult,
  AppKind,
  ChaosKind,
  KernelClient,
  KernelEvent,
  PageReplacementPolicy,
  Pid,
  RuntimeSnapshot,
  SchedulerAlgorithm,
  SpawnOptions,
  SpawnResult,
  SyscallArgs,
  SyscallName,
  SyscallResult,
  Unsubscribe,
} from "../shared/contracts";
import {
  createClockDriver,
  type ClockDriver,
  type ClockTimers,
} from "./clock-driver";

/**
 * The kernel facade has no timer. It must expose an integer `tick()` for the
 * runtime to drive; `boot()` is idempotent so StrictMode remounts are safe.
 */
export interface RuntimeKernel extends KernelClient {
  boot(): void;
  tick(): void;
}

export interface RuntimeActions {
  pause(): void;
  resume(): void;
  step(): void;
  setSpeed(speed: number): void;
  setScheduler(algorithm: SchedulerAlgorithm): void;
  setPageReplacement(policy: PageReplacementPolicy): void;
  injectChaos(kind: ChaosKind): ActionResult;
  reset(): void;
  spawnApp(kind: AppKind, options?: SpawnOptions): SpawnResult;
  closeApp(pid: Pid): SyscallResult<"kill">;
  syscall<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K>;
}

export interface RuntimeController extends KernelClient {
  readonly actions: RuntimeActions;
  readonly paused: boolean;
  readonly speed: number;
  readonly started: boolean;
  /** Boot the kernel once and start the timer chain. */
  start(): void;
  /** Stop the timer chain without disposing the runtime. */
  stop(): void;
  /** Stop timers and drop the controller's kernel subscription. */
  dispose(): void;
}

export interface RuntimeControllerOptions {
  kernel: RuntimeKernel;
  /**
   * Optional driver for tests or a pre-configured clock. When supplied it
   * takes precedence over `timers`, `tickMsAt1x`, and `speed`.
   */
  clock?: ClockDriver;
  timers?: ClockTimers;
  tickMsAt1x?: number;
  speed?: number;
}

export function createRuntimeController(
  options: RuntimeControllerOptions,
): RuntimeController {
  const { kernel } = options;
  const driver =
    options.clock ??
    createClockDriver({
      tick: () => kernel.tick(),
      ...(options.speed !== undefined ? { speed: options.speed } : {}),
      ...(options.tickMsAt1x !== undefined
        ? { tickMsAt1x: options.tickMsAt1x }
        : {}),
      ...(options.timers !== undefined ? { timers: options.timers } : {}),
    });

  const snapshotListeners = new Set<() => void>();

  let paused = false;
  let started = false;
  let speed = driver.speed;
  let disposed = false;

  function buildSnapshot(): RuntimeSnapshot {
    return {
      paused,
      speed,
      kernel: kernel.getSnapshot().kernel,
    };
  }

  let snapshot: RuntimeSnapshot = buildSnapshot();

  function notify(): void {
    for (const listener of [...snapshotListeners]) {
      listener();
    }
  }

  function refresh(): void {
    snapshot = buildSnapshot();
    notify();
  }

  const unsubscribeKernel = kernel.subscribe(refresh);

  function start(): void {
    if (disposed) {
      return;
    }

    if (!started) {
      started = true;
      kernel.boot();
    }

    if (paused) {
      paused = false;
      refresh();
    }

    driver.start();
  }

  function stop(): void {
    if (disposed) {
      return;
    }

    driver.pause();
    if (!paused) {
      paused = true;
      refresh();
    }
  }

  function pause(): void {
    stop();
  }

  function resume(): void {
    if (disposed) {
      return;
    }

    if (!started) {
      start();
      return;
    }

    driver.start();
    if (paused) {
      paused = false;
      refresh();
    }
  }

  function step(): void {
    if (disposed || !started || !paused) {
      return;
    }

    driver.step();
  }

  function setSpeed(nextSpeed: number): void {
    if (disposed) {
      return;
    }

    driver.setSpeed(nextSpeed);
    if (driver.speed !== speed) {
      speed = driver.speed;
      refresh();
    }
  }

  function setScheduler(algorithm: SchedulerAlgorithm): void {
    kernel.setScheduler(algorithm);
  }

  function setPageReplacement(policy: PageReplacementPolicy): void {
    kernel.setPageReplacement(policy);
  }

  function injectChaos(kind: ChaosKind): ActionResult {
    return kernel.injectChaos(kind);
  }

  function reset(): void {
    if (disposed) {
      return;
    }

    kernel.reset();
  }

  function spawnApp(kind: AppKind, spawnOptions?: SpawnOptions): SpawnResult {
    return kernel.spawnApp(kind, spawnOptions);
  }

  function closeApp(pid: Pid): SyscallResult<"kill"> {
    return kernel.closeApp(pid);
  }

  function syscall<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K> {
    return kernel.syscall(pid, name, args);
  }

  function getSnapshot(): RuntimeSnapshot {
    return snapshot;
  }

  function getEvents(limit?: number): readonly KernelEvent[] {
    return kernel.getEvents(limit);
  }

  function subscribe(listener: () => void): Unsubscribe {
    if (disposed) {
      return () => {};
    }

    snapshotListeners.add(listener);
    return () => {
      snapshotListeners.delete(listener);
    };
  }

  function subscribeEvents(
    listener: (event: KernelEvent) => void,
  ): Unsubscribe {
    if (disposed) {
      return () => {};
    }

    return kernel.subscribeEvents(listener);
  }

  function dispose(): void {
    if (disposed) {
      return;
    }

    disposed = true;
    started = false;
    driver.dispose();
    unsubscribeKernel();
    snapshotListeners.clear();
  }

  const actions: RuntimeActions = {
    pause,
    resume,
    step,
    setSpeed,
    setScheduler,
    setPageReplacement,
    injectChaos,
    reset,
    spawnApp,
    closeApp,
    syscall,
  };

  return {
    get actions() {
      return actions;
    },
    get paused() {
      return paused;
    },
    get speed() {
      return speed;
    },
    get started() {
      return started;
    },
    start,
    stop,
    dispose,
    getSnapshot,
    getEvents,
    subscribe,
    subscribeEvents,
    pause,
    resume,
    step,
    setSpeed,
    setScheduler,
    setPageReplacement,
    injectChaos,
    reset,
    spawnApp,
    closeApp,
    syscall,
  };
}

export type KernelKind = "real" | "mock";
export type KernelFactory = (kind: KernelKind) => RuntimeKernel;

export interface KernelFlagEnv {
  readonly VITE_USE_MOCK_KERNEL?: string | boolean | undefined;
}

export function selectKernelKind(
  env: KernelFlagEnv = import.meta.env,
): KernelKind {
  const value = env.VITE_USE_MOCK_KERNEL;
  return value === true || value === "true" ? "mock" : "real";
}

export interface AppRuntimeOptions {
  createKernel: KernelFactory;
  kind?: KernelKind;
  clock?: ClockDriver;
  timers?: ClockTimers;
  tickMsAt1x?: number;
  speed?: number;
}

/**
 * Build the app runtime and choose the mock or real kernel from
 * `VITE_USE_MOCK_KERNEL`. The composition root calls this once, outside React,
 * so StrictMode cannot create a duplicate runtime.
 */
export function createAppRuntime(
  options: AppRuntimeOptions,
): RuntimeController {
  const kind = options.kind ?? selectKernelKind();
  const kernel = options.createKernel(kind);
  const controllerOptions: RuntimeControllerOptions = { kernel };

  if (options.clock !== undefined) {
    controllerOptions.clock = options.clock;
  }
  if (options.timers !== undefined) {
    controllerOptions.timers = options.timers;
  }
  if (options.tickMsAt1x !== undefined) {
    controllerOptions.tickMsAt1x = options.tickMsAt1x;
  }
  if (options.speed !== undefined) {
    controllerOptions.speed = options.speed;
  }

  return createRuntimeController(controllerOptions);
}
