/**
 * Shared contract types — INTERFACES.md §4–§15.
 *
 * This file is the canonical source of the kernel/UI contract. It is pure
 * TypeScript and must not import React, the DOM, or any implementation module.
 *
 * A shape change here is a contract change: update INTERFACES.md in the same
 * PR, bump the contract version, and get review from both owners.
 */

import {
  CONTRACT_VERSION,
  CPU_TIMELINE_LIMIT,
  DEADLOCK_FREEZE_TICKS,
  DEFAULT_PAGE_REPLACEMENT,
  DEFAULT_QUANTUM_TICKS,
  DEFAULT_SCHEDULER,
  DONE_RETENTION_TICKS,
  EVENT_HISTORY_LIMIT,
  FILE_IO_LATENCY_TICKS,
  FRAME_SIZE_MB,
  KERNEL_VERSION,
  MAX_PROCESSES,
  MEMORY_TOTAL_MB,
  SWAP_TOTAL_MB,
  TICK_MS_AT_1X,
} from "./constants";

// ---------------------------------------------------------------------------
// §4 Identifiers and unions
// ---------------------------------------------------------------------------

export type Tick = number;
export type Pid = number;
export type FrameIndex = number;
export type VirtualPage = number;
export type SwapSlot = number;
export type FileHandle = number;

export type ProcessState = "NEW" | "READY" | "RUNNING" | "WAITING" | "DONE";

export type SchedulerAlgorithm = "ROUND_ROBIN" | "PRIORITY" | "SJF";
export type PageReplacementPolicy = "FIFO" | "LRU";
export type ExecutionMode = "USER" | "KERNEL";

export type AppKind = "terminal" | "notepad" | "calculator" | "files" | "task-manager";

export type ProcessKind =
  AppKind | "memory-leak" | "fork-bomb" | "fork-bomb-child" | "deadlock-a" | "deadlock-b";

export type ResourceId = "R1" | "R2" | "R3";

export type ChaosKind = "memory-leak" | "fork-bomb" | "force-deadlock";

export type ExitReason = "normal" | "killed" | "oom" | "deadlock" | "error";

export type KilledBy = "user" | "oom" | "deadlock" | "system";

export type ProcessTransitionReason =
  | "admitted"
  | "dispatched"
  | "quantum-expired"
  | "higher-priority"
  | "scheduler-switch"
  | "yield"
  | "burst-complete"
  | "io-complete"
  | "resource-granted"
  | "resource-blocked"
  | "killed"
  | "oom"
  | "deadlock"
  | "exited"
  | "reset";

export type WaitReason =
  | {
      kind: "io";
      operation: "read" | "write" | "open" | "close" | "sleep";
      wakeAtTick: Tick;
      path?: string;
    }
  | {
      kind: "resource";
      resourceId: ResourceId;
      holderPid: Pid | null;
      queuePosition: number;
    }
  | {
      kind: "child";
      childPid: Pid;
      wakeAtTick?: Tick;
    }
  | {
      kind: "deadlock";
      cycle: Pid[];
    };

// ---------------------------------------------------------------------------
// §5 Process contracts
// ---------------------------------------------------------------------------

export interface ProcessSnapshot {
  pid: Pid;
  parentPid: Pid | null;
  name: string;
  kind: ProcessKind;
  state: ProcessState;
  priority: number; // 0 = highest, 9 = lowest
  arrivalTick: Tick;
  burstTicks: number; // current burst length
  remainingTicks: number; // remaining CPU ticks in this burst
  quantumUsed: number; // ticks used in the current Round Robin quantum
  memoryRequestedMB: number;
  residentPages: number;
  swappedPages: number;
  cpuTicks: number;
  waitTicks: number;
  heldResources: ResourceId[];
  waitingFor: WaitReason | null;
  openFileCount: number;
  exitReason: ExitReason | null;
  exitCode: number | null;
  finishedAtTick: Tick | null;
  lastTransitionTick: Tick;
}

export interface ProcessSummary {
  pid: Pid;
  name: string;
  state: ProcessState;
  priority: number;
  memoryRequestedMB: number;
  cpuTicks: number;
  heldResources: ResourceId[];
  waitingFor: WaitReason | null;
}

export interface WorkloadProfile {
  priority: number;
  burstTicks: number;
  idleTicks: number;
  memoryMB: number;
  memoryAccessEveryTicks: number;
}

/**
 * §5.1 Default workload profiles.
 *
 * Fixed for the MVP so the demo is deterministic: each process runs for
 * `burstTicks`, waits `idleTicks` for simulated I/O, then wakes with a fresh
 * burst.
 */
export const DEFAULT_WORKLOAD_PROFILES: Record<ProcessKind, WorkloadProfile> = {
  "task-manager": {
    priority: 1,
    burstTicks: 3,
    idleTicks: 6,
    memoryMB: 96,
    memoryAccessEveryTicks: 3,
  },
  calculator: {
    priority: 2,
    burstTicks: 3,
    idleTicks: 5,
    memoryMB: 64,
    memoryAccessEveryTicks: 3,
  },
  terminal: {
    priority: 3,
    burstTicks: 4,
    idleTicks: 3,
    memoryMB: 96,
    memoryAccessEveryTicks: 2,
  },
  notepad: {
    priority: 4,
    burstTicks: 6,
    idleTicks: 4,
    memoryMB: 128,
    memoryAccessEveryTicks: 2,
  },
  files: {
    priority: 5,
    burstTicks: 5,
    idleTicks: 3,
    memoryMB: 128,
    memoryAccessEveryTicks: 2,
  },
  "deadlock-a": {
    priority: 6,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 2,
  },
  "deadlock-b": {
    priority: 7,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 2,
  },
  "fork-bomb": {
    priority: 8,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 4,
  },
  "fork-bomb-child": {
    priority: 8,
    burstTicks: 1,
    idleTicks: 2,
    memoryMB: 32,
    memoryAccessEveryTicks: 4,
  },
  "memory-leak": {
    priority: 9,
    burstTicks: 2,
    idleTicks: 1,
    memoryMB: 64,
    memoryAccessEveryTicks: 2,
  },
};

// ---------------------------------------------------------------------------
// §6 Scheduler contracts
// ---------------------------------------------------------------------------

export interface SchedulableProcess {
  pid: Pid;
  state: ProcessState;
  priority: number;
  remainingTicks: number;
  arrivalTick: Tick;
}

export interface SchedulerContext {
  tick: Tick;
  quantumTicks: number;
}

export interface Scheduler {
  readonly algorithm: SchedulerAlgorithm;
  pickNext(
    ready: readonly SchedulableProcess[],
    context: SchedulerContext,
  ): SchedulableProcess | null;
  shouldPreempt(
    current: SchedulableProcess,
    ready: readonly SchedulableProcess[],
    context: SchedulerContext,
  ): boolean;
  reset(): void;
}

// ---------------------------------------------------------------------------
// §7 Memory contracts
// ---------------------------------------------------------------------------

export interface FrameSnapshot {
  index: FrameIndex;
  ownerPid: Pid | null;
  virtualPage: VirtualPage | null;
  loadTick: Tick | null;
  lastAccessTick: Tick | null;
}

export interface PageSnapshot {
  virtualPage: VirtualPage;
  state: "RESIDENT" | "SWAPPED";
  frame: FrameIndex | null;
  swapSlot: SwapSlot | null;
  loadTick: Tick | null;
  lastAccessTick: Tick | null;
  dirty: boolean;
}

export interface MemorySnapshot {
  totalMB: number;
  frameSizeMB: number;
  frames: FrameSnapshot[];
  freeFrames: number;
  usedFrames: number;
  swapTotalMB: number;
  swapUsedMB: number;
  swapFreeSlots: number;
  policy: PageReplacementPolicy;
  pageFaults: number;
  swapsOut: number;
  swapsIn: number;
  internalFragmentationMB: number;
  externalFragmentationMB: number; // always 0 with paging
}

export interface PageReplacementPolicyImpl {
  readonly policy: PageReplacementPolicy;
  selectVictim(frames: readonly FrameSnapshot[], context: { tick: Tick }): FrameIndex | null;
  reset(): void;
}

// ---------------------------------------------------------------------------
// §8 Resource and deadlock contracts
// ---------------------------------------------------------------------------

export interface ResourceSnapshot {
  id: ResourceId;
  name: string;
  capacity: number; // 1 for all MVP resources
  holders: Pid[];
  waiters: Pid[];
}

export interface DeadlockSnapshot {
  detected: boolean;
  cycle: Pid[];
  resources: ResourceId[];
  detectedAtTick: Tick | null;
  freezeUntilTick: Tick | null;
  victimPid: Pid | null;
  recoveredAtTick: Tick | null;
}

// ---------------------------------------------------------------------------
// §9 File-system contracts
// ---------------------------------------------------------------------------

export type FileEntryType = "file" | "directory";

export interface FileEntry {
  name: string;
  path: string;
  type: FileEntryType;
  sizeBytes: number;
  modifiedAtTick: Tick;
}

export interface FileNodeSnapshot extends FileEntry {
  children?: FileNodeSnapshot[];
}

// ---------------------------------------------------------------------------
// §10 Statistics contracts
// ---------------------------------------------------------------------------

export interface KernelStatsSnapshot {
  processesCreated: number;
  processesCompleted: number;
  contextSwitches: number;
  cpuBusyTicks: number;
  cpuIdleTicks: number;
  pageFaults: number;
  swapsOut: number;
  swapsIn: number;
  oomKills: number;
  deadlocksDetected: number;
  deadlocksRecovered: number;
  averageWaitTicks: number;
  averageTurnaroundTicks: number;
}

// ---------------------------------------------------------------------------
// §11 Kernel snapshot
// ---------------------------------------------------------------------------

export interface CpuSlice {
  tick: Tick;
  pid: Pid | null; // null = idle
}

export interface ActiveSyscallSnapshot {
  pid: Pid;
  name: SyscallName;
  startedTick: Tick;
}

export interface KernelSnapshot {
  version: string;
  contractVersion: string;
  booted: boolean;
  tick: Tick;
  mode: ExecutionMode;
  activeSyscall: ActiveSyscallSnapshot | null;
  processes: ProcessSnapshot[]; // PID ascending
  scheduler: SchedulerSnapshot;
  memory: MemorySnapshot;
  resources: ResourceSnapshot[]; // R1, R2, R3
  deadlock: DeadlockSnapshot;
  filesystem: FileNodeSnapshot;
  stats: KernelStatsSnapshot;
  cpuTimeline: CpuSlice[]; // last CPU_TIMELINE_LIMIT slices
  lastEventSeq: number;
}

export interface SchedulerSnapshot {
  algorithm: SchedulerAlgorithm;
  quantumTicks: number;
  readyQueue: Pid[];
  currentPid: Pid | null;
}

export interface RuntimeSnapshot {
  paused: boolean;
  speed: number;
  kernel: KernelSnapshot;
}

// ---------------------------------------------------------------------------
// §12 Syscall contracts
// ---------------------------------------------------------------------------

export interface SyscallArgsMap {
  spawn: {
    kind: ProcessKind;
    name?: string;
    priority?: number;
    memoryMB?: number;
    burstTicks?: number;
    idleTicks?: number;
  };
  exit: { code?: number };
  kill: { pid: Pid };
  yield: {};
  sleep: { ticks: number };
  alloc: { mb: number };
  free: { mb: number };
  open: { path: string; mode: "r" | "w" | "rw" };
  read: { handle: FileHandle; bytes?: number };
  write: { handle: FileHandle; data: string };
  close: { handle: FileHandle };
  readdir: { path: string };
  stat: { path: string };
  mkdir: { path: string };
  unlink: { path: string };
  requestResource: { resourceId: ResourceId };
  releaseResource: { resourceId: ResourceId };
  listProcesses: {};
  getpid: {};
  gettime: {};
  wait: { pid: Pid };
}

export interface SyscallDataMap {
  spawn: { pid: Pid };
  exit: null;
  kill: null;
  yield: null;
  sleep: null;
  alloc: { allocatedMB: number; frames: FrameIndex[]; internalFragmentationMB: number };
  free: { freedMB: number; frames: FrameIndex[] };
  open: { handle: FileHandle };
  read: { data: string; bytes: number };
  write: { bytesWritten: number };
  close: null;
  readdir: { entries: FileEntry[] };
  stat: { entry: FileEntry };
  mkdir: { path: string };
  unlink: { path: string };
  requestResource: { granted: boolean; waiting: boolean };
  releaseResource: { released: boolean };
  listProcesses: { processes: ProcessSummary[] };
  getpid: { pid: Pid };
  gettime: { tick: Tick };
  wait: { childPid: Pid; state: ProcessState };
}

export type SyscallName = keyof SyscallArgsMap;
export type SyscallArgs<K extends SyscallName> = SyscallArgsMap[K];
export type SyscallData<K extends SyscallName> = SyscallDataMap[K];

export type SyscallOutcome = "completed" | "blocked";

export type SyscallResult<K extends SyscallName = SyscallName> =
  { ok: true; data: SyscallData<K>; outcome: SyscallOutcome } | { ok: false; error: SyscallError };

export type SyscallErrorCode =
  | "INVALID_ARGUMENT"
  | "NOT_FOUND"
  | "PROCESS_LIMIT"
  | "OUT_OF_MEMORY"
  | "RESOURCE_BUSY"
  | "IO_ERROR"
  | "INVALID_STATE"
  | "PERMISSION_DENIED"
  | "NOT_IMPLEMENTED";

export interface SyscallError {
  code: SyscallErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// §13 Event contracts
// ---------------------------------------------------------------------------

export interface KernelEventMap {
  "kernel:booted": {
    version: string;
    contractVersion: string;
  };
  "kernel:reset": {
    reason: "user" | "test";
  };
  "kernel:tick": {
    tick: Tick;
    runningPid: Pid | null;
    eventCount: number;
  };
  "kernel:mode-changed": {
    mode: ExecutionMode;
    pid: Pid | null;
    syscall: SyscallName | null;
  };
  "kernel:log": {
    level: "info" | "warn" | "error";
    source: string;
    message: string;
  };

  "process:created": {
    process: ProcessSnapshot;
  };
  "process:state-changed": {
    pid: Pid;
    from: ProcessState;
    to: ProcessState;
    reason: ProcessTransitionReason;
  };
  "process:dispatched": {
    pid: Pid;
    algorithm: SchedulerAlgorithm;
    quantumTicks: number;
  };
  "process:preempted": {
    pid: Pid;
    reason: "quantum" | "higher-priority" | "scheduler-switch" | "yield";
  };
  "process:exited": {
    pid: Pid;
    exitCode: number;
    cpuTicks: number;
    turnaroundTicks: number;
  };
  "process:killed": {
    pid: Pid;
    killedBy: KilledBy;
    exitCode: number;
  };

  "scheduler:changed": {
    from: SchedulerAlgorithm;
    to: SchedulerAlgorithm;
  };

  "memory:allocated": {
    pid: Pid;
    requestedMB: number;
    allocatedMB: number;
    frames: FrameIndex[];
    internalFragmentationMB: number;
  };
  "memory:freed": {
    pid: Pid;
    freedMB: number;
    frames: FrameIndex[];
  };
  "memory:page-fault": {
    pid: Pid;
    virtualPage: VirtualPage;
    frame: FrameIndex;
    evicted: { pid: Pid; virtualPage: VirtualPage; frame: FrameIndex } | null;
  };
  "memory:page-swapped-out": {
    pid: Pid;
    virtualPage: VirtualPage;
    frame: FrameIndex;
    swapSlot: SwapSlot;
    policy: PageReplacementPolicy;
  };
  "memory:page-swapped-in": {
    pid: Pid;
    virtualPage: VirtualPage;
    frame: FrameIndex;
    swapSlot: SwapSlot;
  };
  "memory:oom": {
    requesterPid: Pid;
    victimPid: Pid | null;
    neededMB: number;
    freeMB: number;
    swapFreeMB: number;
  };
  "memory:policy-changed": {
    from: PageReplacementPolicy;
    to: PageReplacementPolicy;
  };

  "resource:requested": {
    pid: Pid;
    resourceId: ResourceId;
    granted: boolean;
    waiting: boolean;
  };
  "resource:granted": {
    pid: Pid;
    resourceId: ResourceId;
  };
  "resource:released": {
    pid: Pid;
    resourceId: ResourceId;
  };

  "deadlock:detected": {
    cycle: Pid[];
    resources: ResourceId[];
    freezeUntilTick: Tick;
  };
  "deadlock:recovered": {
    victimPid: Pid;
    releasedResources: ResourceId[];
    cycle: Pid[];
  };

  "syscall:entered": {
    pid: Pid;
    name: SyscallName;
    args: Record<string, unknown>;
  };
  "syscall:exited": {
    pid: Pid;
    name: SyscallName;
    result: "ok" | "blocked" | "error";
    errorCode: SyscallErrorCode | null;
  };

  "fs:file-created": { pid: Pid; path: string };
  "fs:file-written": { pid: Pid; path: string; bytes: number };
  "fs:file-deleted": { pid: Pid; path: string };
  "fs:directory-created": { pid: Pid; path: string };

  "chaos:injected": {
    kind: ChaosKind;
    details: string;
  };
}

export interface KernelEventBase {
  seq: number;
  tick: Tick;
}

export type KernelEventType = keyof KernelEventMap;

export type KernelEvent = {
  [K in KernelEventType]: KernelEventBase & {
    type: K;
    payload: KernelEventMap[K];
  };
}[KernelEventType];

export type KernelEventOf<T extends KernelEventType> = Extract<KernelEvent, { type: T }>;

// ---------------------------------------------------------------------------
// §14 Observer and client APIs
// ---------------------------------------------------------------------------

export type Unsubscribe = () => void;

export interface ActionResult {
  ok: boolean;
  error?: SyscallError;
}

export interface ObserverAPI {
  getSnapshot(): RuntimeSnapshot;
  getEvents(limit?: number): readonly KernelEvent[];

  subscribe(listener: () => void): Unsubscribe;
  subscribeEvents(listener: (event: KernelEvent) => void): Unsubscribe;

  pause(): void;
  resume(): void;
  step(): void;
  setSpeed(speed: number): void;

  setScheduler(algorithm: SchedulerAlgorithm): void;
  setPageReplacement(policy: PageReplacementPolicy): void;

  injectChaos(kind: ChaosKind): ActionResult;
  reset(): void;
}

export interface SpawnOptions {
  name?: string;
  priority?: number;
  memoryMB?: number;
  burstTicks?: number;
  idleTicks?: number;
  parentPid?: Pid | null;
}

export type SpawnResult = { ok: true; pid: Pid } | { ok: false; error: SyscallError };

export interface KernelClient extends ObserverAPI {
  spawnApp(kind: AppKind, options?: SpawnOptions): SpawnResult;
  closeApp(pid: Pid): SyscallResult<"kill">;
  syscall<K extends SyscallName>(pid: Pid, name: K, args: SyscallArgs<K>): SyscallResult<K>;
}

// ---------------------------------------------------------------------------
// §15 Configuration contracts
// ---------------------------------------------------------------------------

export interface KernelConfig {
  version: string;
  contractVersion: string;
  seed: number;
  tickMsAt1x: number;
  memoryTotalMB: number;
  frameSizeMB: number;
  swapTotalMB: number;
  maxProcesses: number;
  defaultQuantumTicks: number;
  eventHistoryLimit: number;
  cpuTimelineLimit: number;
  doneRetentionTicks: number;
  fileIoLatencyTicks: number;
  deadlockFreezeTicks: number;
  defaultScheduler: SchedulerAlgorithm;
  defaultPageReplacement: PageReplacementPolicy;
  initialApps: AppKind[];
}

export const DEFAULT_KERNEL_CONFIG: KernelConfig = {
  version: KERNEL_VERSION,
  contractVersion: CONTRACT_VERSION,
  seed: 1,
  tickMsAt1x: TICK_MS_AT_1X,
  memoryTotalMB: MEMORY_TOTAL_MB,
  frameSizeMB: FRAME_SIZE_MB,
  swapTotalMB: SWAP_TOTAL_MB,
  maxProcesses: MAX_PROCESSES,
  defaultQuantumTicks: DEFAULT_QUANTUM_TICKS,
  eventHistoryLimit: EVENT_HISTORY_LIMIT,
  cpuTimelineLimit: CPU_TIMELINE_LIMIT,
  doneRetentionTicks: DONE_RETENTION_TICKS,
  fileIoLatencyTicks: FILE_IO_LATENCY_TICKS,
  deadlockFreezeTicks: DEADLOCK_FREEZE_TICKS,
  defaultScheduler: DEFAULT_SCHEDULER,
  defaultPageReplacement: DEFAULT_PAGE_REPLACEMENT,
  initialApps: [],
};
