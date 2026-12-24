/**
 * Kernel facade — ARCHITECTURE.md §6.1–§6.2 and INTERFACES.md §14–§15.
 *
 * Wires the event bus, simulated integer clock, process manager, scheduler,
 * memory, resources, file system, stats, syscalls, and chaos scenarios into one
 * observable facade. `tick()` executes `TICK_PHASES` in the exact order from
 * ARCHITECTURE.md §6.2, and the snapshot is rebuilt only when state changes so
 * React's `useSyncExternalStore` sees a stable reference between mutations.
 */

import { CHAOS, SPEED_DEFAULT } from "../shared/constants";
import {
  type ActionResult,
  type AppKind,
  type ChaosKind,
  type KernelClient,
  type KernelConfig,
  type KernelEvent,
  type PageReplacementPolicy,
  type Pid,
  type ResourceId,
  type RuntimeSnapshot,
  type SchedulerAlgorithm,
  type SpawnOptions,
  type SpawnResult,
  type SyscallArgs,
  type SyscallName,
  type SyscallResult,
  type Tick,
  type Unsubscribe,
} from "../shared/contracts";
import { createClock } from "./clock";
import { createConfig } from "./config";
import { createEventBus } from "./events/event-bus";
import { createLogger } from "./events/logger";
import { createFileSystem } from "./fs/file-system";
import { createMemoryManager } from "./memory/memory-manager";
import { selectOomVictim } from "./memory/oom";
import { createProcessManager } from "./process/process-manager";
import { findDeadlock, selectDeadlockVictim } from "./resources/deadlock";
import { createResourceManager } from "./resources/resource-manager";
import { buildWaitForGraph } from "./resources/wait-for-graph";
import { createScheduler, toSchedulable } from "./scheduler";
import type { Scheduler } from "./scheduler";
import { createStats } from "./stats/stats";
import { createSyscallHandlers } from "./syscall/handlers";
import { createSyscallLayer } from "./syscall/dispatch";

export type ResetReason = "user" | "test";

export interface KernelFacade extends KernelClient {
  boot(): void;
  reset(reason?: ResetReason): void;
  /** Advance exactly one simulated tick. No-op while the kernel is not booted. */
  tick(): void;
}

/**
 * Per-tick phase order from ARCHITECTURE.md §6.2 steps 3–10.
 *
 * Steps 1–2 (guard, advance) run in `tick()` before the loop. This array is the
 * executable copy of the spec: `tick()` drives its switch from it, so changing
 * the order is a deliberate, reviewable edit rather than an accident.
 */
export const TICK_PHASES = [
  "resolve-completions",
  "freeze-check",
  "scheduler",
  "execute",
  "post-tick",
  "deadlock-check",
  "stats-timeline",
  "publish",
] as const;

export type TickPhase = (typeof TICK_PHASES)[number];

/**
 * Detection and recovery bookkeeping published in the snapshot: the cycle, the
 * freeze window, and the victim cleared at the recovery tick.
 */
interface DeadlockState {
  detected: boolean;
  cycle: Pid[];
  resources: ResourceId[];
  detectedAtTick: Tick | null;
  freezeUntilTick: Tick | null;
  victimPid: Pid | null;
  recoveredAtTick: Tick | null;
}

function emptyDeadlockState(): DeadlockState {
  return {
    detected: false,
    cycle: [],
    resources: [],
    detectedAtTick: null,
    freezeUntilTick: null,
    victimPid: null,
    recoveredAtTick: null,
  };
}

/**
 * Scripted force-deadlock injection. Each step fires only when its process is
 * RUNNING, producing the exact order A→R1, B→R2, A→R2, B→R1 regardless of
 * scheduler or tick timing.
 */
interface DeadlockScenario {
  aPid: Pid;
  bPid: Pid;
  step: 0 | 1 | 2 | 3;
}

/**
 * Create a kernel facade from a validated configuration.
 *
 * The facade is not booted until `boot()` is called. `getSnapshot()` is stable
 * between state changes so React's `useSyncExternalStore` sees one reference.
 */
export function createKernel(overrides: Partial<KernelConfig> = {}): KernelFacade {
  const config = createConfig(overrides);
  const clock = createClock();
  const bus = createEventBus(config.eventHistoryLimit);
  const logger = createLogger(bus, () => clock.tick);
  // Pause and speed are runtime clock-driver state (ARCHITECTURE.md §6.3); the
  // kernel only publishes the defaults until the runtime overlays its own copy.
  const paused = false;
  const speed = SPEED_DEFAULT;
  const snapshotListeners = new Set<() => void>();
  // Memory is created first so spawn can reserve frames before the PCB becomes
  // visible and snapshots can project resident page counts.
  const memory = createMemoryManager({
    config: {
      memoryTotalMB: config.memoryTotalMB,
      frameSizeMB: config.frameSizeMB,
      swapTotalMB: config.swapTotalMB,
      defaultPageReplacement: config.defaultPageReplacement,
    },
    bus,
    now: () => clock.tick,
  });
  const processManager = createProcessManager({
    config: {
      maxProcesses: config.maxProcesses,
      doneRetentionTicks: config.doneRetentionTicks,
      frameSizeMB: config.frameSizeMB,
    },
    bus,
    now: () => clock.tick,
    allocateMemory: (pid, memoryMB) => memory.allocate(pid, memoryMB),
    pageStats: (pid) => memory.pageStats(pid),
    resolveOom: (requesterPid, neededMB) => resolveOom(requesterPid, neededMB),
  });
  // Termination releases frames before stats records the completion; neither
  // hook removes the PCB, so both can still read it.
  processManager.onFree((pid) => {
    memory.free(pid);
  });
  // The process manager schedules simulated accesses from each profile's
  // interval; the memory manager owns the fault/eviction decision. This hook
  // adds one OOM retry when a fault cannot find a frame or swap slot.
  processManager.onMemoryAccess((pid, virtualPage) => {
    const first = memory.access(pid, virtualPage);

    if (first.ok || first.error.code !== "OUT_OF_MEMORY" || !resolveOom(pid, config.frameSizeMB)) {
      return;
    }

    memory.access(pid, virtualPage);
  });
  // Construct the configured strategy once; `setScheduler` can replace the
  // policy live and emit `scheduler:changed`.
  let scheduler = createScheduler(config.defaultScheduler);

  // The resource manager owns holders and FIFO wait queues. This port is the
  // only place it touches the PCB, which keeps resources independent of the
  // process manager and deadlock detection acyclic (ARCHITECTURE.md §6.7).
  const resources = createResourceManager({
    bus,
    now: () => clock.tick,
    process: {
      isAlive: (pid) => {
        const pcb = processManager.get(pid);
        return pcb !== undefined && pcb.state !== "DONE";
      },
      hold: (pid, resourceId) => {
        const pcb = processManager.get(pid);

        if (pcb !== undefined && !pcb.heldResources.includes(resourceId)) {
          pcb.heldResources.push(resourceId);
        }
      },
      unhold: (pid, resourceId) => {
        const pcb = processManager.get(pid);

        if (pcb !== undefined) {
          pcb.heldResources = pcb.heldResources.filter((held) => held !== resourceId);
        }
      },
      block: (pid, reason) => {
        const pcb = processManager.get(pid);

        if (pcb === undefined || (pcb.state !== "READY" && pcb.state !== "RUNNING")) {
          return false;
        }

        pcb.waitingFor = reason;

        if (!processManager.transition(pid, "WAITING", "resource-blocked")) {
          pcb.waitingFor = null;
          return false;
        }

        return true;
      },
      wake: (pid) => {
        const pcb = processManager.get(pid);

        if (pcb === undefined || pcb.state !== "WAITING" || pcb.waitingFor?.kind !== "resource") {
          return false;
        }

        pcb.waitingFor = null;
        return processManager.transition(pid, "READY", "resource-granted");
      },
    },
  });
  // A terminating process releases its resources before the PCB is reaped, and
  // each release wakes the next live waiter.
  processManager.onFree((pid) => {
    resources.releaseAll(pid);
  });

  // The file system owns the seeded tree and per-process handles. The port
  // mirrors handle counts into the PCB; the free hook closes every handle the
  // terminating process still owns.
  const filesystem = createFileSystem({
    bus,
    now: () => clock.tick,
    process: {
      adjustOpenFileCount: (pid, delta) => {
        const pcb = processManager.get(pid);

        if (pcb !== undefined) {
          pcb.openFileCount = Math.max(0, pcb.openFileCount + delta);
        }
      },
    },
  });
  processManager.onFree((pid) => {
    filesystem.closeAll(pid);
  });

  // Counters come from events, while CPU slices and completion averages need
  // values the events do not carry, so the facade records them directly.
  const stats = createStats({ bus, cpuTimelineLimit: config.cpuTimelineLimit });

  processManager.onFree((pid) => {
    const pcb = processManager.get(pid);

    if (pcb !== undefined && pcb.finishedAtTick !== null) {
      stats.recordCompletion(pcb.waitTicks, pcb.finishedAtTick - pcb.arrivalTick);
    }
  });

  // One validated entry point for every app operation. The layer owns mode and
  // activeSyscall; handlers own semantics and block read/write for
  // FILE_IO_LATENCY_TICKS. Resource requests notify the facade so a cycle is
  // reported at the request that closes it.
  const syscalls = createSyscallLayer({
    bus,
    now: () => clock.tick,
    logger,
    process: processManager,
    handlers: createSyscallHandlers({
      process: processManager,
      memory,
      resources,
      filesystem,
      now: () => clock.tick,
      logger,
      fileIoLatencyTicks: config.fileIoLatencyTicks,
      afterResourceRequest: () => detectDeadlock(),
    }),
  });

  let deadlockState: DeadlockState = emptyDeadlockState();
  let pendingDeadlock: DeadlockScenario | null = null;
  let snapshot: RuntimeSnapshot = buildSnapshot();

  function buildSnapshot(): RuntimeSnapshot {
    return {
      paused,
      speed,
      kernel: {
        version: config.version,
        contractVersion: config.contractVersion,
        booted: clock.booted,
        tick: clock.tick,
        mode: syscalls.mode(),
        activeSyscall: syscalls.activeSyscall(),
        processes: processManager.snapshots(),
        scheduler: {
          algorithm: scheduler.algorithm,
          quantumTicks: config.defaultQuantumTicks,
          readyQueue: processManager.readyQueue(),
          currentPid: processManager.currentPid(),
        },
        memory: memory.snapshot(),
        resources: resources.snapshot(),
        deadlock: {
          detected: deadlockState.detected,
          cycle: [...deadlockState.cycle],
          resources: [...deadlockState.resources],
          detectedAtTick: deadlockState.detectedAtTick,
          freezeUntilTick: deadlockState.freezeUntilTick,
          victimPid: deadlockState.victimPid,
          recoveredAtTick: deadlockState.recoveredAtTick,
        },
        filesystem: filesystem.snapshot(),
        stats: stats.snapshot(),
        cpuTimeline: stats.timeline(),
        lastEventSeq: bus.lastSeq,
      },
    };
  }

  function notifySnapshot(): void {
    for (const listener of [...snapshotListeners]) {
      listener();
    }
  }

  function refreshSnapshot(): void {
    snapshot = buildSnapshot();
    notifySnapshot();
  }

  /**
   * Run a state-changing host action and rebuild the snapshot only when the
   * action emitted events. Failed actions and read-only calls keep the current
   * snapshot reference, so subscribers are not woken for nothing.
   */
  function applyMutation<T>(action: () => T): T {
    const seqBefore = bus.lastSeq;
    const result = action();

    if (bus.lastSeq !== seqBefore) {
      refreshSnapshot();
    }

    return result;
  }

  function boot(): void {
    if (!clock.boot()) {
      return;
    }

    bus.emit(clock.tick, "kernel:booted", {
      version: config.version,
      contractVersion: config.contractVersion,
    });
    refreshSnapshot();
  }

  function reset(reason: ResetReason = "user"): void {
    bus.clear();
    clock.reset();

    stats.reset();
    memory.reset();
    resources.reset();
    filesystem.reset();
    syscalls.reset();
    deadlockState = emptyDeadlockState();
    pendingDeadlock = null;
    processManager.reset();
    // A reset returns to the configured policy, not whatever was live.
    scheduler = createScheduler(config.defaultScheduler);

    // INTERFACES.md §14.1: reset emits reset then booted, and leaves the
    // machine in the same state as a fresh boot (only `seq` continues).
    bus.emit(clock.tick, "kernel:reset", { reason });
    bus.emit(clock.tick, "kernel:booted", {
      version: config.version,
      contractVersion: config.contractVersion,
    });
    refreshSnapshot();
  }

  // -------------------------------------------------------------------------
  // Tick lifecycle — ARCHITECTURE.md §6.2
  // -------------------------------------------------------------------------

  function tick(): void {
    // Steps 1–2: guard, then advance the integer clock. An un-booted kernel
    // cannot move, and a failed advance must not emit or notify.
    if (!clock.advance()) {
      return;
    }

    const tickNow = clock.tick;
    const seqBefore = bus.lastSeq;
    let frozen = false;
    let runningThisTick: Pid | null = null;

    for (const phase of TICK_PHASES) {
      switch (phase) {
        case "resolve-completions":
          resolveCompletions();
          break;

        case "freeze-check":
          if (deadlockState.freezeUntilTick !== null && tickNow < deadlockState.freezeUntilTick) {
            // Step 4: freeze skips scheduling/execution but still records an
            // idle CPU slot and publishes the tick summary.
            frozen = true;
            stats.recordCpuSlice(tickNow, null);
          } else if (
            deadlockState.freezeUntilTick !== null &&
            tickNow === deadlockState.freezeUntilTick
          ) {
            // The recovery tick is the last frozen tick: the victim is killed
            // and the state cleared here, and the CPU still reports idle.
            recoverFromDeadlock();
            frozen = true;
            stats.recordCpuSlice(tickNow, null);
          }
          break;

        case "scheduler":
          if (!frozen) {
            evaluateScheduler();
          }
          break;

        case "execute":
          if (!frozen) {
            // Run the current process for one tick. The process manager
            // re-checks the RUNNING state so a process that became DONE/WAITING
            // never runs in this tick; the returned PID keeps that CPU slice
            // attributed even if a later phase kills the process
            // (ARCHITECTURE §6.2).
            runningThisTick = executeTick();
          }
          break;

        case "post-tick":
          if (!frozen) {
            runPostTick();
          }
          break;

        case "deadlock-check":
          if (!frozen) {
            detectDeadlock();
          }
          break;

        case "stats-timeline":
          if (!frozen) {
            stats.recordCpuSlice(tickNow, runningThisTick);
          }
          break;

        case "publish":
          publishTick(tickNow, seqBefore, runningThisTick);
          break;

        default:
          assertNever(phase);
      }
    }
  }

  /** Step 3 — sleep, file-I/O, and resource waits whose wake tick has arrived. */
  function resolveCompletions(): void {
    // Count wait time first, then wake I/O sleeps and child waits whose
    // deadline or condition has arrived. Resource grants wake through the
    // resource manager instead.
    processManager.accrueWaitTicks();
    processManager.wakeCompleted();

    // Retire DONE processes once their retention window closes.
    const reaped = processManager.reapDone();

    if (reaped.length > 0) {
      logger.info(
        "process",
        `Retired ${reaped.length} finished process(es): ${reaped.join(", ")}.`,
      );
    }
  }

  /** Step 5 — quantum/higher-priority preemption and dispatch. */
  function evaluateScheduler(): void {
    const quantumTicks = config.defaultQuantumTicks;
    const context = { tick: clock.tick, quantumTicks };
    const runningPid = processManager.currentPid();

    if (runningPid !== null) {
      const running = processManager.get(runningPid);

      if (running !== undefined && running.state === "RUNNING") {
        // Only Round Robin slices by quantum. Priority is preemptive by rank
        // and SJF is explicitly non-preemptive, so their current process runs
        // until it blocks, finishes, or is outranked.
        if (scheduler.algorithm === "ROUND_ROBIN" && running.quantumUsed >= quantumTicks) {
          preemptCurrent("quantum");
        } else if (
          scheduler.shouldPreempt(toSchedulable(running), processManager.schedulables(), context)
        ) {
          // Round Robin never answers true here; Priority does.
          preemptCurrent("higher-priority");
        }
      }
    }

    if (processManager.currentPid() !== null) {
      return;
    }

    const next = scheduler.pickNext(processManager.schedulables(), context);

    if (next === null || !processManager.dispatch(next.pid)) {
      return;
    }

    const dispatched = processManager.get(next.pid);

    if (dispatched !== undefined) {
      // A fresh quantum starts when the process starts running, not when it
      // was preempted, so the snapshot never shows a used quantum on a READY row.
      dispatched.quantumUsed = 0;
    }

    bus.emit(clock.tick, "process:dispatched", {
      pid: next.pid,
      algorithm: scheduler.algorithm,
      quantumTicks,
    });
    logger.info(
      "scheduler",
      `Dispatched PID ${next.pid} ${dispatched?.name ?? ""} (${scheduler.algorithm}, quantum ${quantumTicks}).`,
    );
  }

  /**
   * Return the current process to the ready-queue tail. The transition emits
   * `process:state-changed`; the scheduler-specific `process:preempted` event
   * carries the reason the UI timeline groups on.
   */
  function preemptCurrent(
    reason: "quantum" | "higher-priority" | "scheduler-switch" | "yield",
  ): void {
    const pid = processManager.currentPid();

    if (pid === null) {
      return;
    }

    const transitionReason =
      reason === "quantum"
        ? "quantum-expired"
        : reason === "higher-priority"
          ? "higher-priority"
          : reason;

    if (!processManager.releaseCurrent(transitionReason)) {
      return;
    }

    const preempted = processManager.get(pid);

    if (preempted !== undefined) {
      preempted.quantumUsed = 0;
    }

    bus.emit(clock.tick, "process:preempted", { pid, reason });
    logger.info("scheduler", `Preempted PID ${pid} (${reason}) at tick ${clock.tick}.`);
  }

  /** Step 6 — one tick of the current process's simulated workload. */
  function executeTick(): Pid | null {
    return processManager.executeCurrent();
  }

  /** Step 7 — faults, evictions, resource requests, chaos, and OOM handling. */
  function runPostTick(): void {
    // Periodic memory-leak growth and fork-bomb spawning run before the
    // scripted deadlock requests so every scenario stays visible in post-tick
    // events. The scripted force-deadlock scenario issues one request per step
    // once its process is RUNNING.
    chargePendingIo();
    advanceMemoryLeakScenario();
    advanceForkBombScenario();
    advanceDeadlockScenario();
  }

  /**
   * Block the running process for file I/O it requested while off the CPU. The
   * data moved at the syscall; this charges FILE_IO_LATENCY_TICKS (F-062).
   */
  function chargePendingIo(): void {
    const pid = processManager.currentPid();
    const pcb = pid === null ? undefined : processManager.get(pid);

    if (pcb === undefined || pcb.pendingIo === null || pcb.state !== "RUNNING") {
      return;
    }

    const operation = pcb.pendingIo;
    pcb.pendingIo = null;
    pcb.waitingFor = {
      kind: "io",
      operation,
      wakeAtTick: clock.tick + config.fileIoLatencyTicks,
    };

    if (processManager.transition(pcb.pid, "WAITING", "yield")) {
      logger.info(
        "syscall",
        `PID ${pcb.pid} ${pcb.name} is waiting for its file ${operation} until tick ${pcb.waitingFor.wakeAtTick}.`,
      );
    }
  }

  /**
   * Every live memory-leak process grows by CHAOS.memoryLeak.growthMB on each
   * global tick divisible by its interval. A failed growth asks the same OOM
   * orchestration as a page fault for one victim and retries once. With no
   * other process left to kill, the leak itself is the victim.
   */
  function advanceMemoryLeakScenario(): void {
    if (clock.tick % CHAOS.memoryLeak.intervalTicks !== 0) {
      return;
    }

    const growthMB = CHAOS.memoryLeak.growthMB;

    for (const pid of processManager.livePidsOfKind("memory-leak")) {
      const pcb = processManager.get(pid);

      if (pcb === undefined || pcb.state === "DONE") {
        continue;
      }

      let result = memory.grow(pid, growthMB);

      if (
        !result.ok &&
        result.error.code === "OUT_OF_MEMORY" &&
        resolveOom(pid, config.frameSizeMB, true)
      ) {
        if (processManager.get(pid)?.state === "DONE") {
          // Nothing else was left to sacrifice, so the leak itself was killed.
          continue;
        }

        result = memory.grow(pid, growthMB);
      }

      if (result.ok) {
        pcb.memoryRequestedMB += growthMB;
        logger.warn(
          "chaos",
          `Memory Leak PID ${pid} grew by ${growthMB} MB to ${pcb.memoryRequestedMB} MB.`,
        );
      } else {
        logger.error("chaos", `Memory Leak PID ${pid} could not grow: ${result.error.message}`);
      }
    }
  }

  /**
   * Each live fork-bomb parent tries to create CHAOS.forkBomb.childrenPerSpawn
   * children on every tick divisible by its interval. A typed spawn failure
   * stops that parent's round cleanly with a warning; the next interval tries
   * again unless the parent has died.
   */
  function advanceForkBombScenario(): void {
    if (clock.tick % CHAOS.forkBomb.intervalTicks !== 0) {
      return;
    }

    for (const parentPid of processManager.livePidsOfKind("fork-bomb")) {
      for (let index = 0; index < CHAOS.forkBomb.childrenPerSpawn; index += 1) {
        const pcb = processManager.get(parentPid);

        if (pcb === undefined || pcb.state === "DONE") {
          break;
        }

        const child = processManager.spawn("fork-bomb-child", {
          parentPid,
        });

        if (!child.ok) {
          logger.warn(
            "chaos",
            `Fork Bomb PID ${parentPid} stopped spawning: ${child.error.message}`,
          );
          break;
        }
      }
    }
  }

  /**
   * Step 8 — build the wait-for graph and detect the first cycle.
   *
   * Runs at tick end when any process waits on a resource, and again after a
   * resource request so a cycle is reported at the request that closes it.
   * Detection happens once per deadlock: while `detected` is set, the cycle is
   * frozen until recovery.
   */
  function detectDeadlock(): void {
    if (deadlockState.detected || !resources.hasWaiters()) {
      return;
    }

    const graph = buildWaitForGraph(resources.snapshot());

    if (graph.nodes.length === 0) {
      return;
    }

    const deadlock = findDeadlock(graph);

    if (deadlock === null) {
      return;
    }

    const freezeUntilTick = clock.tick + config.deadlockFreezeTicks;

    deadlockState = {
      detected: true,
      cycle: [...deadlock.cycle],
      resources: [...deadlock.resources],
      detectedAtTick: clock.tick,
      freezeUntilTick,
      victimPid: null,
      recoveredAtTick: null,
    };

    bus.emit(clock.tick, "deadlock:detected", {
      cycle: [...deadlock.cycle],
      resources: [...deadlock.resources],
      freezeUntilTick,
    });
    logger.error(
      "deadlock",
      `Deadlock detected at tick ${clock.tick}: PIDs ${deadlock.cycle.join(
        " -> ",
      )} wait on ${deadlock.resources.join(", ") || "no resources"}. Freezing until tick ${freezeUntilTick}.`,
    );
  }

  /** Step 4 (final freeze tick) — recovery runs before execution resumes. */
  function recoverFromDeadlock(): void {
    const cycle = [...deadlockState.cycle];
    const victimPid = selectDeadlockVictim(cycle, processManager.snapshots());
    const victim = victimPid === null ? undefined : processManager.get(victimPid);
    const releasedResources = victim === undefined ? [] : [...victim.heldResources];

    if (victimPid !== null) {
      // The free hooks release the victim's memory and resources; each resource
      // release wakes its first live waiter, which rejoins the ready queue.
      processManager.kill(victimPid, "deadlock");
    }

    deadlockState = {
      detected: false,
      cycle: [],
      resources: [],
      detectedAtTick: null,
      freezeUntilTick: null,
      victimPid,
      recoveredAtTick: clock.tick,
    };

    bus.emit(clock.tick, "deadlock:recovered", {
      victimPid: victimPid ?? cycle[0] ?? -1,
      releasedResources,
      cycle,
    });
    logger.warn(
      "deadlock",
      `Recovered from deadlock at tick ${clock.tick}: killed PID ${victimPid ?? "none"} and released ${
        releasedResources.join(", ") || "no resources"
      }. Execution resumes.`,
    );
  }

  /**
   * One request step of the force-deadlock scenario. Steps wait for their own
   * process to be RUNNING, so the sequence is identical under every scheduler.
   */
  function advanceDeadlockScenario(): void {
    if (pendingDeadlock === null) {
      return;
    }

    const { aPid, bPid, step } = pendingDeadlock;
    const first = processManager.get(aPid);
    const second = processManager.get(bPid);

    if (
      first === undefined ||
      second === undefined ||
      first.state === "DONE" ||
      second.state === "DONE"
    ) {
      pendingDeadlock = null;
      logger.warn("chaos", "Forced deadlock scenario aborted because a participant died.");
      return;
    }

    const running = processManager.currentPid();

    if (step === 0 && running === aPid) {
      if (requestResourceFor(aPid, "R1").ok) {
        pendingDeadlock = { aPid, bPid, step: 1 };
      }
    } else if (step === 1 && running === bPid) {
      if (requestResourceFor(bPid, "R2").ok) {
        pendingDeadlock = { aPid, bPid, step: 2 };
      }
    } else if (step === 2 && running === aPid) {
      if (requestResourceFor(aPid, "R2").ok) {
        pendingDeadlock = { aPid, bPid, step: 3 };
      }
    } else if (step === 3 && running === bPid) {
      // This block closes the cycle; detection runs inside the helper.
      requestResourceFor(bPid, "R1");
      pendingDeadlock = null;
    }
  }

  /** Shared request path so callers get detection after every grant/block. */
  function requestResourceFor(pid: Pid, resourceId: ResourceId): SyscallResult<"requestResource"> {
    const result = resources.request(pid, resourceId);

    if (result.ok) {
      detectDeadlock();
    }

    return result;
  }

  /** Step 10 — summary event, then snapshot, then subscribers. */
  function publishTick(tickNow: number, seqBefore: number, runningPid: Pid | null): void {
    // Counts every event emitted before the summary, so an idle tick reports 0
    // and the summary never counts itself.
    const eventCount = bus.lastSeq - seqBefore;

    // The summary is the last event of the tick. Rebuilding the snapshot after
    // it keeps `lastEventSeq` equal to the summary's `seq`.
    bus.emit(tickNow, "kernel:tick", { tick: tickNow, runningPid, eventCount });
    snapshot = buildSnapshot();
    notifySnapshot();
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

  // Pause/speed/step are runtime clock-driver concerns (ARCHITECTURE.md §6.3).
  // The facade keeps them as explicit no-ops instead of duplicating the
  // runtime's overlay state.
  function pause(): void {
    // Intentionally empty: the runtime stops calling tick().
  }

  function resume(): void {
    // Intentionally empty: the runtime restarts its timer chain.
  }

  function step(): void {
    // Intentionally empty: the runtime calls tick() once while paused.
  }

  function setSpeed(nextSpeed: number): void {
    void nextSpeed;
  }

  /**
   * Live scheduler switch — F-036, ARCHITECTURE.md §6.5/§8.2.
   *
   * Switching to Priority re-evaluates immediately: a ready process that
   * outranks the running one preempts it now with reason `scheduler-switch`.
   * Switching to RR or SJF takes effect at the next scheduling point; it never
   * forces a preemption itself. An unknown policy name from untyped callers is
   * logged and ignored instead of thrown into the caller, because the observer
   * API returns `void` and a UI select must not crash the app.
   */
  function setScheduler(algorithm: SchedulerAlgorithm): void {
    if (algorithm === scheduler.algorithm) {
      return;
    }

    applyMutation(() => {
      let next: Scheduler;

      try {
        next = createScheduler(algorithm);
      } catch (error) {
        logger.warn(
          "scheduler",
          `Kept ${scheduler.algorithm}: ${error instanceof Error ? error.message : String(error)}`,
        );
        return;
      }

      const from = scheduler.algorithm;
      scheduler = next;

      bus.emit(clock.tick, "scheduler:changed", { from, to: algorithm });
      logger.info(
        "scheduler",
        `Scheduler switched from ${from} to ${algorithm} at tick ${clock.tick}.`,
      );

      if (algorithm === "PRIORITY") {
        preemptForSwitch();
      }
    });
  }

  /** Immediate re-evaluation after a switch to Priority (never dispatch here). */
  function preemptForSwitch(): void {
    const pid = processManager.currentPid();

    if (pid === null) {
      return;
    }

    const running = processManager.get(pid);

    if (running === undefined || running.state !== "RUNNING") {
      return;
    }

    const preempt = scheduler.shouldPreempt(toSchedulable(running), processManager.schedulables(), {
      tick: clock.tick,
      quantumTicks: config.defaultQuantumTicks,
    });

    if (preempt) {
      preemptCurrent("scheduler-switch");
    }
  }

  /**
   * Live page-replacement switch — F-048, ARCHITECTURE.md §6.6.
   *
   * The memory manager validates the policy, records it in the snapshot, and
   * emits `memory:policy-changed`; switching never evicts immediately, so the
   * next fault is the first decision made under the new policy.
   */
  function setPageReplacement(policy: PageReplacementPolicy): void {
    applyMutation(() => memory.setPolicy(policy));
  }

  /**
   * OOM orchestration — F-047, ARCHITECTURE.md §6.6.
   *
   * The memory manager only reports `OUT_OF_MEMORY`; the kernel chooses one
   * victim (lowest priority, then largest resident memory, then highest PID),
   * names it in `memory:oom`, and kills it through the process manager. The
   * free hooks release the victim's frames, swap slots, resources, and file
   * handles before the caller retries the request exactly once. Returning
   * false means no victim exists, so the caller must report the failure as is.
   */
  function resolveOom(requesterPid: Pid, neededMB: number, mayKillRequester = false): boolean {
    const counts = memory.freeCounts();
    const freeMB = counts.freeFrames * config.frameSizeMB;
    const swapFreeMB = counts.swapFreeSlots * config.frameSizeMB;
    const processes = processManager.snapshots();
    const victim =
      selectOomVictim(processes, { requesterPid, frameSizeMB: config.frameSizeMB }) ??
      (mayKillRequester
        ? (processes.find((process) => process.pid === requesterPid) ?? null)
        : null);

    bus.emit(clock.tick, "memory:oom", {
      requesterPid,
      victimPid: victim?.pid ?? null,
      neededMB,
      freeMB,
      swapFreeMB,
    });

    if (victim === null) {
      logger.error(
        "memory",
        `OOM: PID ${requesterPid} needed ${neededMB} MB, only ${freeMB} MB free and ${swapFreeMB} MB swap free, and no process can be sacrificed.`,
      );
      return false;
    }

    logger.error(
      "memory",
      `OOM: PID ${requesterPid} needed ${neededMB} MB, only ${freeMB} MB free and ${swapFreeMB} MB swap free. Killing PID ${victim.pid} (priority ${victim.priority}, ${victim.residentPages} resident page(s)).`,
    );
    // The process manager emits `process:killed` with `killedBy: "oom"`, which
    // the stats module counts, and the free hooks release the victim's memory.
    processManager.kill(victim.pid, "oom");
    return true;
  }

  function injectChaos(kind: ChaosKind): ActionResult {
    if (!clock.booted) {
      return {
        ok: false,
        error: {
          code: "INVALID_STATE",
          message: "The kernel must be booted before injecting chaos.",
        },
      };
    }

    return applyMutation(() => {
      if (kind === "memory-leak") {
        if (processManager.hasLiveKind("memory-leak")) {
          return {
            ok: false,
            error: {
              code: "INVALID_STATE",
              message: "A Memory Leak scenario is already active.",
            },
          };
        }

        const spawned = processManager.spawn("memory-leak");

        if (!spawned.ok) {
          return { ok: false, error: spawned.error };
        }

        bus.emit(clock.tick, "chaos:injected", {
          kind,
          details: `Memory Leak PID ${spawned.pid} allocates ${CHAOS.memoryLeak.growthMB} MB every ${CHAOS.memoryLeak.intervalTicks} ticks.`,
        });
        logger.warn("chaos", `Memory Leak injected as PID ${spawned.pid}.`);

        return { ok: true };
      }

      if (kind === "fork-bomb") {
        if (processManager.hasLiveKind("fork-bomb")) {
          return {
            ok: false,
            error: {
              code: "INVALID_STATE",
              message: "A Fork Bomb scenario is already active.",
            },
          };
        }

        const spawned = processManager.spawn("fork-bomb");

        if (!spawned.ok) {
          return { ok: false, error: spawned.error };
        }

        bus.emit(clock.tick, "chaos:injected", {
          kind,
          details: `Fork Bomb PID ${spawned.pid} spawns ${CHAOS.forkBomb.childrenPerSpawn} children every ${CHAOS.forkBomb.intervalTicks} ticks.`,
        });
        logger.warn("chaos", `Fork Bomb injected as PID ${spawned.pid}.`);

        return { ok: true };
      }

      // Force-deadlock scenario guard: only one active scenario at a time.
      if (pendingDeadlock !== null || deadlockState.detected) {
        return {
          ok: false,
          error: {
            code: "INVALID_STATE",
            message: "A deadlock scenario is already active.",
          },
        };
      }

      const r1Free = resources.holderOf("R1") === null && resources.waitersOf("R1").length === 0;
      const r2Free = resources.holderOf("R2") === null && resources.waitersOf("R2").length === 0;

      if (!r1Free || !r2Free) {
        return {
          ok: false,
          error: {
            code: "RESOURCE_BUSY",
            message: "R1 and R2 must both be free to force a deadlock.",
          },
        };
      }

      const first = processManager.spawn("deadlock-a");

      if (!first.ok) {
        return { ok: false, error: first.error };
      }

      const second = processManager.spawn("deadlock-b");

      if (!second.ok) {
        processManager.kill(first.pid, "system");
        return { ok: false, error: second.error };
      }

      pendingDeadlock = { aPid: first.pid, bPid: second.pid, step: 0 };

      bus.emit(clock.tick, "chaos:injected", {
        kind: "force-deadlock",
        details: `PID ${first.pid} (A) will take R1 then request R2; PID ${second.pid} (B) will take R2 then request R1.`,
      });
      logger.warn(
        "chaos",
        `Force-deadlock scenario injected with PID ${first.pid} (A) and PID ${second.pid} (B).`,
      );

      return { ok: true };
    });
  }

  function spawnApp(kind: AppKind, options?: SpawnOptions): SpawnResult {
    return applyMutation(() => processManager.spawn(kind, options));
  }

  function closeApp(pid: Pid): SyscallResult<"kill"> {
    return applyMutation(() => processManager.kill(pid, "user"));
  }

  /**
   * Delegate every syscall to the validated layer, which owns mode, events,
   * state, and argument checks.
   */
  function syscall<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K> {
    return applyMutation(() => syscalls.syscall(pid, name, args));
  }

  return {
    boot,
    reset,
    tick,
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

function assertNever(value: never): never {
  throw new Error(`Unhandled tick phase: ${String(value)}`);
}
