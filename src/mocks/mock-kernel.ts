/**
 * Mock kernel — U-003 and F-096.
 *
 * A deterministic, contract-compliant implementation of `ObserverAPI` and
 * `KernelClient` for UI development before the real kernel is complete. It
 * imports only `src/shared/**`; no React, DOM, kernel, runtime, or UI code.
 *
 * The mock is a small simulation, not a canned player: `spawnApp`, `syscall`,
 * `tick`, scheduler switches, memory pressure, fork bombs, and the forced
 * deadlock all produce state and events through the same shapes documented in
 * `INTERFACES.md`. That keeps the UI honest and lets the mock pass the same
 * observer/contract tests as the real kernel.
 */

import {
  CHAOS,
  MAX_FILE_SIZE_BYTES,
  PRIORITY_MAX,
  PRIORITY_MIN,
  SPEED_DEFAULT,
  SPEED_MAX,
  SPEED_MIN,
} from "../shared/constants";
import {
  DEFAULT_KERNEL_CONFIG,
  DEFAULT_WORKLOAD_PROFILES,
  type ActionResult,
  type AppKind,
  type ChaosKind,
  type CpuSlice,
  type DeadlockSnapshot,
  type ExitReason,
  type FileEntry,
  type FileEntryType,
  type FileHandle,
  type FileNodeSnapshot,
  type FrameIndex,
  type FrameSnapshot,
  type KilledBy,
  type KernelClient,
  type KernelConfig,
  type KernelEvent,
  type KernelEventMap,
  type KernelEventType,
  type KernelSnapshot,
  type KernelStatsSnapshot,
  type MemorySnapshot,
  type PageReplacementPolicy,
  type Pid,
  type ProcessKind,
  type ProcessSnapshot,
  type ProcessState,
  type ProcessSummary,
  type ResourceId,
  type RuntimeSnapshot,
  type SchedulerAlgorithm,
  type SpawnOptions,
  type SpawnResult,
  type SyscallArgs,
  type SyscallData,
  type SyscallError,
  type SyscallErrorCode,
  type SyscallName,
  type SyscallResult,
  type Tick,
  type Unsubscribe,
  type VirtualPage,
  type WaitReason,
} from "../shared/contracts";

export interface MockKernel extends KernelClient {
  boot(): void;
  tick(): void;
  reset(reason?: "user" | "test"): void;
  readonly paused: boolean;
  readonly speed: number;
}

export interface MockKernelOptions {
  config?: Partial<KernelConfig>;
  /** Boot immediately after construction. Defaults to false. */
  boot?: boolean;
}

interface MockPage {
  virtualPage: VirtualPage;
  state: "RESIDENT" | "SWAPPED";
  frame: FrameIndex | null;
  swapSlot: number | null;
  loadTick: Tick | null;
  lastAccessTick: Tick | null;
  dirty: boolean;
}

interface MockProcess {
  pid: Pid;
  parentPid: Pid | null;
  name: string;
  kind: ProcessKind;
  state: ProcessState;
  priority: number;
  arrivalTick: Tick;
  burstTicks: number;
  remainingTicks: number;
  quantumUsed: number;
  memoryRequestedMB: number;
  cpuTicks: number;
  waitTicks: number;
  heldResources: ResourceId[];
  waitingFor: WaitReason | null;
  openFileCount: number;
  exitReason: ExitReason | null;
  exitCode: number | null;
  finishedAtTick: Tick | null;
  lastTransitionTick: Tick;
  pages: MockPage[];
  accessCounter: number;
  memoryAccessEveryTicks: number;
  idleTicks: number;
}

interface MockSwapSlot {
  pid: Pid;
  virtualPage: VirtualPage;
  loadTick: Tick;
}

interface MockFile {
  path: string;
  type: FileEntryType;
  content: string;
  modifiedAtTick: Tick;
}

interface MockHandle {
  handle: FileHandle;
  pid: Pid;
  path: string;
  mode: "r" | "w" | "rw";
}

interface MockResource {
  id: ResourceId;
  name: string;
  holders: Pid[];
  waiters: Pid[];
}

interface Eviction {
  frame: FrameIndex;
  pid: Pid;
  virtualPage: VirtualPage;
}

interface AllocationResult {
  ok: true;
  frames: FrameIndex[];
  allocatedMB: number;
  internalFragmentationMB: number;
}

interface AllocationFailure {
  ok: false;
  error: SyscallError;
}

type GrowResult = AllocationResult | AllocationFailure;
type AnySyscallArgs = {
  [K in SyscallName]: SyscallArgs<K>;
}[SyscallName];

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

const RESOURCE_NAMES: Record<ResourceId, string> = {
  R1: "Printer",
  R2: "Scanner",
  R3: "Disk",
};

const RESOURCE_IDS: readonly ResourceId[] = ["R1", "R2", "R3"];

const PROCESS_NAMES: Record<ProcessKind, string> = {
  terminal: "Terminal",
  notepad: "Notepad",
  calculator: "Calculator",
  files: "File Explorer",
  "task-manager": "Task Manager",
  "memory-leak": "Memory Leak",
  "fork-bomb": "Fork Bomb",
  "fork-bomb-child": "Fork Child",
  "deadlock-a": "Deadlock A",
  "deadlock-b": "Deadlock B",
};

const SEED_FILES: readonly { path: string; content: string }[] = [
  {
    path: "/home/readme.txt",
    content:
      "Welcome to GlassBox Web OS.\n\nThe X-Ray panel shows the simulated kernel: processes, frames, swaps, resources, and scheduler decisions. Open an app from the desktop to add work.\n",
  },
  {
    path: "/home/notes/os-notes.txt",
    content:
      "Process states\n\nNEW -> READY -> RUNNING -> WAITING -> READY, or DONE. Only one process runs at a time. The scheduler picks the next READY process and the kernel accounts for every simulated tick.\n",
  },
  {
    path: "/home/notes/scheduling.txt",
    content:
      "Round Robin uses a four-tick quantum. Priority runs the lowest numeric priority first. SJF runs the shortest remaining burst first. Switching policy is a live kernel decision and appears in the event log.\n",
  },
];

export function createMockKernel(options: MockKernelOptions = {}): MockKernel {
  const config: KernelConfig = {
    ...DEFAULT_KERNEL_CONFIG,
    ...(options.config ?? {}),
  };
  const frameCount = Math.max(1, Math.floor(config.memoryTotalMB / config.frameSizeMB));
  const swapSlotCount = Math.max(
    1,
    Math.floor(config.swapTotalMB / config.frameSizeMB),
  );

  const processes = new Map<Pid, MockProcess>();
  const snapshotListeners = new Set<() => void>();
  const eventListeners = new Set<(event: KernelEvent) => void>();
  const handles = new Map<FileHandle, MockHandle>();

  let booted = false;
  let tick = 0;
  let seq = 0;
  let tickEventCount = 0;
  let nextPid = 1;
  let nextHandle = 1;
  let paused = false;
  let speed = SPEED_DEFAULT;
  let mode: "USER" | "KERNEL" = "USER";
  let activeSyscall: { pid: Pid; name: SyscallName; startedTick: Tick } | null = null;
  let scheduler: SchedulerAlgorithm = config.defaultScheduler;
  let pagePolicy: PageReplacementPolicy = config.defaultPageReplacement;
  let currentPid: Pid | null = null;
  let readyQueue: Pid[] = [];
  let frames: FrameSnapshot[] = createFreeFrames();
  let swapSlots: (MockSwapSlot | null)[] = createSwapSlots();
  let resources: MockResource[] = createResources();
  let deadlock: DeadlockSnapshot = createEmptyDeadlock();
  let stats: KernelStatsSnapshot = { ...ZERO_STATS };
  let cpuTimeline: CpuSlice[] = [];
  let events: KernelEvent[] = [];
  let files = new Map<string, MockFile>();
  let waitTotalTicks = 0;
  let turnaroundTotalTicks = 0;
  let snapshot: RuntimeSnapshot;

  function createFreeFrames(): FrameSnapshot[] {
    return Array.from({ length: frameCount }, (_, index) => ({
      index,
      ownerPid: null,
      virtualPage: null,
      loadTick: null,
      lastAccessTick: null,
    }));
  }

  function createSwapSlots(): (MockSwapSlot | null)[] {
    return Array.from({ length: swapSlotCount }, () => null);
  }

  function createResources(): MockResource[] {
    return RESOURCE_IDS.map((id) => ({
      id,
      name: RESOURCE_NAMES[id],
      holders: [],
      waiters: [],
    }));
  }

  function createEmptyDeadlock(): DeadlockSnapshot {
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

  function emit<K extends KernelEventType>(
    type: K,
    payload: KernelEventMap[K],
  ): void {
    seq += 1;
    const event = { seq, tick, type, payload } as KernelEvent;
    events.push(event);

    if (events.length > config.eventHistoryLimit) {
      events.shift();
    }

    tickEventCount += 1;

    for (const listener of [...eventListeners]) {
      listener(event);
    }
  }

  function log(
    level: "info" | "warn" | "error",
    source: string,
    message: string,
  ): void {
    emit("kernel:log", { level, source, message });
  }

  function cloneWaitReason(reason: WaitReason): WaitReason {
    switch (reason.kind) {
      case "io":
        return { ...reason };
      case "resource":
        return { ...reason };
      case "child":
        return { ...reason };
      case "deadlock":
        return { ...reason, cycle: [...reason.cycle] };
    }
  }

  function toProcessSnapshot(process: MockProcess): ProcessSnapshot {
    return {
      pid: process.pid,
      parentPid: process.parentPid,
      name: process.name,
      kind: process.kind,
      state: process.state,
      priority: process.priority,
      arrivalTick: process.arrivalTick,
      burstTicks: process.burstTicks,
      remainingTicks: process.remainingTicks,
      quantumUsed: process.quantumUsed,
      memoryRequestedMB: process.memoryRequestedMB,
      residentPages: process.pages.filter((page) => page.state === "RESIDENT")
        .length,
      swappedPages: process.pages.filter((page) => page.state === "SWAPPED")
        .length,
      cpuTicks: process.cpuTicks,
      waitTicks: process.waitTicks,
      heldResources: [...process.heldResources],
      waitingFor:
        process.waitingFor === null ? null : cloneWaitReason(process.waitingFor),
      openFileCount: process.openFileCount,
      exitReason: process.exitReason,
      exitCode: process.exitCode,
      finishedAtTick: process.finishedAtTick,
      lastTransitionTick: process.lastTransitionTick,
    };
  }

  function toProcessSummary(process: MockProcess): ProcessSummary {
    return {
      pid: process.pid,
      name: process.name,
      state: process.state,
      priority: process.priority,
      memoryRequestedMB: process.memoryRequestedMB,
      cpuTicks: process.cpuTicks,
      heldResources: [...process.heldResources],
      waitingFor:
        process.waitingFor === null ? null : cloneWaitReason(process.waitingFor),
    };
  }

  function usedFrames(): number {
    return frames.filter((frame) => frame.ownerPid !== null).length;
  }

  function usedSwapSlots(): number {
    return swapSlots.filter((slot) => slot !== null).length;
  }

  function internalFragmentationMB(): number {
    let total = 0;

    for (const process of processes.values()) {
      if (process.pages.length === 0) {
        continue;
      }

      total +=
        process.pages.length * config.frameSizeMB - process.memoryRequestedMB;
    }

    return Math.max(0, total);
  }

  function buildMemorySnapshot(): MemorySnapshot {
    const used = usedFrames();
    const swapSlotsUsed = usedSwapSlots();

    return {
      totalMB: config.memoryTotalMB,
      frameSizeMB: config.frameSizeMB,
      frames: frames.map((frame) => ({ ...frame })),
      freeFrames: frameCount - used,
      usedFrames: used,
      swapTotalMB: config.swapTotalMB,
      swapUsedMB: swapSlotsUsed * config.frameSizeMB,
      swapFreeSlots: swapSlotCount - swapSlotsUsed,
      policy: pagePolicy,
      pageFaults: stats.pageFaults,
      swapsOut: stats.swapsOut,
      swapsIn: stats.swapsIn,
      internalFragmentationMB: internalFragmentationMB(),
      externalFragmentationMB: 0,
    };
  }

  function parentPath(path: string): string {
    if (path === "/") {
      return "/";
    }

    const slash = path.lastIndexOf("/");
    return slash <= 0 ? "/" : path.slice(0, slash);
  }

  function nameOfPath(path: string): string {
    if (path === "/") {
      return "/";
    }

    const slash = path.lastIndexOf("/");
    return slash < 0 ? path : path.slice(slash + 1);
  }

  function normalizePath(input: string): string | null {
    if (input === "") {
      return "/";
    }

    if (!input.startsWith("/")) {
      return null;
    }

    const parts = input.split("/").filter((part) => part !== "" && part !== ".");

    if (parts.some((part) => part === "..")) {
      return null;
    }

    return parts.length === 0 ? "/" : `/${parts.join("/")}`;
  }

  function childEntries(path: string): MockFile[] {
    return [...files.values()]
      .filter((entry) => entry.path !== "/" && parentPath(entry.path) === path)
      .sort((left, right) => left.path.localeCompare(right.path));
  }

  function toFileEntry(entry: MockFile): FileEntry {
    return {
      name: nameOfPath(entry.path),
      path: entry.path,
      type: entry.type,
      sizeBytes: entry.type === "file" ? entry.content.length : 0,
      modifiedAtTick: entry.modifiedAtTick,
    };
  }

  function buildFileTree(): FileNodeSnapshot {
    const root: FileNodeSnapshot = {
      name: "/",
      path: "/",
      type: "directory",
      sizeBytes: 0,
      modifiedAtTick: 0,
      children: [],
    };
    const nodes = new Map<string, FileNodeSnapshot>([["/", root]]);
    const entries = [...files.values()]
      .filter((entry) => entry.path !== "/")
      .sort((left, right) => left.path.localeCompare(right.path));

    for (const entry of entries) {
      const parent = nodes.get(parentPath(entry.path));

      if (!parent) {
        continue;
      }

      const node: FileNodeSnapshot = {
        name: nameOfPath(entry.path),
        path: entry.path,
        type: entry.type,
        sizeBytes: entry.type === "file" ? entry.content.length : 0,
        modifiedAtTick: entry.modifiedAtTick,
      };

      if (entry.type === "directory") {
        node.children = [];
        nodes.set(entry.path, node);
      }

      (parent.children ??= []).push(node);
    }

    sortTree(root);
    return root;
  }

  function sortTree(node: FileNodeSnapshot): void {
    if (!node.children) {
      return;
    }

    node.children.sort((left, right) => left.name.localeCompare(right.name));

    for (const child of node.children) {
      sortTree(child);
    }
  }

  function buildKernelSnapshot(): KernelSnapshot {
    return {
      version: config.version,
      contractVersion: config.contractVersion,
      booted,
      tick,
      mode,
      activeSyscall,
      processes: [...processes.values()]
        .sort((left, right) => left.pid - right.pid)
        .map(toProcessSnapshot),
      scheduler: {
        algorithm: scheduler,
        quantumTicks: config.defaultQuantumTicks,
        readyQueue: readyQueue.filter((pid) => {
          const process = processes.get(pid);
          return process !== undefined && process.state === "READY";
        }),
        currentPid,
      },
      memory: buildMemorySnapshot(),
      resources: resources.map((resource) => ({
        id: resource.id,
        name: resource.name,
        capacity: 1,
        holders: [...resource.holders],
        waiters: [...resource.waiters],
      })),
      deadlock: {
        ...deadlock,
        cycle: [...deadlock.cycle],
        resources: [...deadlock.resources],
      },
      filesystem: buildFileTree(),
      stats: { ...stats },
      cpuTimeline: cpuTimeline.map((slice) => ({ ...slice })),
      lastEventSeq: seq,
    };
  }

  function refresh(): void {
    snapshot = {
      paused,
      speed,
      kernel: buildKernelSnapshot(),
    };

    for (const listener of [...snapshotListeners]) {
      listener();
    }
  }

  function getSnapshot(): RuntimeSnapshot {
    return snapshot;
  }

  function getEvents(limit?: number): readonly KernelEvent[] {
    if (limit === undefined) {
      return [...events];
    }

    const safeLimit = Math.max(0, Math.floor(limit));
    return safeLimit === 0 ? [] : events.slice(-safeLimit);
  }

  function subscribe(listener: () => void): Unsubscribe {
    snapshotListeners.add(listener);

    return () => {
      snapshotListeners.delete(listener);
    };
  }

  function subscribeEvents(listener: (event: KernelEvent) => void): Unsubscribe {
    eventListeners.add(listener);

    return () => {
      eventListeners.delete(listener);
    };
  }

  function addToReady(pid: Pid): void {
    if (!readyQueue.includes(pid)) {
      readyQueue.push(pid);
    }
  }

  function removeFromReady(pid: Pid): void {
    readyQueue = readyQueue.filter((queuedPid) => queuedPid !== pid);
  }

  function transition(
    process: MockProcess,
    to: ProcessState,
    reason:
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
      | "reset",
  ): void {
    const from = process.state;

    if (from === to) {
      return;
    }

    process.state = to;
    process.lastTransitionTick = tick;

    if (to === "READY") {
      addToReady(process.pid);
    } else {
      removeFromReady(process.pid);
    }

    if (to !== "RUNNING" && currentPid === process.pid) {
      currentPid = null;
    }

    emit("process:state-changed", {
      pid: process.pid,
      from,
      to,
      reason,
    });
  }

  function pickNextReady(): MockProcess | null {
    const ready = readyQueue
      .map((pid) => processes.get(pid))
      .filter(
        (process): process is MockProcess =>
          process !== undefined && process.state === "READY",
      );

    if (ready.length === 0) {
      return null;
    }

    if (scheduler === "PRIORITY") {
      return [...ready].sort(
        (left, right) =>
          left.priority - right.priority ||
          left.arrivalTick - right.arrivalTick ||
          left.pid - right.pid,
      )[0] ?? null;
    }

    if (scheduler === "SJF") {
      return [...ready].sort(
        (left, right) =>
          left.remainingTicks - right.remainingTicks ||
          left.arrivalTick - right.arrivalTick ||
          left.pid - right.pid,
      )[0] ?? null;
    }

    return ready[0] ?? null;
  }

  function dispatch(process: MockProcess): void {
    removeFromReady(process.pid);
    const from = process.state;
    process.state = "RUNNING";
    process.quantumUsed = 0;
    process.lastTransitionTick = tick;
    currentPid = process.pid;
    stats.contextSwitches += 1;

    emit("process:state-changed", {
      pid: process.pid,
      from,
      to: "RUNNING",
      reason: "dispatched",
    });
    emit("process:dispatched", {
      pid: process.pid,
      algorithm: scheduler,
      quantumTicks: config.defaultQuantumTicks,
    });
  }

  function pushCpuSlice(pid: Pid | null): void {
    cpuTimeline.push({ tick, pid });

    if (cpuTimeline.length > config.cpuTimelineLimit) {
      cpuTimeline.shift();
    }
  }

  function seedFilesystem(): void {
    files = new Map();
    files.set("/", {
      path: "/",
      type: "directory",
      content: "",
      modifiedAtTick: 0,
    });

    for (const path of ["/home", "/home/notes", "/tmp"]) {
      files.set(path, {
        path,
        type: "directory",
        content: "",
        modifiedAtTick: 0,
      });
    }

    for (const seed of SEED_FILES) {
      files.set(seed.path, {
        path: seed.path,
        type: "file",
        content: seed.content,
        modifiedAtTick: 0,
      });
    }
  }

  function freeFrameIndex(): FrameIndex | null {
    const frame = frames.find((candidate) => candidate.ownerPid === null);
    return frame?.index ?? null;
  }

  function frameScore(page: MockPage): number {
    const frame = page.frame === null ? undefined : frames[page.frame];

    if (pagePolicy === "LRU") {
      return frame?.lastAccessTick ?? page.lastAccessTick ?? 0;
    }

    return frame?.loadTick ?? page.loadTick ?? 0;
  }

  function evictPage(excludePid: Pid): Eviction | null {
    const candidates: {
      process: MockProcess;
      page: MockPage;
      score: number;
    }[] = [];

    for (const process of processes.values()) {
      if (
        process.pid === excludePid ||
        process.state === "DONE" ||
        process.pages.length === 0
      ) {
        continue;
      }

      for (const page of process.pages) {
        if (page.state === "RESIDENT" && page.frame !== null) {
          candidates.push({ process, page, score: frameScore(page) });
        }
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    candidates.sort(
      (left, right) =>
        left.score - right.score ||
        right.process.pid - left.process.pid ||
        (left.page.virtualPage - right.page.virtualPage),
    );

    const victim = candidates[0];

    if (!victim || victim.page.frame === null) {
      return null;
    }

    const slotIndex = swapSlots.findIndex((slot) => slot === null);

    if (slotIndex < 0) {
      return null;
    }

    const frame = frames[victim.page.frame];

    if (!frame) {
      return null;
    }

    const eviction: Eviction = {
      frame: frame.index,
      pid: victim.process.pid,
      virtualPage: victim.page.virtualPage,
    };

    victim.page.state = "SWAPPED";
    victim.page.frame = null;
    victim.page.swapSlot = slotIndex;
    victim.page.loadTick = null;
    swapSlots[slotIndex] = {
      pid: victim.process.pid,
      virtualPage: victim.page.virtualPage,
      loadTick: tick,
    };
    frame.ownerPid = null;
    frame.virtualPage = null;
    frame.loadTick = null;
    frame.lastAccessTick = null;
    stats.swapsOut += 1;

    emit("memory:page-swapped-out", {
      pid: eviction.pid,
      virtualPage: eviction.virtualPage,
      frame: eviction.frame,
      swapSlot: slotIndex,
      policy: pagePolicy,
    });
    log(
      "warn",
      "memory",
      `${pagePolicy} evicted PID ${eviction.pid} page ${eviction.virtualPage} from frame ${eviction.frame} to swap slot ${slotIndex}.`,
    );

    return eviction;
  }

  function handleOom(requesterPid: Pid, neededMB: number): boolean {
    const candidates = [...processes.values()]
      .filter(
        (process) =>
          process.pid !== requesterPid &&
          process.state !== "DONE" &&
          process.finishedAtTick === null,
      )
      .sort(
        (left, right) =>
          right.priority - left.priority ||
          right.pages.length - left.pages.length ||
          right.pid - left.pid,
      );
    const victim = candidates[0];

    if (!victim) {
      return false;
    }

    const freeMB = (frameCount - usedFrames()) * config.frameSizeMB;
    const swapFreeMB = (swapSlotCount - usedSwapSlots()) * config.frameSizeMB;

    stats.oomKills += 1;
    emit("memory:oom", {
      requesterPid,
      victimPid: victim.pid,
      neededMB,
      freeMB,
      swapFreeMB,
    });
    log(
      "error",
      "memory",
      `OOM: PID ${requesterPid} needed ${neededMB} MB, only ${freeMB} MB free and ${swapFreeMB} MB swap free. Selected PID ${victim.pid} as victim.`,
    );
    terminateProcess(victim, "oom", "oom");
    return true;
  }

  function allocateFrame(pid: Pid, virtualPage: VirtualPage): FrameIndex | null {
    let frameIndex = freeFrameIndex();

    if (frameIndex === null) {
      const eviction = evictPage(pid);
      frameIndex = eviction?.frame ?? null;
    }

    if (frameIndex === null && handleOom(pid, config.frameSizeMB)) {
      frameIndex = freeFrameIndex();
    }

    if (frameIndex === null) {
      return null;
    }

    const frame = frames[frameIndex];

    if (!frame) {
      return null;
    }

    frame.ownerPid = pid;
    frame.virtualPage = virtualPage;
    frame.loadTick = tick;
    frame.lastAccessTick = tick;
    return frameIndex;
  }

  function makePage(virtualPage: VirtualPage, frame: FrameIndex): MockPage {
    return {
      virtualPage,
      state: "RESIDENT",
      frame,
      swapSlot: null,
      loadTick: tick,
      lastAccessTick: tick,
      dirty: false,
    };
  }

  function rollbackPages(process: MockProcess, startIndex: number): void {
    while (process.pages.length > startIndex) {
      const page = process.pages.pop();

      if (!page) {
        return;
      }

      if (page.frame !== null) {
        const frame = frames[page.frame];

        if (frame && frame.ownerPid === process.pid) {
          frame.ownerPid = null;
          frame.virtualPage = null;
          frame.loadTick = null;
          frame.lastAccessTick = null;
        }
      }

      if (page.swapSlot !== null) {
        swapSlots[page.swapSlot] = null;
      }
    }
  }

  function allocateFreshPages(
    process: MockProcess,
    requestedMB: number,
  ): GrowResult {
    const targetPages = Math.ceil(requestedMB / config.frameSizeMB);
    const newFrames: FrameIndex[] = [];

    for (let pageIndex = 0; pageIndex < targetPages; pageIndex += 1) {
      const frame = allocateFrame(process.pid, pageIndex);

      if (frame === null) {
        rollbackPages(process, 0);
        return {
          ok: false,
          error: {
            code: "OUT_OF_MEMORY",
            message: `Could not allocate ${requestedMB} MB for PID ${process.pid}.`,
          },
        };
      }

      process.pages.push(makePage(pageIndex, frame));
      newFrames.push(frame);
    }

    process.memoryRequestedMB = requestedMB;

    return {
      ok: true,
      frames: newFrames,
      allocatedMB: targetPages * config.frameSizeMB,
      internalFragmentationMB: Math.max(
        0,
        targetPages * config.frameSizeMB - requestedMB,
      ),
    };
  }

  function growProcessMemory(process: MockProcess, deltaMB: number): GrowResult {
    if (!Number.isFinite(deltaMB) || deltaMB <= 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: "Allocation size must be a positive number of megabytes.",
        },
      };
    }

    const newRequestedMB = process.memoryRequestedMB + deltaMB;
    const targetPages = Math.ceil(newRequestedMB / config.frameSizeMB);
    const additionalPages = targetPages - process.pages.length;
    const startIndex = process.pages.length;
    const newFrames: FrameIndex[] = [];

    for (let index = 0; index < additionalPages; index += 1) {
      const virtualPage = startIndex + index;
      const frame = allocateFrame(process.pid, virtualPage);

      if (frame === null) {
        rollbackPages(process, startIndex);
        return {
          ok: false,
          error: {
            code: "OUT_OF_MEMORY",
            message: `Could not grow PID ${process.pid} by ${deltaMB} MB.`,
          },
        };
      }

      process.pages.push(makePage(virtualPage, frame));
      newFrames.push(frame);
    }

    process.memoryRequestedMB = newRequestedMB;
    const allocatedMB = additionalPages * config.frameSizeMB;
    const internal = Math.max(
      0,
      targetPages * config.frameSizeMB - newRequestedMB,
    );

    if (additionalPages > 0) {
      emit("memory:allocated", {
        pid: process.pid,
        requestedMB: deltaMB,
        allocatedMB,
        frames: newFrames,
        internalFragmentationMB: internal,
      });
    }

    return {
      ok: true,
      frames: newFrames,
      allocatedMB,
      internalFragmentationMB: internal,
    };
  }

  function shrinkProcessMemory(
    process: MockProcess,
    mb: number,
  ): { freedMB: number; frames: FrameIndex[] } {
    const previousPages = process.pages.length;
    const newRequestedMB = Math.max(0, process.memoryRequestedMB - mb);
    const targetPages = Math.ceil(newRequestedMB / config.frameSizeMB);
    const freedFrames: FrameIndex[] = [];

    while (process.pages.length > targetPages) {
      const page = process.pages.pop();

      if (!page) {
        break;
      }

      if (page.frame !== null) {
        const frame = frames[page.frame];

        if (frame && frame.ownerPid === process.pid) {
          frame.ownerPid = null;
          frame.virtualPage = null;
          frame.loadTick = null;
          frame.lastAccessTick = null;
          freedFrames.push(frame.index);
        }
      }

      if (page.swapSlot !== null) {
        swapSlots[page.swapSlot] = null;
      }
    }

    process.memoryRequestedMB = newRequestedMB;
    const freedMB = (previousPages - process.pages.length) * config.frameSizeMB;

    if (freedMB > 0) {
      emit("memory:freed", {
        pid: process.pid,
        freedMB,
        frames: freedFrames,
      });
    }

    return { freedMB, frames: freedFrames };
  }

  function closeHandlesFor(pid: Pid): void {
    for (const [handle, opened] of [...handles.entries()]) {
      if (opened.pid === pid) {
        handles.delete(handle);
      }
    }

    const process = processes.get(pid);

    if (process) {
      process.openFileCount = 0;
    }
  }

  function releaseResource(
    pid: Pid,
    resourceId: ResourceId,
    announce: boolean,
  ): boolean {
    const resource = resources.find((candidate) => candidate.id === resourceId);
    const process = processes.get(pid);

    if (!resource || !process) {
      return false;
    }

    const holderIndex = resource.holders.indexOf(pid);

    if (holderIndex < 0) {
      return false;
    }

    resource.holders.splice(holderIndex, 1);
    process.heldResources = process.heldResources.filter(
      (id) => id !== resourceId,
    );

    if (announce) {
      emit("resource:released", { pid, resourceId });
    }

    wakeNextWaiter(resource);
    return true;
  }

  function wakeNextWaiter(resource: MockResource): void {
    while (resource.waiters.length > 0) {
      const waiterPid = resource.waiters.shift();

      if (waiterPid === undefined) {
        return;
      }

      const waiter = processes.get(waiterPid);

      if (!waiter || waiter.state === "DONE") {
        continue;
      }

      waiter.waitingFor = null;
      resource.holders.push(waiter.pid);

      if (!waiter.heldResources.includes(resource.id)) {
        waiter.heldResources.push(resource.id);
      }

      transition(waiter, "READY", "resource-granted");
      emit("resource:granted", {
        pid: waiter.pid,
        resourceId: resource.id,
      });
      return;
    }
  }

  function releaseResourcesOf(process: MockProcess): ResourceId[] {
    const released = [...process.heldResources];

    for (const resourceId of released) {
      releaseResource(process.pid, resourceId, true);
    }

    return released;
  }

  function removeFromResourceQueues(pid: Pid): void {
    for (const resource of resources) {
      resource.waiters = resource.waiters.filter((waiter) => waiter !== pid);

      if (resource.holders.includes(pid)) {
        releaseResource(pid, resource.id, true);
      }
    }
  }

  function freeProcessMemory(process: MockProcess): void {
    const freedFrames: FrameIndex[] = [];
    const freedMB = process.pages.length * config.frameSizeMB;

    for (const page of process.pages) {
      if (page.frame !== null) {
        const frame = frames[page.frame];

        if (frame && frame.ownerPid === process.pid) {
          frame.ownerPid = null;
          frame.virtualPage = null;
          frame.loadTick = null;
          frame.lastAccessTick = null;
          freedFrames.push(frame.index);
        }
      }

      if (page.swapSlot !== null) {
        swapSlots[page.swapSlot] = null;
      }
    }

    process.pages = [];

    if (freedMB > 0) {
      emit("memory:freed", {
        pid: process.pid,
        freedMB,
        frames: freedFrames,
      });
    }
  }

  function wakeChildWaiters(parentPid: Pid): void {
    for (const process of processes.values()) {
      if (
        process.state !== "WAITING" ||
        process.waitingFor?.kind !== "child" ||
        process.waitingFor.childPid !== parentPid
      ) {
        continue;
      }

      process.waitingFor = null;
      transition(process, "READY", "io-complete");
    }
  }

  function terminateProcess(
    process: MockProcess,
    reason: ExitReason,
    killedBy: KilledBy | null,
    recoveringFromDeadlock = false,
  ): void {
    if (process.state === "DONE") {
      return;
    }

    const cycle = deadlock.detected ? [...deadlock.cycle] : [];
    const releasedResources = [...process.heldResources];
    const transitionReason =
      reason === "normal"
        ? "exited"
        : reason === "oom"
          ? "oom"
          : reason === "deadlock"
            ? "deadlock"
            : "killed";
    const exitCode =
      reason === "normal"
        ? 0
        : reason === "deadlock"
          ? 139
          : reason === "error"
            ? 1
            : 137;

    if (currentPid === process.pid) {
      currentPid = null;
    }

    removeFromReady(process.pid);
    removeFromResourceQueues(process.pid);
    releaseResourcesOf(process);
    closeHandlesFor(process.pid);
    freeProcessMemory(process);
    process.waitingFor = null;
    process.exitReason = reason;
    process.exitCode = exitCode;
    process.finishedAtTick = tick;
    transition(process, "DONE", transitionReason);

    stats.processesCompleted += 1;
    waitTotalTicks += process.waitTicks;
    turnaroundTotalTicks += tick - process.arrivalTick;
    stats.averageWaitTicks = waitTotalTicks / stats.processesCompleted;
    stats.averageTurnaroundTicks =
      turnaroundTotalTicks / stats.processesCompleted;

    if (killedBy === null) {
      emit("process:exited", {
        pid: process.pid,
        exitCode,
        cpuTicks: process.cpuTicks,
        turnaroundTicks: tick - process.arrivalTick,
      });
      log(
        "info",
        "process",
        `PID ${process.pid} (${process.name}) exited with code ${exitCode}.`,
      );
    } else {
      emit("process:killed", {
        pid: process.pid,
        killedBy,
        exitCode,
      });
      log(
        killedBy === "user" ? "warn" : "error",
        "process",
        `PID ${process.pid} (${process.name}) killed by ${killedBy}.`,
      );
    }

    wakeChildWaiters(process.pid);

    if (
      !recoveringFromDeadlock &&
      deadlock.detected &&
      cycle.includes(process.pid)
    ) {
      deadlock = {
        ...deadlock,
        detected: false,
        cycle: [],
        resources: [],
        freezeUntilTick: null,
        victimPid: process.pid,
        recoveredAtTick: tick,
      };
      emit("deadlock:recovered", {
        victimPid: process.pid,
        releasedResources,
        cycle,
      });
      log(
        "warn",
        "deadlock",
        `Deadlock ended early when PID ${process.pid} was killed by ${killedBy ?? "the kernel"}.`,
      );
    }
  }

  function spawnProcess(kind: ProcessKind, options: SpawnOptions): SpawnResult {
    if (!booted) {
      return {
        ok: false,
        error: {
          code: "INVALID_STATE",
          message: "The mock kernel must be booted before spawning a process.",
        },
      };
    }

    const activeProcesses = [...processes.values()].filter(
      (process) => process.state !== "DONE",
    ).length;

    if (activeProcesses >= config.maxProcesses) {
      return {
        ok: false,
        error: {
          code: "PROCESS_LIMIT",
          message: `Process limit of ${config.maxProcesses} reached.`,
        },
      };
    }

    const profile = DEFAULT_WORKLOAD_PROFILES[kind];

    if (!profile) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: `Unknown process kind "${kind}".`,
        },
      };
    }

    const priority = options.priority ?? profile.priority;
    const memoryMB = options.memoryMB ?? profile.memoryMB;
    const burstTicks = options.burstTicks ?? profile.burstTicks;
    const idleTicks = options.idleTicks ?? profile.idleTicks;

    if (
      !Number.isInteger(priority) ||
      priority < PRIORITY_MIN ||
      priority > PRIORITY_MAX
    ) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: `Priority must be an integer from ${PRIORITY_MIN} to ${PRIORITY_MAX}.`,
        },
      };
    }

    if (!Number.isFinite(memoryMB) || memoryMB <= 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: "Memory request must be a positive number of megabytes.",
        },
      };
    }

    if (!Number.isInteger(burstTicks) || burstTicks <= 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: "Burst length must be a positive whole number of ticks.",
        },
      };
    }

    if (!Number.isInteger(idleTicks) || idleTicks < 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: "Idle length must be a non-negative whole number of ticks.",
        },
      };
    }

    const pid = nextPid;
    nextPid += 1;
    const process: MockProcess = {
      pid,
      parentPid: options.parentPid ?? null,
      name: options.name ?? PROCESS_NAMES[kind],
      kind,
      state: "NEW",
      priority,
      arrivalTick: tick,
      burstTicks,
      remainingTicks: burstTicks,
      quantumUsed: 0,
      memoryRequestedMB: memoryMB,
      cpuTicks: 0,
      waitTicks: 0,
      heldResources: [],
      waitingFor: null,
      openFileCount: 0,
      exitReason: null,
      exitCode: null,
      finishedAtTick: null,
      lastTransitionTick: tick,
      pages: [],
      accessCounter: 0,
      memoryAccessEveryTicks: profile.memoryAccessEveryTicks,
      idleTicks,
    };
    const allocation = allocateFreshPages(process, memoryMB);

    if (!allocation.ok) {
      return { ok: false, error: allocation.error };
    }

    processes.set(pid, process);
    stats.processesCreated += 1;
    emit("process:created", { process: toProcessSnapshot(process) });
    emit("memory:allocated", {
      pid,
      requestedMB: memoryMB,
      allocatedMB: allocation.allocatedMB,
      frames: allocation.frames,
      internalFragmentationMB: allocation.internalFragmentationMB,
    });
    transition(process, "READY", "admitted");
    log(
      "info",
      "process",
      `Admitted PID ${pid} (${process.name}) with ${allocation.allocatedMB} MB in ${allocation.frames.length} frame(s).`,
    );

    return { ok: true, pid };
  }

  function accessProcessPage(process: MockProcess): void {
    if (process.pages.length === 0) {
      return;
    }

    process.accessCounter += 1;
    const pageIndex =
      (process.pid + process.accessCounter) % process.pages.length;
    const page = process.pages[pageIndex];

    if (!page) {
      return;
    }

    if (page.state === "RESIDENT") {
      if (page.frame !== null) {
        const frame = frames[page.frame];

        if (frame) {
          frame.lastAccessTick = tick;
        }
      }

      page.lastAccessTick = tick;
      return;
    }

    const previousSlot = page.swapSlot;
    let evicted: Eviction | null = null;
    let frameIndex = freeFrameIndex();

    if (frameIndex === null) {
      evicted = evictPage(process.pid);
      frameIndex = evicted?.frame ?? null;
    }

    if (frameIndex === null && handleOom(process.pid, config.frameSizeMB)) {
      frameIndex = freeFrameIndex();
    }

    if (frameIndex === null) {
      return;
    }

    const frame = frames[frameIndex];

    if (!frame) {
      return;
    }

    if (page.swapSlot !== null) {
      swapSlots[page.swapSlot] = null;
    }

    page.state = "RESIDENT";
    page.frame = frameIndex;
    page.swapSlot = null;
    page.loadTick = tick;
    page.lastAccessTick = tick;
    frame.ownerPid = process.pid;
    frame.virtualPage = page.virtualPage;
    frame.loadTick = tick;
    frame.lastAccessTick = tick;
    stats.pageFaults += 1;
    stats.swapsIn += 1;

    emit("memory:page-fault", {
      pid: process.pid,
      virtualPage: page.virtualPage,
      frame: frameIndex,
      evicted: evicted
        ? {
            pid: evicted.pid,
            virtualPage: evicted.virtualPage,
            frame: evicted.frame,
          }
        : null,
    });
    emit("memory:page-swapped-in", {
      pid: process.pid,
      virtualPage: page.virtualPage,
      frame: frameIndex,
      swapSlot: previousSlot ?? 0,
    });
    log(
      "info",
      "memory",
      `Page fault: PID ${process.pid} page ${page.virtualPage} loaded into frame ${frameIndex}${evicted ? ` after evicting PID ${evicted.pid} page ${evicted.virtualPage}` : ""}.`,
    );
  }

  function runOneTick(): Pid | null {
    if (currentPid !== null) {
      const current = processes.get(currentPid);

      if (!current || current.state !== "RUNNING") {
        currentPid = null;
      }
    }

    if (currentPid === null) {
      const next = pickNextReady();

      if (next) {
        dispatch(next);
      }
    }

    if (currentPid === null) {
      stats.cpuIdleTicks += 1;
      pushCpuSlice(null);
      return null;
    }

    const process = processes.get(currentPid);

    if (!process) {
      currentPid = null;
      stats.cpuIdleTicks += 1;
      pushCpuSlice(null);
      return null;
    }

    const ranPid = process.pid;
    process.remainingTicks = Math.max(0, process.remainingTicks - 1);
    process.cpuTicks += 1;
    process.quantumUsed += 1;
    stats.cpuBusyTicks += 1;
    accessProcessPage(process);

    if (process.remainingTicks <= 0) {
      process.waitingFor = {
        kind: "io",
        operation: "sleep",
        wakeAtTick: tick + process.idleTicks,
      };
      transition(process, "WAITING", "burst-complete");
    } else if (
      scheduler === "ROUND_ROBIN" &&
      process.quantumUsed >= config.defaultQuantumTicks
    ) {
      transition(process, "READY", "quantum-expired");
      emit("process:preempted", {
        pid: process.pid,
        reason: "quantum",
      });
    } else if (scheduler === "PRIORITY") {
      const candidate = pickNextReady();

      if (candidate && candidate.priority < process.priority) {
        transition(process, "READY", "higher-priority");
        emit("process:preempted", {
          pid: process.pid,
          reason: "higher-priority",
        });
      }
    }

    pushCpuSlice(ranPid);
    return ranPid;
  }

  function updateWaitTicks(): void {
    for (const process of processes.values()) {
      if (process.state === "READY" || process.state === "WAITING") {
        process.waitTicks += 1;
      }
    }
  }

  function wakeIoProcesses(): void {
    for (const process of [...processes.values()]) {
      if (process.state !== "WAITING" || process.waitingFor === null) {
        continue;
      }

      if (
        process.waitingFor.kind === "io" &&
        process.waitingFor.wakeAtTick <= tick
      ) {
        process.waitingFor = null;
        transition(process, "READY", "io-complete");
        continue;
      }

      if (process.waitingFor.kind === "child") {
        const child = processes.get(process.waitingFor.childPid);

        if (!child || child.state === "DONE") {
          process.waitingFor = null;
          transition(process, "READY", "io-complete");
        }
      }
    }
  }

  function maybeGrowMemoryLeak(): void {
    if (tick % CHAOS.memoryLeak.intervalTicks !== 0) {
      return;
    }

    for (const process of [...processes.values()]) {
      if (process.kind !== "memory-leak" || process.state === "DONE") {
        continue;
      }

      const result = growProcessMemory(process, CHAOS.memoryLeak.growthMB);

      if (result.ok) {
        log(
          "warn",
          "chaos",
          `Memory Leak PID ${process.pid} grew by ${CHAOS.memoryLeak.growthMB} MB to ${process.memoryRequestedMB} MB.`,
        );
      } else {
        log(
          "error",
          "chaos",
          `Memory Leak PID ${process.pid} could not grow: ${result.error.message}`,
        );
      }
    }
  }

  function maybeSpawnForkBombChildren(): void {
    if (tick % CHAOS.forkBomb.intervalTicks !== 0) {
      return;
    }

    const parents = [...processes.values()].filter(
      (process) => process.kind === "fork-bomb" && process.state !== "DONE",
    );

    for (const parent of parents) {
      for (let child = 0; child < CHAOS.forkBomb.childrenPerSpawn; child += 1) {
        const result = spawnProcess("fork-bomb-child", {
          parentPid: parent.pid,
        });

        if (!result.ok) {
          log(
            "warn",
            "chaos",
            `Fork Bomb PID ${parent.pid} stopped spawning: ${result.error.message}`,
          );
          break;
        }
      }
    }
  }

  function pruneDone(): void {
    for (const [pid, process] of [...processes.entries()]) {
      if (
        process.state === "DONE" &&
        process.finishedAtTick !== null &&
        tick - process.finishedAtTick >= config.doneRetentionTicks
      ) {
        processes.delete(pid);
      }
    }
  }

  function detectDeadlock(): void {
    if (deadlock.detected) {
      return;
    }

    const waitFor = new Map<Pid, Pid>();

    for (const process of processes.values()) {
      if (
        process.state !== "WAITING" ||
        process.waitingFor?.kind !== "resource"
      ) {
        continue;
      }

      const holderPid = process.waitingFor.holderPid;

      if (holderPid !== null && processes.has(holderPid)) {
        waitFor.set(process.pid, holderPid);
      }
    }

    if (waitFor.size === 0) {
      return;
    }

    const visiting = new Set<Pid>();
    const visited = new Set<Pid>();
    let cycle: Pid[] = [];

    function visit(pid: Pid, path: Pid[]): boolean {
      if (visiting.has(pid)) {
        const start = path.indexOf(pid);
        cycle = start >= 0 ? path.slice(start) : [pid];
        return true;
      }

      if (visited.has(pid)) {
        return false;
      }

      visiting.add(pid);
      path.push(pid);
      const next = waitFor.get(pid);

      if (next !== undefined && visit(next, path)) {
        return true;
      }

      path.pop();
      visiting.delete(pid);
      visited.add(pid);
      return false;
    }

    for (const pid of waitFor.keys()) {
      if (visit(pid, [])) {
        break;
      }
    }

    if (cycle.length === 0) {
      return;
    }

    const resourceIds = new Set<ResourceId>();

    for (const pid of cycle) {
      const process = processes.get(pid);

      if (process?.waitingFor?.kind === "resource") {
        resourceIds.add(process.waitingFor.resourceId);
      }
    }

    const freezeUntilTick = tick + config.deadlockFreezeTicks;
    const victim = chooseDeadlockVictim(cycle);
    deadlock = {
      detected: true,
      cycle: [...cycle],
      resources: [...resourceIds],
      detectedAtTick: tick,
      freezeUntilTick,
      victimPid: victim?.pid ?? null,
      recoveredAtTick: null,
    };
    stats.deadlocksDetected += 1;
    emit("deadlock:detected", {
      cycle: [...cycle],
      resources: [...resourceIds],
      freezeUntilTick,
    });
    log(
      "error",
      "deadlock",
      `Deadlock detected: PIDs ${cycle.join(" -> ")} wait on ${[...resourceIds].join(", ")}. Freezing until tick ${freezeUntilTick}.`,
    );
  }

  function chooseDeadlockVictim(cycle: readonly Pid[]): MockProcess | null {
    const candidates = cycle
      .map((pid) => processes.get(pid))
      .filter((process): process is MockProcess => process !== undefined)
      .sort(
        (left, right) =>
          right.priority - left.priority ||
          right.pages.length - left.pages.length ||
          right.pid - left.pid,
      );

    return candidates[0] ?? null;
  }

  function recoverDeadlock(): void {
    const cycle = [...deadlock.cycle];
    const victim =
      deadlock.victimPid === null
        ? null
        : processes.get(deadlock.victimPid) ?? null;
    const releasedResources = victim ? [...victim.heldResources] : [];
    const victimPid = victim?.pid ?? cycle[0] ?? -1;

    if (victim) {
      terminateProcess(victim, "deadlock", "deadlock", true);
    }

    deadlock = {
      ...deadlock,
      detected: false,
      cycle: [],
      resources: [],
      freezeUntilTick: null,
      victimPid,
      recoveredAtTick: tick,
    };
    stats.deadlocksRecovered += 1;
    emit("deadlock:recovered", {
      victimPid,
      releasedResources,
      cycle,
    });
    log(
      "warn",
      "deadlock",
      `Recovery killed PID ${victimPid} and released ${releasedResources.join(", ") || "no resources"}; execution resumes.`,
    );
  }

  function advanceTick(): void {
    if (!booted) {
      return;
    }

    tick += 1;
    tickEventCount = 0;
    updateWaitTicks();

    if (deadlock.detected) {
      if (deadlock.freezeUntilTick !== null && tick < deadlock.freezeUntilTick) {
        stats.cpuIdleTicks += 1;
        pushCpuSlice(null);
        const eventCount = tickEventCount;
        emit("kernel:tick", { tick, runningPid: null, eventCount });
        refresh();
        return;
      }

      recoverDeadlock();
      stats.cpuIdleTicks += 1;
      pushCpuSlice(null);
      const eventCount = tickEventCount;
      emit("kernel:tick", { tick, runningPid: null, eventCount });
      refresh();
      return;
    }

    wakeIoProcesses();
    maybeGrowMemoryLeak();
    maybeSpawnForkBombChildren();
    const runningPid = runOneTick();
    pruneDone();
    const eventCount = tickEventCount;
    emit("kernel:tick", { tick, runningPid, eventCount });
    refresh();
  }

  function boot(): void {
    if (booted) {
      return;
    }

    booted = true;
    tick = 0;
    seq = 0;
    events = [];
    tickEventCount = 0;
    paused = false;
    speed = SPEED_DEFAULT;
    mode = "USER";
    activeSyscall = null;
    currentPid = null;
    readyQueue = [];
    nextPid = 1;
    nextHandle = 1;
    stats = { ...ZERO_STATS };
    cpuTimeline = [];
    deadlock = createEmptyDeadlock();
    frames = createFreeFrames();
    swapSlots = createSwapSlots();
    resources = createResources();
    handles.clear();
    waitTotalTicks = 0;
    turnaroundTotalTicks = 0;
    seedFilesystem();

    emit("kernel:booted", {
      version: config.version,
      contractVersion: config.contractVersion,
    });
    log(
      "info",
      "boot",
      "Mock kernel booted with seeded files and an empty process table.",
    );

    for (const app of config.initialApps) {
      spawnProcess(app, {});
    }

    refresh();
  }

  function reset(reason: "user" | "test" = "user"): void {
    booted = true;
    tick = 0;
    events = [];
    tickEventCount = 0;
    paused = false;
    speed = SPEED_DEFAULT;
    mode = "USER";
    activeSyscall = null;
    currentPid = null;
    readyQueue = [];
    nextPid = 1;
    nextHandle = 1;
    scheduler = config.defaultScheduler;
    pagePolicy = config.defaultPageReplacement;
    stats = { ...ZERO_STATS };
    cpuTimeline = [];
    deadlock = createEmptyDeadlock();
    frames = createFreeFrames();
    swapSlots = createSwapSlots();
    resources = createResources();
    handles.clear();
    processes.clear();
    waitTotalTicks = 0;
    turnaroundTotalTicks = 0;
    seedFilesystem();

    emit("kernel:reset", { reason });
    emit("kernel:booted", {
      version: config.version,
      contractVersion: config.contractVersion,
    });
    log("info", "boot", "Mock kernel reset; demo state restored.");

    for (const app of config.initialApps) {
      spawnProcess(app, {});
    }

    refresh();
  }

  function pause(): void {
    if (paused) {
      return;
    }

    paused = true;
    refresh();
  }

  function resume(): void {
    if (!paused) {
      return;
    }

    paused = false;
    refresh();
  }

  function step(): void {
    if (!paused) {
      return;
    }

    advanceTick();
  }

  function setSpeed(nextSpeed: number): void {
    const clamped = Math.min(
      SPEED_MAX,
      Math.max(SPEED_MIN, Number.isFinite(nextSpeed) ? nextSpeed : SPEED_DEFAULT),
    );

    if (clamped === speed) {
      return;
    }

    speed = clamped;
    refresh();
  }

  function setScheduler(algorithm: SchedulerAlgorithm): void {
    if (
      algorithm !== "ROUND_ROBIN" &&
      algorithm !== "PRIORITY" &&
      algorithm !== "SJF"
    ) {
      return;
    }

    if (algorithm === scheduler) {
      return;
    }

    const from = scheduler;
    scheduler = algorithm;
    emit("scheduler:changed", { from, to: algorithm });
    log(
      "info",
      "scheduler",
      `Scheduler switched from ${from} to ${algorithm}.`,
    );

    if (scheduler === "PRIORITY" && currentPid !== null) {
      const current = processes.get(currentPid);
      const candidate = pickNextReady();

      if (current && candidate && candidate.priority < current.priority) {
        transition(current, "READY", "scheduler-switch");
        emit("process:preempted", {
          pid: current.pid,
          reason: "scheduler-switch",
        });
        log(
          "info",
          "scheduler",
          `PID ${candidate.pid} preempted PID ${current.pid} after the Priority switch.`,
        );
      }
    }

    refresh();
  }

  function setPageReplacement(policy: PageReplacementPolicy): void {
    if (policy !== "FIFO" && policy !== "LRU") {
      return;
    }

    if (policy === pagePolicy) {
      return;
    }

    const from = pagePolicy;
    pagePolicy = policy;
    emit("memory:policy-changed", { from, to: policy });
    log(
      "info",
      "memory",
      `Page replacement policy switched from ${from} to ${policy}.`,
    );
    refresh();
  }

  function injectChaos(kind: ChaosKind): ActionResult {
    if (!booted) {
      return {
        ok: false,
        error: {
          code: "INVALID_STATE",
          message: "The mock kernel must be booted before injecting chaos.",
        },
      };
    }

    if (kind === "memory-leak") {
      const existing = [...processes.values()].find(
        (process) =>
          process.kind === "memory-leak" && process.state !== "DONE",
      );

      if (existing) {
        return {
          ok: false,
          error: {
            code: "INVALID_STATE",
            message: "A Memory Leak scenario is already active.",
          },
        };
      }

      const spawned = spawnProcess("memory-leak", {});

      if (!spawned.ok) {
        return { ok: false, error: spawned.error };
      }

      emit("chaos:injected", {
        kind,
        details: `Memory Leak PID ${spawned.pid} allocates ${CHAOS.memoryLeak.growthMB} MB every ${CHAOS.memoryLeak.intervalTicks} ticks.`,
      });
      log(
        "warn",
        "chaos",
        `Memory Leak injected as PID ${spawned.pid}.`,
      );
      refresh();
      return { ok: true };
    }

    if (kind === "fork-bomb") {
      const existing = [...processes.values()].find(
        (process) => process.kind === "fork-bomb" && process.state !== "DONE",
      );

      if (existing) {
        return {
          ok: false,
          error: {
            code: "INVALID_STATE",
            message: "A Fork Bomb scenario is already active.",
          },
        };
      }

      const spawned = spawnProcess("fork-bomb", {});

      if (!spawned.ok) {
        return { ok: false, error: spawned.error };
      }

      emit("chaos:injected", {
        kind,
        details: `Fork Bomb PID ${spawned.pid} spawns ${CHAOS.forkBomb.childrenPerSpawn} children every ${CHAOS.forkBomb.intervalTicks} ticks.`,
      });
      log("warn", "chaos", `Fork Bomb injected as PID ${spawned.pid}.`);
      refresh();
      return { ok: true };
    }

    if (deadlock.detected) {
      return {
        ok: false,
        error: {
          code: "INVALID_STATE",
          message: "A deadlock is already being handled.",
        },
      };
    }

    const r1 = resources.find((resource) => resource.id === "R1");
    const r2 = resources.find((resource) => resource.id === "R2");

    if (
      !r1 ||
      !r2 ||
      r1.holders.length > 0 ||
      r2.holders.length > 0 ||
      r1.waiters.length > 0 ||
      r2.waiters.length > 0
    ) {
      return {
        ok: false,
        error: {
          code: "RESOURCE_BUSY",
          message: "R1 and R2 must both be free to force a deadlock.",
        },
      };
    }

    const first = spawnProcess("deadlock-a", {});

    if (!first.ok) {
      return { ok: false, error: first.error };
    }

    const second = spawnProcess("deadlock-b", {});

    if (!second.ok) {
      const firstProcess = processes.get(first.pid);

      if (firstProcess) {
        terminateProcess(firstProcess, "error", "system");
      }

      return { ok: false, error: second.error };
    }

    const processA = processes.get(first.pid);
    const processB = processes.get(second.pid);

    if (!processA || !processB) {
      return {
        ok: false,
        error: {
          code: "INVALID_STATE",
          message: "Deadlock processes disappeared before setup completed.",
        },
      };
    }

    emit("resource:requested", {
      pid: processA.pid,
      resourceId: "R1",
      granted: true,
      waiting: false,
    });
    processA.heldResources.push("R1");
    r1.holders.push(processA.pid);
    emit("resource:granted", { pid: processA.pid, resourceId: "R1" });

    emit("resource:requested", {
      pid: processB.pid,
      resourceId: "R2",
      granted: true,
      waiting: false,
    });
    processB.heldResources.push("R2");
    r2.holders.push(processB.pid);
    emit("resource:granted", { pid: processB.pid, resourceId: "R2" });

    emit("resource:requested", {
      pid: processA.pid,
      resourceId: "R2",
      granted: false,
      waiting: true,
    });
    r2.waiters.push(processA.pid);
    processA.waitingFor = {
      kind: "resource",
      resourceId: "R2",
      holderPid: processB.pid,
      queuePosition: 0,
    };
    transition(processA, "WAITING", "resource-blocked");

    emit("resource:requested", {
      pid: processB.pid,
      resourceId: "R1",
      granted: false,
      waiting: true,
    });
    r1.waiters.push(processB.pid);
    processB.waitingFor = {
      kind: "resource",
      resourceId: "R1",
      holderPid: processA.pid,
      queuePosition: 0,
    };
    transition(processB, "WAITING", "resource-blocked");
    detectDeadlock();

    emit("chaos:injected", {
      kind: "force-deadlock",
      details: `PID ${processA.pid} holds R1 and waits for R2; PID ${processB.pid} holds R2 and waits for R1.`,
    });
    log(
      "warn",
      "chaos",
      `Forced deadlock injected with PIDs ${processA.pid} and ${processB.pid}.`,
    );
    refresh();
    return { ok: true };
  }

  function spawnApp(kind: AppKind, spawnOptions?: SpawnOptions): SpawnResult {
    if (!booted) {
      return {
        ok: false,
        error: {
          code: "INVALID_STATE",
          message: "The mock kernel must be booted before spawning an app.",
        },
      };
    }

    const result = spawnProcess(kind, spawnOptions ?? {});

    if (result.ok) {
      refresh();
    }

    return result;
  }

  function closeApp(pid: Pid): SyscallResult<"kill"> {
    const process = processes.get(pid);

    if (!process) {
      return {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: `PID ${pid} does not exist.`,
        },
      };
    }

    if (process.state !== "DONE") {
      terminateProcess(process, "killed", "user");
      refresh();
    }

    return { ok: true, data: null, outcome: "completed" };
  }

  function syscallOk<K extends SyscallName>(
    data: SyscallData<K>,
    outcome: "completed" | "blocked" = "completed",
  ): SyscallResult<K> {
    return { ok: true, data, outcome };
  }

  function syscallFail<K extends SyscallName>(
    code: SyscallErrorCode,
    message: string,
  ): SyscallResult<K> {
    return { ok: false, error: { code, message } };
  }

  function blockForIo(
    process: MockProcess,
    operation: "read" | "write" | "open" | "close" | "sleep",
    wakeAtTick: Tick,
    path?: string,
  ): void {
    process.waitingFor =
      path === undefined
        ? { kind: "io", operation, wakeAtTick }
        : { kind: "io", operation, wakeAtTick, path };
    transition(process, "WAITING", "yield");
  }

  function executeSyscall(
    process: MockProcess,
    name: SyscallName,
    args: AnySyscallArgs,
  ): SyscallResult {
    switch (name) {
      case "exit":
        terminateProcess(process, "normal", null);
        return syscallOk<"exit">(null);


      case "kill": {
        const killArgs = args as SyscallArgs<"kill">;
        const target = processes.get(killArgs.pid);

        if (!target) {
          return syscallFail(
            "NOT_FOUND",
            `PID ${killArgs.pid} does not exist.`,
          );
        }

        if (target.state !== "DONE") {
          terminateProcess(target, "killed", "user");
        }

        return syscallOk<"kill">(null);
      }

      case "yield": {
        if (process.state === "RUNNING") {
          transition(process, "READY", "yield");
          emit("process:preempted", {
            pid: process.pid,
            reason: "yield",
          });
        }

        return syscallOk<"yield">(null);
      }

      case "sleep": {
        const sleepArgs = args as SyscallArgs<"sleep">;

        if (
          !Number.isInteger(sleepArgs.ticks) ||
          sleepArgs.ticks <= 0
        ) {
          return syscallFail(
            "INVALID_ARGUMENT",
            "sleep needs a positive whole number of ticks.",
          );
        }

        blockForIo(process, "sleep", tick + sleepArgs.ticks);
        return syscallOk<"sleep">(null, "blocked");
      }

      case "alloc": {
        const allocArgs = args as SyscallArgs<"alloc">;

        if (
          !Number.isFinite(allocArgs.mb) ||
          allocArgs.mb <= 0
        ) {
          return syscallFail(
            "INVALID_ARGUMENT",
            "alloc needs a positive number of megabytes.",
          );
        }

        const result = growProcessMemory(process, allocArgs.mb);

        if (!result.ok) {
          return { ok: false, error: result.error };
        }

        return syscallOk<"alloc">({
          allocatedMB: result.allocatedMB,
          frames: result.frames,
          internalFragmentationMB: result.internalFragmentationMB,
        });
      }

      case "free": {
        const freeArgs = args as SyscallArgs<"free">;

        if (!Number.isFinite(freeArgs.mb) || freeArgs.mb <= 0) {
          return syscallFail(
            "INVALID_ARGUMENT",
            "free needs a positive number of megabytes.",
          );
        }

        const result = shrinkProcessMemory(process, freeArgs.mb);
        return syscallOk<"free">({
          freedMB: result.freedMB,
          frames: result.frames,
        });
      }

      case "open": {
        const openArgs = args as SyscallArgs<"open">;
        const path = normalizePath(openArgs.path);

        if (
          path === null ||
          (openArgs.mode !== "r" &&
            openArgs.mode !== "w" &&
            openArgs.mode !== "rw")
        ) {
          return syscallFail(
            "INVALID_ARGUMENT",
            "open needs a normalized absolute path and mode r, w, or rw.",
          );
        }

        let entry = files.get(path);

        if (!entry) {
          if (openArgs.mode === "r") {
            return syscallFail("NOT_FOUND", `File ${path} does not exist.`);
          }

          const parent = files.get(parentPath(path));

          if (!parent || parent.type !== "directory") {
            return syscallFail(
              "NOT_FOUND",
              `Parent directory for ${path} does not exist.`,
            );
          }

          entry = {
            path,
            type: "file",
            content: "",
            modifiedAtTick: tick,
          };
          files.set(path, entry);
          emit("fs:file-created", { pid: process.pid, path });
        }

        if (entry.type !== "file") {
          return syscallFail(
            "INVALID_ARGUMENT",
            `${path} is a directory.`,
          );
        }

        // Match fopen(path, "w"): opening for write replaces the file body.
        // `rw` preserves the existing content and `r` never modifies it.
        if (openArgs.mode === "w") {
          entry.content = "";
        }

        const handle = nextHandle;
        nextHandle += 1;
        handles.set(handle, {
          handle,
          pid: process.pid,
          path,
          mode: openArgs.mode,
        });
        process.openFileCount += 1;
        return syscallOk<"open">({ handle });
      }

      case "read": {
        const readArgs = args as SyscallArgs<"read">;
        const opened = handles.get(readArgs.handle);

        if (
          !opened ||
          opened.pid !== process.pid ||
          !opened.mode.includes("r")
        ) {
          return syscallFail(
            "NOT_FOUND",
            `Handle ${readArgs.handle} is not open for reading by this process.`,
          );
        }

        const entry = files.get(opened.path);

        if (!entry || entry.type !== "file") {
          return syscallFail(
            "IO_ERROR",
            `File ${opened.path} is no longer readable.`,
          );
        }

        const maxBytes =
          readArgs.bytes === undefined
            ? entry.content.length
            : Math.max(0, Math.floor(readArgs.bytes));
        const data = entry.content.slice(0, maxBytes);
        blockForIo(
          process,
          "read",
          tick + config.fileIoLatencyTicks,
          opened.path,
        );
        return syscallOk<"read">(
          { data, bytes: data.length },
          "blocked",
        );
      }

      case "write": {
        const writeArgs = args as SyscallArgs<"write">;
        const opened = handles.get(writeArgs.handle);

        if (
          !opened ||
          opened.pid !== process.pid ||
          opened.mode === "r"
        ) {
          return syscallFail(
            "NOT_FOUND",
            `Handle ${writeArgs.handle} is not open for writing by this process.`,
          );
        }

        const entry = files.get(opened.path);

        if (!entry || entry.type !== "file") {
          return syscallFail(
            "IO_ERROR",
            `File ${opened.path} is no longer writable.`,
          );
        }

        if (
          entry.content.length + writeArgs.data.length >
          MAX_FILE_SIZE_BYTES
        ) {
          return syscallFail(
            "IO_ERROR",
            `Write would exceed the ${MAX_FILE_SIZE_BYTES}-byte file limit.`,
          );
        }

        entry.content += writeArgs.data;
        entry.modifiedAtTick = tick;
        emit("fs:file-written", {
          pid: process.pid,
          path: opened.path,
          bytes: writeArgs.data.length,
        });
        blockForIo(
          process,
          "write",
          tick + config.fileIoLatencyTicks,
          opened.path,
        );
        return syscallOk<"write">(
          { bytesWritten: writeArgs.data.length },
          "blocked",
        );
      }

      case "close": {
        const closeArgs = args as SyscallArgs<"close">;
        const opened = handles.get(closeArgs.handle);

        if (!opened || opened.pid !== process.pid) {
          return syscallFail(
            "NOT_FOUND",
            `Handle ${closeArgs.handle} is not open by this process.`,
          );
        }

        handles.delete(closeArgs.handle);
        process.openFileCount = Math.max(0, process.openFileCount - 1);
        return syscallOk<"close">(null);
      }

      case "readdir": {
        const readdirArgs = args as SyscallArgs<"readdir">;
        const path = normalizePath(readdirArgs.path);
        const entry = path === null ? undefined : files.get(path);

        if (path === null || !entry || entry.type !== "directory") {
          return syscallFail(
            "NOT_FOUND",
            `${readdirArgs.path} is not a directory.`,
          );
        }

        return syscallOk<"readdir">({
          entries: childEntries(path).map(toFileEntry),
        });
      }

      case "stat": {
        const statArgs = args as SyscallArgs<"stat">;
        const path = normalizePath(statArgs.path);
        const entry = path === null ? undefined : files.get(path);

        if (!entry) {
          return syscallFail(
            "NOT_FOUND",
            `${statArgs.path} does not exist.`,
          );
        }

        return syscallOk<"stat">({ entry: toFileEntry(entry) });
      }

      case "mkdir": {
        const mkdirArgs = args as SyscallArgs<"mkdir">;
        const path = normalizePath(mkdirArgs.path);

        if (path === null || path === "/") {
          return syscallFail("INVALID_ARGUMENT", "mkdir needs a valid path.");
        }

        if (files.has(path)) {
          return syscallFail("IO_ERROR", `${path} already exists.`);
        }

        const parent = files.get(parentPath(path));

        if (!parent || parent.type !== "directory") {
          return syscallFail(
            "NOT_FOUND",
            `Parent directory for ${path} does not exist.`,
          );
        }

        files.set(path, {
          path,
          type: "directory",
          content: "",
          modifiedAtTick: tick,
        });
        emit("fs:directory-created", { pid: process.pid, path });
        return syscallOk<"mkdir">({ path });
      }

      case "unlink": {
        const unlinkArgs = args as SyscallArgs<"unlink">;
        const path = normalizePath(unlinkArgs.path);

        if (path === null || path === "/") {
          return syscallFail(
            "INVALID_ARGUMENT",
            "unlink needs a valid path below the root.",
          );
        }

        const entry = files.get(path);

        if (!entry) {
          return syscallFail("NOT_FOUND", `${path} does not exist.`);
        }

        if (entry.type === "directory" && childEntries(path).length > 0) {
          return syscallFail(
            "IO_ERROR",
            `Directory ${path} is not empty.`,
          );
        }

        files.delete(path);
        emit("fs:file-deleted", { pid: process.pid, path });
        return syscallOk<"unlink">({ path });
      }

      case "requestResource": {
        const requestArgs = args as SyscallArgs<"requestResource">;
        const resource = resources.find(
          (candidate) => candidate.id === requestArgs.resourceId,
        );

        if (!resource) {
          return syscallFail(
            "INVALID_ARGUMENT",
            `Unknown resource ${requestArgs.resourceId}.`,
          );
        }

        if (process.heldResources.includes(resource.id)) {
          return syscallFail(
            "INVALID_STATE",
            `PID ${process.pid} already holds ${resource.id}.`,
          );
        }

        if (resource.holders.length === 0) {
          emit("resource:requested", {
            pid: process.pid,
            resourceId: resource.id,
            granted: true,
            waiting: false,
          });
          resource.holders.push(process.pid);
          process.heldResources.push(resource.id);
          emit("resource:granted", {
            pid: process.pid,
            resourceId: resource.id,
          });
          return syscallOk<"requestResource">({
            granted: true,
            waiting: false,
          });
        }

        const holderPid = resource.holders[0] ?? null;

        if (!resource.waiters.includes(process.pid)) {
          resource.waiters.push(process.pid);
        }

        emit("resource:requested", {
          pid: process.pid,
          resourceId: resource.id,
          granted: false,
          waiting: true,
        });
        process.waitingFor = {
          kind: "resource",
          resourceId: resource.id,
          holderPid,
          queuePosition: resource.waiters.indexOf(process.pid),
        };
        transition(process, "WAITING", "resource-blocked");
        detectDeadlock();
        return syscallOk<"requestResource">(
          { granted: false, waiting: true },
          "blocked",
        );
      }

      case "releaseResource": {
        const releaseArgs = args as SyscallArgs<"releaseResource">;
        const released = releaseResource(
          process.pid,
          releaseArgs.resourceId,
          true,
        );
        return syscallOk<"releaseResource">({ released });
      }

      case "listProcesses":
        return syscallOk<"listProcesses">({
          processes: [...processes.values()]
            .filter((candidate) => candidate.state !== "DONE")
            .sort((left, right) => left.pid - right.pid)
            .map(toProcessSummary),
        });

      case "getpid":
        return syscallOk<"getpid">({ pid: process.pid });

      case "gettime":
        return syscallOk<"gettime">({ tick });

      case "spawn": {
        const spawnArgs = args as SyscallArgs<"spawn">;
        const result = spawnProcess(spawnArgs.kind, {
          ...(spawnArgs.name !== undefined ? { name: spawnArgs.name } : {}),
          ...(spawnArgs.priority !== undefined
            ? { priority: spawnArgs.priority }
            : {}),
          ...(spawnArgs.memoryMB !== undefined
            ? { memoryMB: spawnArgs.memoryMB }
            : {}),
          ...(spawnArgs.burstTicks !== undefined
            ? { burstTicks: spawnArgs.burstTicks }
            : {}),
          ...(spawnArgs.idleTicks !== undefined
            ? { idleTicks: spawnArgs.idleTicks }
            : {}),
          parentPid: process.pid,
        });

        if (!result.ok) {
          return { ok: false, error: result.error };
        }

        return syscallOk<"spawn">({ pid: result.pid });
      }

      case "wait": {
        const waitArgs = args as SyscallArgs<"wait">;
        const child = processes.get(waitArgs.pid);

        if (!child) {
          return syscallFail(
            "NOT_FOUND",
            `PID ${waitArgs.pid} does not exist.`,
          );
        }

        if (child.state === "DONE") {
          return syscallOk<"wait">({
            childPid: child.pid,
            state: "DONE",
          });
        }

        process.waitingFor = { kind: "child", childPid: child.pid };
        transition(process, "WAITING", "yield");
        return syscallOk<"wait">(
          { childPid: child.pid, state: child.state },
          "blocked",
        );
      }

      default:
        return syscallFail(
          "NOT_IMPLEMENTED",
          `Syscall "${name}" is not implemented by the mock kernel.`,
        );
    }
  }

  function syscall<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K> {
    const process = processes.get(pid);

    if (!process || process.state === "DONE") {
      return syscallFail(
        "NOT_FOUND",
        `PID ${pid} does not exist or has exited.`,
      );
    }

    emit("syscall:entered", {
      pid,
      name,
      args: args as unknown as Record<string, unknown>,
    });
    mode = "KERNEL";
    activeSyscall = { pid, name, startedTick: tick };
    emit("kernel:mode-changed", {
      mode: "KERNEL",
      pid,
      syscall: name,
    });

    const result = executeSyscall(
      process,
      name,
      args as AnySyscallArgs,
    );

    mode = "USER";
    activeSyscall = null;
    emit("kernel:mode-changed", {
      mode: "USER",
      pid: null,
      syscall: null,
    });
    emit("syscall:exited", {
      pid,
      name,
      result: result.ok
        ? result.outcome === "blocked"
          ? "blocked"
          : "ok"
        : "error",
      errorCode: result.ok ? null : result.error.code,
    });
    refresh();

    return result as SyscallResult<K>;
  }

  function tickOnce(): void {
    if (!booted) {
      return;
    }

    advanceTick();
  }

  function tickNow(): void {
    if (paused) {
      return;
    }

    tickOnce();
  }

  snapshot = {
    paused,
    speed,
    kernel: buildKernelSnapshot(),
  };

  if (options.boot === true) {
    boot();
  }

  return {
    boot,
    tick: tickNow,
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
    get paused() {
      return paused;
    },
    get speed() {
      return speed;
    },
  };
}
