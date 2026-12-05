# GlassBox Web OS — Interface Contracts

| Field | Value |
|---|---|
| Document ID | GBW-IFACE-001 |
| Contract version | 1.0.0 |
| Status | Frozen for MVP implementation |
| Date | 2026-12-05 |
| Owner | Both owners (joint contract) |
| Canonical source (future) | `src/shared/contracts.ts` and `src/shared/constants.ts` |
| Related | `ARCHITECTURE.md`, `FEATURES.md`, `WORKFLOW.md`, `AGENTS.md` |
| Purpose | Define the exact types, events, APIs, constants, and invariants shared by the kernel and UI. |

---

## 1. Why this document is frozen

The kernel owner and the UI owner work in parallel. If either side invents a different event name, process state, payload, or unit, integration fails even when both sides compile individually.

This document is the contract. Until `src/shared/contracts.ts` exists, this document is authoritative. After it exists, the TypeScript file is authoritative and this document must match it exactly.

**Rules:**

1. No module may define a second version of these types.
2. Event names, payload fields, state strings, and units are part of the contract.
3. A contract change requires a dedicated PR that updates this document, `src/shared/**`, the mock kernel, and contract tests.
4. Additive changes bump the minor version (`1.0.0 → 1.1.0`). Breaking changes bump the major version (`1.x → 2.0.0`).
5. Both owners review every contract PR.

---

## 2. Conventions

| Convention | Rule |
|---|---|
| Time | Integer `tick`. One tick is one simulated time unit. Never store wall-clock time in kernel state. |
| Memory | All sizes are integer megabytes (`MB`) unless the name says otherwise. |
| IDs | `Pid`, `FrameIndex`, `VirtualPage`, and `SwapSlot` are non-negative integers. |
| States | Uppercase strings: `NEW`, `READY`, `RUNNING`, `WAITING`, `DONE`. |
| Algorithms | Uppercase strings: `ROUND_ROBIN`, `PRIORITY`, `SJF`. |
| Policies | Uppercase strings: `FIFO`, `LRU`. |
| Events | Lowercase namespace + kebab-case action: `process:state-changed`. |
| Priority | `0` is the highest priority; `9` is the lowest. Lower number wins. |
| Event order | `seq` increases monotonically across the session; ties never occur. |
| Snapshot order | `processes` sorted by PID ascending; `resources` sorted R1, R2, R3; `cpuTimeline` chronological. |
| Unit suffix | Use `MB`, `Ticks`, `Ms` in names where ambiguity is possible. |
| Read-only views | The UI receives snapshots and events as read-only data; it never mutates kernel objects. |

---

## 3. Constants

```ts
export const KERNEL_VERSION = "0.1.0";
export const CONTRACT_VERSION = "1.0.0";

export const TICK_MS_AT_1X = 500;          // 2 ticks per second at 1x
export const SPEED_MIN = 0.25;
export const SPEED_MAX = 8;
export const SPEED_DEFAULT = 1;

export const MEMORY_TOTAL_MB = 1024;
export const FRAME_SIZE_MB = 64;
export const FRAME_COUNT = 16;             // 1024 / 64
export const SWAP_TOTAL_MB = 2048;
export const SWAP_SLOT_COUNT = 32;         // 2048 / 64

export const MAX_PROCESSES = 64;
export const DEFAULT_QUANTUM_TICKS = 4;
export const EVENT_HISTORY_LIMIT = 1000;
export const CPU_TIMELINE_LIMIT = 120;
export const DONE_RETENTION_TICKS = 20;
export const FILE_IO_LATENCY_TICKS = 2;
export const DEADLOCK_FREEZE_TICKS = 3;
export const MAX_FILE_SIZE_BYTES = 65_536;

export const PRIORITY_MIN = 0;
export const PRIORITY_MAX = 9;

export const DEFAULT_SCHEDULER = "ROUND_ROBIN" as const;
export const DEFAULT_PAGE_REPLACEMENT = "FIFO" as const;

export const CHAOS = {
  memoryLeak: { growthMB: 32, intervalTicks: 5 },
  forkBomb: { childrenPerSpawn: 2, intervalTicks: 2 },
  deadlock: { resources: ["R1", "R2"] as const },
} as const;
```

**Derived facts:**

- `FRAME_COUNT × FRAME_SIZE_MB = MEMORY_TOTAL_MB`.
- `SWAP_SLOT_COUNT × FRAME_SIZE_MB = SWAP_TOTAL_MB`.
- Internal fragmentation is never negative.
- A process requesting `mb` MB uses `ceil(mb / FRAME_SIZE_MB)` pages.

---

## 4. Identifiers and unions

```ts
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

export type AppKind =
  | "terminal"
  | "notepad"
  | "calculator"
  | "files"
  | "task-manager";

export type ProcessKind =
  | AppKind
  | "memory-leak"
  | "fork-bomb"
  | "fork-bomb-child"
  | "deadlock-a"
  | "deadlock-b";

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
```

---

## 5. Process contracts

```ts
export interface ProcessSnapshot {
  pid: Pid;
  parentPid: Pid | null;
  name: string;
  kind: ProcessKind;
  state: ProcessState;
  priority: number;              // 0 = highest, 9 = lowest
  arrivalTick: Tick;
  burstTicks: number;            // current burst length
  remainingTicks: number;        // remaining CPU ticks in this burst
  quantumUsed: number;           // ticks used in the current Round Robin quantum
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
```

### 5.1 Default workload profiles

These are fixed for the MVP. They make the demo deterministic and visually active without executing real app code.

```ts
export const DEFAULT_WORKLOAD_PROFILES: Record<ProcessKind, WorkloadProfile> = {
  "task-manager":      { priority: 1, burstTicks: 3, idleTicks: 6, memoryMB: 96,  memoryAccessEveryTicks: 3 },
  "calculator":        { priority: 2, burstTicks: 3, idleTicks: 5, memoryMB: 64,  memoryAccessEveryTicks: 3 },
  "terminal":          { priority: 3, burstTicks: 4, idleTicks: 3, memoryMB: 96,  memoryAccessEveryTicks: 2 },
  "notepad":           { priority: 4, burstTicks: 6, idleTicks: 4, memoryMB: 128, memoryAccessEveryTicks: 2 },
  "files":             { priority: 5, burstTicks: 5, idleTicks: 3, memoryMB: 128, memoryAccessEveryTicks: 2 },
  "deadlock-a":        { priority: 6, burstTicks: 2, idleTicks: 1, memoryMB: 64,  memoryAccessEveryTicks: 2 },
  "deadlock-b":        { priority: 7, burstTicks: 2, idleTicks: 1, memoryMB: 64,  memoryAccessEveryTicks: 2 },
  "fork-bomb":         { priority: 8, burstTicks: 2, idleTicks: 1, memoryMB: 64,  memoryAccessEveryTicks: 4 },
  "fork-bomb-child":   { priority: 8, burstTicks: 1, idleTicks: 2, memoryMB: 32,  memoryAccessEveryTicks: 4 },
  "memory-leak":       { priority: 9, burstTicks: 2, idleTicks: 1, memoryMB: 64,  memoryAccessEveryTicks: 2 },
};
```

**Rules:**

- A process runs for `burstTicks`, then enters `WAITING` for `idleTicks` (simulated I/O).
- On wake, `remainingTicks` resets to `burstTicks` and `quantumUsed` resets to 0.
- The memory-leak process additionally requests 32 MB every 5 ticks.
- The fork-bomb parent attempts to spawn 2 children every 2 ticks until `MAX_PROCESSES`.

---

## 6. Scheduler contracts

```ts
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
```

**Behavioral contract:**

| Algorithm | `pickNext` | `shouldPreempt` |
|---|---|---|
| `ROUND_ROBIN` | First ready process in queue order | `false`; the kernel preempts when `quantumUsed >= 4` |
| `PRIORITY` | Lowest `priority`; ties by `arrivalTick`, then `pid` | `true` if a ready process has a lower numeric priority than `current` |
| `SJF` | Lowest `remainingTicks`; ties by `arrivalTick`, then `pid` | `false` (non-preemptive) |

The scheduler never mutates the ready queue. The kernel owns queue order and quantum accounting.

---

## 7. Memory contracts

```ts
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
  selectVictim(
    frames: readonly FrameSnapshot[],
    context: { tick: Tick },
  ): FrameIndex | null;
  reset(): void;
}
```

**Invariants:**

- `frames.length === FRAME_COUNT`.
- A frame is owned by at most one resident page.
- A resident page's frame points back to that page.
- A swapped page has a swap slot and no frame.
- `freeFrames + usedFrames === FRAME_COUNT`.
- `swapUsedMB / FRAME_SIZE_MB === SWAP_SLOT_COUNT - swapFreeSlots`.
- `internalFragmentationMB >= 0`.
- `externalFragmentationMB === 0`.

---

## 8. Resource and deadlock contracts

```ts
export interface ResourceSnapshot {
  id: ResourceId;
  name: string;
  capacity: number;       // 1 for all MVP resources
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
```

**Rules:**

- R1 = Printer, R2 = Scanner, R3 = Disk.
- All resources have capacity 1 in the MVP.
- `waiters` is FIFO.
- A cycle contains only processes that are `WAITING` on a resource held by another process in the cycle.
- Recovery victim priority: lowest priority (highest number), then youngest `arrivalTick`, then highest `pid`.

---

## 9. File-system contracts

```ts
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
```

**Rules:**

- Paths are absolute and start with `/`.
- `..` is rejected; `.` is normalized away.
- Maximum file size is `MAX_FILE_SIZE_BYTES`.
- Reading/writing moves the process to `WAITING` for `FILE_IO_LATENCY_TICKS`.
- Open handles are closed automatically when a process becomes `DONE`.

---

## 10. Statistics contracts

```ts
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
```

Averages use completed processes only. Live processes are labelled as live in the UI.

---

## 11. Kernel snapshot

```ts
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
  processes: ProcessSnapshot[];       // PID ascending
  scheduler: SchedulerSnapshot;
  memory: MemorySnapshot;
  resources: ResourceSnapshot[];      // R1, R2, R3
  deadlock: DeadlockSnapshot;
  filesystem: FileNodeSnapshot;
  stats: KernelStatsSnapshot;
  cpuTimeline: CpuSlice[];            // last CPU_TIMELINE_LIMIT slices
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
```

**Snapshot rules:**

- A new object is produced when kernel state changes; unchanged snapshots keep their reference.
- `processes` includes `DONE` processes for `DONE_RETENTION_TICKS`.
- `cpuTimeline` is capped at `CPU_TIMELINE_LIMIT`.
- `mode` is `KERNEL` only while a syscall is executing; otherwise `USER`.
- `activeSyscall` is non-null only during an executing syscall.

---

## 12. Syscall contracts

### 12.1 Names, arguments, and results

```ts
export interface SyscallArgsMap {
  spawn: { kind: ProcessKind; name?: string; priority?: number; memoryMB?: number; burstTicks?: number; idleTicks?: number };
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
  | { ok: true; data: SyscallData<K>; outcome: SyscallOutcome }
  | { ok: false; error: SyscallError };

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
```

### 12.2 Semantics

| Syscall | Semantics | Blocks? |
|---|---|---|
| `spawn` | Create a process using a workload profile or overrides. Parent is the caller. | No |
| `exit` | Move caller to `DONE`, free memory/resources/files. | No |
| `kill` | Kill another process. Cannot kill an already-`DONE` process. | No |
| `yield` | Move `RUNNING → READY`; scheduler picks next. | No |
| `sleep` | Move to `WAITING` for `ticks`. | Yes |
| `alloc` | Allocate additional memory; may trigger swap or OOM. | No |
| `free` | Release memory pages. | No |
| `open` | Open a text file; returns a handle. | Yes, 2 ticks |
| `read` | Read text from a handle; data is returned immediately. | Yes, 2 ticks |
| `write` | Write text to a handle; max 64 KB. | Yes, 2 ticks |
| `close` | Close a handle. | Yes, 2 ticks |
| `readdir` | List a directory. | Yes, 2 ticks |
| `stat` | Return file metadata. | Yes, 2 ticks |
| `mkdir` | Create a directory. | Yes, 2 ticks |
| `unlink` | Delete a file or empty directory. | Yes, 2 ticks |
| `requestResource` | Grant or block on a resource. | May block |
| `releaseResource` | Release a held resource and wake the first waiter. | No |
| `listProcesses` | Read-only process summaries for Terminal/Task Manager. | No |
| `getpid` | Return caller PID. | No |
| `gettime` | Return current tick. | No |
| `wait` | Wait for a child process to finish. | May block |

**Blocking result:** a syscall that blocks returns `{ ok: true, outcome: "blocked", data }` and moves the process to `WAITING`. The completion is signalled by `process:state-changed` (reason `io-complete` or `resource-granted`) and the relevant event.

**Errors never throw** for expected conditions. The UI displays the error; the kernel remains consistent.

---

## 13. Event contracts

### 13.1 Event map

```ts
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
```

### 13.2 Discriminated union

```ts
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

export type KernelEventOf<T extends KernelEventType> = Extract<
  KernelEvent,
  { type: T }
>;
```

### 13.3 Event rules

- Every event has a unique, monotonically increasing `seq`.
- Every event carries the tick during which it occurred.
- `kernel:tick` is emitted at the end of each tick and includes the count of events emitted during that tick.
- Event payloads are immutable snapshots; do not pass live kernel objects.
- The UI must tolerate unknown future event types by ignoring them (forward compatibility).
- The event history is a ring buffer of `EVENT_HISTORY_LIMIT`; the UI cannot assume it contains the entire session.

---

## 14. Observer and client APIs

```ts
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

export type SpawnResult =
  | { ok: true; pid: Pid }
  | { ok: false; error: SyscallError };

export interface KernelClient extends ObserverAPI {
  spawnApp(kind: AppKind, options?: SpawnOptions): SpawnResult;
  closeApp(pid: Pid): SyscallResult<"kill">;
  syscall<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K>;
}
```

### 14.1 Observer API rules

- `getSnapshot()` returns a cached, stable object between state changes.
- `subscribe` fires after a new snapshot is ready, not during kernel mutation.
- `subscribeEvents` fires synchronously for each event; the listener must not mutate kernel state.
- `step()` is a no-op unless paused; the UI disables it otherwise.
- `setSpeed` clamps to `SPEED_MIN..SPEED_MAX`.
- `injectChaos` returns `ok: false` with an error when the scenario cannot start (for example, resources busy).
- `reset()` clears state and emits `kernel:reset` followed by `kernel:booted`.

### 14.2 KernelClient rules

- `spawnApp` is the host action used by the desktop shell; it is not an app syscall.
- Apps use `syscall(pid, name, args)`.
- `closeApp` is a convenience wrapper for `syscall(pid, "kill", { pid })` from the host; it still validates.
- The client never exposes mutable kernel objects.

---

## 15. Configuration contracts

```ts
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
```

`createKernel(overrides?: Partial<KernelConfig>): KernelFacade` validates:

- memory is divisible by frame size,
- swap is divisible by frame size,
- `maxProcesses > 0`,
- `defaultQuantumTicks > 0`,
- priorities are within `PRIORITY_MIN..PRIORITY_MAX`.

Invalid configuration throws at creation time (developer error), not during a tick.

---

## 16. Invariants

These are tested after every tick and in every scenario test:

1. `scheduler.currentPid` is `null` or refers to a `RUNNING` process.
2. At most one process is `RUNNING`.
3. Every `pid` in `readyQueue` is `READY` and appears once.
4. A `DONE` process has no frames, swap slots, open files, or held resources.
5. Every resident page maps to exactly one frame, owned by the same PID.
6. Every frame is owned by at most one page.
7. `freeFrames + usedFrames === FRAME_COUNT`.
8. `swapUsedMB + swapFreeSlots × FRAME_SIZE_MB === SWAP_TOTAL_MB`.
9. `tick` and `seq` are monotonic.
10. `cpuTimeline.length <= CPU_TIMELINE_LIMIT` and ticks are strictly increasing.
11. `resources` always contains R1, R2, R3 exactly once.
12. A deadlock cycle contains only `WAITING` processes and resources held within the cycle.
13. `internalFragmentationMB >= 0`.
14. The sum of process requested MB cannot exceed allocated pages × frame size plus pending requests.

---

## 17. Contract test checklist

A contract PR is complete only when:

- [ ] `src/shared/contracts.ts` compiles with `strict: true`.
- [ ] The mock kernel and real kernel both satisfy `ObserverAPI`/`KernelClient`.
- [ ] Every event type is emitted at least once by the scenario suite.
- [ ] Event payloads contain no `undefined` required fields.
- [ ] Snapshot fields are populated for a booted system.
- [ ] `getEvents(limit)` returns the newest events in chronological order.
- [ ] A listener can unsubscribe without affecting other listeners.
- [ ] `reset()` returns the kernel to the same initial snapshot as a fresh boot (except `seq`).
- [ ] Contract version is unchanged for a refactor and bumped for a shape change.
- [ ] This document and `src/shared/**` match.

---

## 18. Examples

### 18.1 Event example

```json
{
  "seq": 142,
  "tick": 121,
  "type": "memory:page-fault",
  "payload": {
    "pid": 4,
    "virtualPage": 1,
    "frame": 7,
    "evicted": { "pid": 7, "virtualPage": 0, "frame": 7 }
  }
}
```

### 18.2 Snapshot excerpt

```json
{
  "paused": false,
  "speed": 1,
  "kernel": {
    "version": "0.1.0",
    "contractVersion": "1.0.0",
    "booted": true,
    "tick": 121,
    "mode": "USER",
    "activeSyscall": null,
    "scheduler": {
      "algorithm": "ROUND_ROBIN",
      "quantumTicks": 4,
      "readyQueue": [3, 5, 7],
      "currentPid": 4
    },
    "memory": {
      "totalMB": 1024,
      "frameSizeMB": 64,
      "freeFrames": 1,
      "usedFrames": 15,
      "policy": "FIFO",
      "pageFaults": 12,
      "swapsOut": 9,
      "swapsIn": 3,
      "internalFragmentationMB": 160,
      "externalFragmentationMB": 0
    },
    "deadlock": {
      "detected": false,
      "cycle": [],
      "resources": [],
      "detectedAtTick": null,
      "freezeUntilTick": null,
      "victimPid": null,
      "recoveredAtTick": null
    },
    "lastEventSeq": 142
  }
}
```

### 18.3 Syscall result example

```json
{
  "ok": false,
  "error": {
    "code": "OUT_OF_MEMORY",
    "message": "Not enough memory after swap; OOM victim killed",
    "details": { "requestedMB": 200, "victimPid": 7 }
  }
}
```

---

## 19. Change-control checklist

Before changing a contract:

1. Open a `contract/<short-name>` branch.
2. Update this document **and** `src/shared/**` in the same PR.
3. Update the mock kernel and fixtures.
4. Update contract tests and any affected scenario tests.
5. Notify the other owner in your outbox with the request ID and PR link.
6. Merge only after both owners review and CI passes.
7. Record the decision in `DECISIONS.md` if it changes architecture, scope, or a public behavior.

**Never** rename an event, change a state string, change a unit, or remove a field silently. That is a breaking change.
