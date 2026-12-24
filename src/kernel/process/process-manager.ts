/**
 * Process manager — INTERFACES.md §5, ARCHITECTURE.md §6.4.
 *
 * Owns the process table, monotonic PID allocation, the ready queue, the
 * current PID, and the five-state lifecycle. It emits the process events and
 * runs the free hooks that release memory, resources, open files, and stats on
 * termination. Processes are stored in ascending PID order because PIDs are
 * never reused, so snapshots need no extra sort.
 */

import {
  type ExitReason,
  type KilledBy,
  type Pid,
  type ProcessKind,
  type ProcessSnapshot,
  type ProcessState,
  type ProcessSummary,
  type ProcessTransitionReason,
  type SpawnOptions,
  type SpawnResult,
  type SyscallError,
  type SyscallResult,
  type Tick,
  type VirtualPage,
} from "../../shared/contracts";
import type { EventBus } from "../events/event-bus";
import { createLogger } from "../events/logger";
import { toSchedulable, type SchedulableProcess } from "../scheduler/scheduler";
import { createPcb, toProcessSnapshot, toProcessSummary, type Pcb } from "./pcb";

export interface ProcessManagerConfig {
  maxProcesses: number;
  doneRetentionTicks: number;
  /** Page size used to choose the virtual page for a simulated access. */
  frameSizeMB: number;
}

export interface ProcessManagerDeps {
  config: ProcessManagerConfig;
  bus: EventBus;
  now: () => Tick;
  /**
   * Reserve the spawn's memory before the PCB becomes visible. Returning a
   * failure aborts the spawn without creating a process; the PID is consumed,
   * matching the mock kernel and the real allocator's commit-on-success rule.
   */
  allocateMemory?: (pid: Pid, memoryMB: number) => MemoryAdmission;
  /** Resident/swapped counts projected into `ProcessSnapshot`. */
  pageStats?: (pid: Pid) => { residentPages: number; swappedPages: number };
  /**
   * OOM hook. Admission failed with `OUT_OF_MEMORY`; the kernel may kill one
   * victim and return true, in which case the spawn retries the same
   * allocation exactly once. The hook never creates the process itself.
   */
  resolveOom?: (requesterPid: Pid, neededMB: number) => boolean;
}

export type MemoryAdmission = { ok: true } | { ok: false; error: SyscallError };

export interface ProcessManager {
  spawn(kind: ProcessKind, options?: SpawnOptions): SpawnResult;
  kill(pid: Pid, killedBy: KilledBy): SyscallResult<"kill">;
  exit(pid: Pid, reason?: ExitReason, code?: number): SyscallResult<"exit">;
  transition(pid: Pid, to: ProcessState, reason: ProcessTransitionReason): boolean;
  dispatch(pid: Pid): boolean;
  releaseCurrent(reason: ProcessTransitionReason): boolean;
  /** Accumulate one tick of wait time for every READY or WAITING process. */
  accrueWaitTicks(): void;
  /** Move WAITING processes whose I/O wake tick has arrived back to READY. */
  wakeCompleted(): Pid[];
  /** Execute one tick of the RUNNING process; null when nothing runs. */
  executeCurrent(): Pid | null;
  /** Remove DONE processes whose retention window has elapsed. */
  reapDone(): Pid[];
  reset(): void;
  get(pid: Pid): Pcb | undefined;
  /** Live (non-DONE) PIDs of one kind, in ascending PID order. */
  livePidsOfKind(kind: ProcessKind): Pid[];
  /** True when at least one live process of `kind` exists. */
  hasLiveKind(kind: ProcessKind): boolean;
  snapshots(): ProcessSnapshot[];
  summaries(): ProcessSummary[];
  readyQueue(): Pid[];
  /** READY processes in queue order, projected into the scheduler's view. */
  schedulables(): SchedulableProcess[];
  currentPid(): Pid | null;
  count(): number;
  /** Register a free hook; called once per terminated process. */
  onFree(hook: (pid: Pid) => void): void;
  /** Register a simulated memory-access hook; the facade attaches the page table. */
  onMemoryAccess(hook: (pid: Pid, virtualPage: VirtualPage) => void): void;
}

/**
 * Legal live-state transitions. `DONE` is reached only through `kill`/`exit`
 * so termination always records the exit reason, code, and free hooks.
 */
const ALLOWED_TRANSITIONS: Record<Exclude<ProcessState, "DONE">, readonly ProcessState[]> = {
  NEW: ["READY"],
  READY: ["RUNNING"],
  RUNNING: ["READY", "WAITING"],
  WAITING: ["READY"],
};

const EXIT_KILLED = 137;
const EXIT_DEADLOCK = 139;

export function createProcessManager(deps: ProcessManagerDeps): ProcessManager {
  const { config, bus, now } = deps;
  const logger = createLogger(bus, now);
  const processes = new Map<Pid, Pcb>();
  const freeHooks: Array<(pid: Pid) => void> = [];
  const memoryAccessHooks: Array<(pid: Pid, virtualPage: VirtualPage) => void> = [];

  /** Project a PCB, overlaying page counts owned by the memory manager. */
  function snapshotOf(pcb: Pcb): ProcessSnapshot {
    const snapshot = toProcessSnapshot(pcb);
    const pages = deps.pageStats?.(pcb.pid);

    if (pages !== undefined) {
      snapshot.residentPages = pages.residentPages;
      snapshot.swappedPages = pages.swappedPages;
    }

    return snapshot;
  }

  let readyQueue: Pid[] = [];
  let currentPid: Pid | null = null;
  let nextPid = 1;

  function activeCount(): number {
    let count = 0;

    for (const pcb of processes.values()) {
      if (pcb.state !== "DONE") {
        count += 1;
      }
    }

    return count;
  }

  function addToReady(pid: Pid): void {
    if (!readyQueue.includes(pid)) {
      readyQueue.push(pid);
    }
  }

  function removeFromReady(pid: Pid): void {
    readyQueue = readyQueue.filter((queuedPid) => queuedPid !== pid);
  }

  function canTransition(from: ProcessState, to: ProcessState): boolean {
    if (from === "DONE") {
      return false;
    }

    return ALLOWED_TRANSITIONS[from].includes(to);
  }

  function transition(pid: Pid, to: ProcessState, reason: ProcessTransitionReason): boolean {
    const pcb = processes.get(pid);

    if (!pcb) {
      return false;
    }

    const from = pcb.state;

    if (from === to) {
      return true;
    }

    if (to === "DONE" || !canTransition(from, to)) {
      logger.warn(
        "process",
        `Rejected invalid transition for PID ${pid}: ${from} -> ${to}. Use kill/exit to terminate a process.`,
      );
      return false;
    }

    if (to === "RUNNING" && currentPid !== null && currentPid !== pid) {
      logger.warn(
        "process",
        `Rejected dispatch of PID ${pid}: PID ${currentPid} is already RUNNING.`,
      );
      return false;
    }

    pcb.state = to;
    pcb.lastTransitionTick = now();

    if (to === "READY") {
      addToReady(pid);
    } else {
      removeFromReady(pid);
    }

    if (to === "RUNNING") {
      currentPid = pid;
    } else if (currentPid === pid) {
      currentPid = null;
    }

    bus.emit(now(), "process:state-changed", { pid, from, to, reason });
    return true;
  }

  function terminate(
    pcb: Pcb,
    reason: ExitReason,
    code: number,
    killedBy: KilledBy | null,
  ): boolean {
    if (pcb.state === "DONE") {
      return false;
    }

    const finishedAt = now();
    const from = pcb.state;
    const cpuTicks = pcb.cpuTicks;
    const turnaroundTicks = finishedAt - pcb.arrivalTick;

    pcb.exitReason = reason;
    pcb.exitCode = code;
    pcb.finishedAtTick = finishedAt;
    pcb.remainingTicks = 0;
    pcb.quantumUsed = 0;
    pcb.waitingFor = null;
    pcb.state = "DONE";
    pcb.lastTransitionTick = finishedAt;

    removeFromReady(pcb.pid);

    if (currentPid === pcb.pid) {
      currentPid = null;
    }

    bus.emit(finishedAt, "process:state-changed", {
      pid: pcb.pid,
      from,
      to: "DONE",
      reason:
        reason === "killed"
          ? "killed"
          : reason === "oom"
            ? "oom"
            : reason === "deadlock"
              ? "deadlock"
              : "exited",
    });

    if (killedBy !== null) {
      bus.emit(finishedAt, "process:killed", {
        pid: pcb.pid,
        killedBy,
        exitCode: code,
      });
    } else {
      bus.emit(finishedAt, "process:exited", {
        pid: pcb.pid,
        exitCode: code,
        cpuTicks,
        turnaroundTicks,
      });
    }

    logger.info(
      "process",
      killedBy !== null
        ? `PID ${pcb.pid} ${pcb.name} killed by ${killedBy} at tick ${finishedAt}.`
        : `PID ${pcb.pid} ${pcb.name} exited with code ${code} at tick ${finishedAt}.`,
    );

    // Clear the references owned by the PCB, then let the free hooks release
    // memory frames, swap slots, resources, file handles, and completion stats.
    pcb.heldResources = [];
    pcb.openFileCount = 0;
    pcb.waitingFor = null;

    for (const hook of freeHooks) {
      hook(pcb.pid);
    }

    return true;
  }

  function spawn(kind: ProcessKind, options: SpawnOptions = {}): SpawnResult {
    if (activeCount() >= config.maxProcesses) {
      return {
        ok: false,
        error: {
          code: "PROCESS_LIMIT",
          message: `Process limit of ${config.maxProcesses} reached.`,
        },
      };
    }

    const pid = nextPid;
    nextPid += 1;

    const pcb = createPcb({ pid, kind, tick: now(), ...options });
    let admission = deps.allocateMemory?.(pid, pcb.memoryRequestedMB);

    if (
      admission !== undefined &&
      !admission.ok &&
      admission.error.code === "OUT_OF_MEMORY" &&
      deps.resolveOom?.(pid, pcb.memoryRequestedMB) === true
    ) {
      // One retry after the kernel freed a victim; a second failure is final.
      admission = deps.allocateMemory?.(pid, pcb.memoryRequestedMB);
    }

    if (admission !== undefined && !admission.ok) {
      // The allocator emits nothing on failure and never mutates frames, so
      // there is no partial state to roll back. The PID stays consumed.
      return { ok: false, error: admission.error };
    }

    processes.set(pid, pcb);

    bus.emit(now(), "process:created", { process: snapshotOf(pcb) });
    transition(pid, "READY", "admitted");
    logger.info(
      "process",
      `Spawned PID ${pid} ${pcb.name} (priority ${pcb.priority}, ${pcb.memoryRequestedMB} MB).`,
    );

    return { ok: true, pid };
  }

  function kill(pid: Pid, killedBy: KilledBy): SyscallResult<"kill"> {
    const pcb = processes.get(pid);

    if (!pcb) {
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: `No process with PID ${pid}.` },
      };
    }

    if (pcb.state === "DONE") {
      return { ok: true, data: null, outcome: "completed" };
    }

    const reason: ExitReason =
      killedBy === "oom" ? "oom" : killedBy === "deadlock" ? "deadlock" : "killed";
    const code = killedBy === "deadlock" ? EXIT_DEADLOCK : EXIT_KILLED;
    terminate(pcb, reason, code, killedBy);
    return { ok: true, data: null, outcome: "completed" };
  }

  function exit(pid: Pid, reason: ExitReason = "normal", code = 0): SyscallResult<"exit"> {
    const pcb = processes.get(pid);

    if (!pcb) {
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: `No process with PID ${pid}.` },
      };
    }

    if (pcb.state === "DONE") {
      return { ok: true, data: null, outcome: "completed" };
    }

    const killedBy: KilledBy | null =
      reason === "killed"
        ? "user"
        : reason === "oom"
          ? "oom"
          : reason === "deadlock"
            ? "deadlock"
            : null;

    terminate(pcb, reason, code, killedBy);
    return { ok: true, data: null, outcome: "completed" };
  }

  function dispatch(pid: Pid): boolean {
    return transition(pid, "RUNNING", "dispatched");
  }

  function releaseCurrent(reason: ProcessTransitionReason): boolean {
    if (currentPid === null) {
      return false;
    }

    return transition(currentPid, "READY", reason);
  }

  /**
   * Count one tick of waiting for READY and WAITING processes. This is the
   * wait-time input for F-037 and matches the mock kernel's accounting.
   */
  function accrueWaitTicks(): void {
    for (const pcb of processes.values()) {
      if (pcb.state === "READY" || pcb.state === "WAITING") {
        pcb.waitTicks += 1;
      }
    }
  }

  /**
   * Wake simulated-I/O and child waits whose completion has arrived. A woke
   * process gets a fresh burst and a clean quantum before it re-enters the
   * ready queue.
   */
  function wakeCompleted(): Pid[] {
    const currentTick = now();
    const woken: Pid[] = [];

    for (const pcb of processes.values()) {
      if (pcb.state !== "WAITING" || pcb.waitingFor === null) {
        continue;
      }

      const waitingFor = pcb.waitingFor;

      if (waitingFor.kind === "io") {
        if (waitingFor.wakeAtTick > currentTick) {
          continue;
        }
      } else if (waitingFor.kind === "child") {
        const child = processes.get(waitingFor.childPid);

        if (child !== undefined && child.state !== "DONE") {
          continue;
        }
      } else {
        continue;
      }

      pcb.waitingFor = null;
      pcb.remainingTicks = pcb.burstTicks;
      pcb.quantumUsed = 0;

      if (transition(pcb.pid, "READY", "io-complete")) {
        woken.push(pcb.pid);
        logger.info(
          "process",
          `PID ${pcb.pid} ${pcb.name} woke at tick ${currentTick} and returned to the ready queue.`,
        );
      }
    }

    return woken;
  }

  /**
   * Execute exactly one tick of the current process. The state guard is the
   * invariant that a WAITING or DONE process never runs, even if a stale
   * current PID survives into this phase (ARCHITECTURE.md §6.2).
   */
  function executeCurrent(): Pid | null {
    if (currentPid === null) {
      return null;
    }

    const pcb = processes.get(currentPid);

    if (!pcb || pcb.state !== "RUNNING") {
      logger.warn(
        "process",
        `Skipped execution of PID ${currentPid}: ${
          pcb === undefined ? "process is missing" : `state is ${pcb.state}`
        }.`,
      );
      currentPid = null;
      return null;
    }

    pcb.cpuTicks += 1;
    pcb.quantumUsed += 1;
    pcb.remainingTicks = Math.max(0, pcb.remainingTicks - 1);
    pcb.accessCounter += 1;

    if (pcb.accessCounter % pcb.memoryAccessEveryTicks === 0) {
      const pageCount = Math.max(1, Math.ceil(pcb.memoryRequestedMB / config.frameSizeMB));
      const accessIndex = pcb.accessCounter / pcb.memoryAccessEveryTicks;
      const virtualPage = (pcb.pid + accessIndex) % pageCount;

      for (const hook of memoryAccessHooks) {
        hook(pcb.pid, virtualPage);
      }
    }

    // A page fault above can end in an OOM kill of this very process.
    if (processes.get(pcb.pid)?.state === "DONE") {
      return pcb.pid;
    }

    if (pcb.remainingTicks <= 0) {
      pcb.waitingFor = {
        kind: "io",
        operation: "sleep",
        wakeAtTick: now() + pcb.idleTicks,
      };

      if (transition(pcb.pid, "WAITING", "burst-complete")) {
        logger.info(
          "process",
          `PID ${pcb.pid} ${pcb.name} finished its burst at tick ${now()}; sleeping until tick ${pcb.waitingFor.wakeAtTick}.`,
        );
      }
    }

    return pcb.pid;
  }

  /**
   * Project the ready queue into the scheduler's narrow view, preserving queue
   * order. A PID that left READY in the same tick is skipped rather than left as
   * a stale entry.
   */
  function schedulables(): SchedulableProcess[] {
    const ready: SchedulableProcess[] = [];

    for (const pid of readyQueue) {
      const pcb = processes.get(pid);

      if (pcb !== undefined && pcb.state === "READY") {
        ready.push(toSchedulable(pcb));
      }
    }

    return ready;
  }

  function reapDone(): Pid[] {
    const currentTick = now();
    const removed: Pid[] = [];

    for (const [pid, pcb] of processes) {
      if (
        pcb.state === "DONE" &&
        pcb.finishedAtTick !== null &&
        currentTick - pcb.finishedAtTick >= config.doneRetentionTicks
      ) {
        processes.delete(pid);
        removed.push(pid);
      }
    }

    return removed;
  }

  function reset(): void {
    processes.clear();
    readyQueue = [];
    currentPid = null;
    nextPid = 1;
  }

  function livePidsOfKind(kind: ProcessKind): Pid[] {
    const pids: Pid[] = [];

    for (const pcb of processes.values()) {
      if (pcb.kind === kind && pcb.state !== "DONE") {
        pids.push(pcb.pid);
      }
    }

    return pids;
  }

  function hasLiveKind(kind: ProcessKind): boolean {
    for (const pcb of processes.values()) {
      if (pcb.kind === kind && pcb.state !== "DONE") {
        return true;
      }
    }

    return false;
  }

  /**
   * Full snapshots in ascending PID order. PID allocation is monotonic and Map
   * insertion order is preserved, so iterating values is already sorted and
   * snapshot construction stays O(processes).
   */
  function snapshots(): ProcessSnapshot[] {
    const rows: ProcessSnapshot[] = [];

    for (const pcb of processes.values()) {
      rows.push(snapshotOf(pcb));
    }

    return rows;
  }

  /** Lightweight summaries in ascending PID order, same ordering guarantee. */
  function summaries(): ProcessSummary[] {
    const rows: ProcessSummary[] = [];

    for (const pcb of processes.values()) {
      rows.push(toProcessSummary(pcb));
    }

    return rows;
  }

  return {
    spawn,
    kill,
    exit,
    transition,
    dispatch,
    releaseCurrent,
    accrueWaitTicks,
    wakeCompleted,
    executeCurrent,
    reapDone,
    reset,
    get: (pid) => processes.get(pid),
    livePidsOfKind,
    hasLiveKind,
    snapshots,
    summaries,
    readyQueue: () => [...readyQueue],
    schedulables,
    currentPid: () => currentPid,
    count: () => processes.size,
    onFree: (hook) => {
      freeHooks.push(hook);
    },
    onMemoryAccess: (hook) => {
      memoryAccessHooks.push(hook);
    },
  };
}
