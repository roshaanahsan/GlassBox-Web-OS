/**
 * Kernel facade — ARCHITECTURE.md §6.1 and INTERFACES.md §14–§15.
 *
 * K-002 provides the event bus, validated configuration, boot/reset, and a
 * cached snapshot skeleton. Tick-driven execution and process management
 * arrive in K-003 onward, so actions that mutate the simulated machine return
 * `NOT_IMPLEMENTED` for now.
 */

import { SPEED_DEFAULT } from "../shared/constants";
import {
  type ActionResult,
  type AppKind,
  type ChaosKind,
  type FrameSnapshot,
  type KernelClient,
  type KernelConfig,
  type KernelEvent,
  type KernelStatsSnapshot,
  type PageReplacementPolicy,
  type Pid,
  type RuntimeSnapshot,
  type SchedulerAlgorithm,
  type SpawnOptions,
  type SpawnResult,
  type SyscallArgs,
  type SyscallError,
  type SyscallName,
  type SyscallResult,
  type Unsubscribe,
} from "../shared/contracts";
import { createConfig } from "./config";
import { createEventBus } from "./events/event-bus";

export type ResetReason = "user" | "test";

export interface KernelFacade extends KernelClient {
  boot(): void;
  reset(reason?: ResetReason): void;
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

/**
 * Create a kernel facade from a validated configuration.
 *
 * The facade is not booted until `boot()` is called. `getSnapshot()` is stable
 * between state changes so React's `useSyncExternalStore` sees one reference.
 */
export function createKernel(overrides: Partial<KernelConfig> = {}): KernelFacade {
  const config = createConfig(overrides);
  const bus = createEventBus(config.eventHistoryLimit);
  const paused = false;
  const speed = SPEED_DEFAULT;
  const snapshotListeners = new Set<() => void>();

  let booted = false;
  let tick = 0;
  let snapshot: RuntimeSnapshot = buildSnapshot();

  function frameCount(): number {
    return config.memoryTotalMB / config.frameSizeMB;
  }

  function buildFrames(): FrameSnapshot[] {
    return Array.from({ length: frameCount() }, (_, index) => ({
      index,
      ownerPid: null,
      virtualPage: null,
      loadTick: null,
      lastAccessTick: null,
    }));
  }

  function buildSnapshot(): RuntimeSnapshot {
    return {
      paused,
      speed,
      kernel: {
        version: config.version,
        contractVersion: config.contractVersion,
        booted,
        tick,
        mode: "USER",
        activeSyscall: null,
        processes: [],
        scheduler: {
          algorithm: config.defaultScheduler,
          quantumTicks: config.defaultQuantumTicks,
          readyQueue: [],
          currentPid: null,
        },
        memory: {
          totalMB: config.memoryTotalMB,
          frameSizeMB: config.frameSizeMB,
          frames: buildFrames(),
          freeFrames: frameCount(),
          usedFrames: 0,
          swapTotalMB: config.swapTotalMB,
          swapUsedMB: 0,
          swapFreeSlots: config.swapTotalMB / config.frameSizeMB,
          policy: config.defaultPageReplacement,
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
        lastEventSeq: bus.lastSeq,
      },
    };
  }

  function refreshSnapshot(): void {
    snapshot = buildSnapshot();

    for (const listener of [...snapshotListeners]) {
      listener();
    }
  }

  function boot(): void {
    if (booted) {
      return;
    }

    booted = true;
    tick = 0;
    bus.emit(tick, "kernel:booted", {
      version: config.version,
      contractVersion: config.contractVersion,
    });
    refreshSnapshot();
  }

  function reset(reason: ResetReason = "user"): void {
    bus.clear();
    tick = 0;
    booted = true;

    bus.emit(tick, "kernel:reset", { reason });
    bus.emit(tick, "kernel:booted", {
      version: config.version,
      contractVersion: config.contractVersion,
    });
    refreshSnapshot();
  }

  function getSnapshot(): RuntimeSnapshot {
    return snapshot;
  }

  function getEvents(limit?: number): readonly KernelEvent[] {
    return bus.getEvents(limit);
  }

  function subscribe(listener: () => void): Unsubscribe {
    snapshotListeners.add(listener);

    return () => {
      snapshotListeners.delete(listener);
    };
  }

  function subscribeEvents(listener: (event: KernelEvent) => void): Unsubscribe {
    return bus.subscribe(listener);
  }

  // The clock and pause/step/speed controls are wired in K-003 and the UI
  // runtime task. Until then these are explicit no-ops instead of fake state.
  function pause(): void {
    // Intentionally empty until the clock driver exists.
  }

  function resume(): void {
    // Intentionally empty until the clock driver exists.
  }

  function step(): void {
    // Intentionally empty until the tick lifecycle exists.
  }

  function setSpeed(nextSpeed: number): void {
    void nextSpeed;
  }

  function setScheduler(algorithm: SchedulerAlgorithm): void {
    // Scheduler strategies land in K-006 and K-007.
    void algorithm;
  }

  function setPageReplacement(policy: PageReplacementPolicy): void {
    // Page replacement policies land in K-011 and K-012.
    void policy;
  }

  function injectChaos(kind: ChaosKind): ActionResult {
    return { ok: false, error: notImplemented(`injectChaos("${kind}")`) };
  }

  function spawnApp(kind: AppKind, options?: SpawnOptions): SpawnResult {
    void options;
    return { ok: false, error: notImplemented(`spawnApp("${kind}")`) };
  }

  function closeApp(pid: Pid): SyscallResult<"kill"> {
    void pid;
    return { ok: false, error: notImplemented("closeApp") };
  }

  function syscall<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K> {
    void pid;
    void args;
    return { ok: false, error: notImplemented(`syscall "${name}"`) };
  }

  return {
    boot,
    reset,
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
    spawnApp,
    closeApp,
    syscall,
  };
}

function notImplemented(feature: string): SyscallError {
  return {
    code: "NOT_IMPLEMENTED",
    message: `${feature} is not implemented yet; it arrives in a later kernel task.`,
  };
}
