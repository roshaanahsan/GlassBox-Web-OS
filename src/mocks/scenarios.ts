/**
 * Canned mock scenarios — U-003.
 *
 * These fixtures are pure data. They import only `src/shared/**` so the same
 * snapshots and event sequences can be used by tests, the mock kernel, and
 * future UI story/demo tooling without touching the real kernel.
 *
 * Every fixture is deterministic and satisfies the `INTERFACES.md` §16
 * invariants. The live mock kernel builds its state through the normal actions
 * instead of loading these fixtures; the fixtures exist to make panel work
 * possible before the live simulation is driven into the same state.
 */

import {
  CONTRACT_VERSION,
  CPU_TIMELINE_LIMIT,
  DEFAULT_PAGE_REPLACEMENT,
  DEFAULT_QUANTUM_TICKS,
  DEFAULT_SCHEDULER,
  FRAME_COUNT,
  FRAME_SIZE_MB,
  KERNEL_VERSION,
  MEMORY_TOTAL_MB,
  SWAP_SLOT_COUNT,
  SWAP_TOTAL_MB,
} from "../shared/constants";
import {
  DEFAULT_WORKLOAD_PROFILES,
  type CpuSlice,
  type DeadlockSnapshot,
  type FileNodeSnapshot,
  type FrameSnapshot,
  type KernelEvent,
  type KernelEventMap,
  type KernelEventType,
  type KernelSnapshot,
  type KernelStatsSnapshot,
  type MemorySnapshot,
  type Pid,
  type ProcessKind,
  type ProcessSnapshot,
  type ResourceId,
  type ResourceSnapshot,
  type SchedulerAlgorithm,
  type Tick,
} from "../shared/contracts";

export type MockScenarioName =
  | "boot"
  | "apps"
  | "memory-pressure"
  | "deadlock"
  | "recovery";

export const MOCK_SCENARIO_NAMES = [
  "boot",
  "apps",
  "memory-pressure",
  "deadlock",
  "recovery",
] as const satisfies readonly MockScenarioName[];

export interface MockScenarioFixture {
  readonly name: MockScenarioName;
  readonly description: string;
  readonly snapshot: KernelSnapshot;
  readonly events: readonly KernelEvent[];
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

const RESOURCE_NAMES: Record<ResourceId, string> = {
  R1: "Printer",
  R2: "Scanner",
  R3: "Disk",
};

const RESOURCE_IDS: readonly ResourceId[] = ["R1", "R2", "R3"];

interface ProcessFixtureInput {
  pid: Pid;
  kind: ProcessKind;
  name?: string;
  state?: ProcessSnapshot["state"];
  parentPid?: Pid | null;
  priority?: number;
  arrivalTick?: Tick;
  burstTicks?: number;
  remainingTicks?: number;
  quantumUsed?: number;
  memoryRequestedMB?: number;
  residentPages?: number;
  swappedPages?: number;
  cpuTicks?: number;
  waitTicks?: number;
  heldResources?: ProcessSnapshot["heldResources"];
  waitingFor?: ProcessSnapshot["waitingFor"];
  openFileCount?: number;
  exitReason?: ProcessSnapshot["exitReason"];
  exitCode?: number | null;
  finishedAtTick?: Tick | null;
  lastTransitionTick?: Tick;
}

function makeProcess(input: ProcessFixtureInput): ProcessSnapshot {
  const profile = DEFAULT_WORKLOAD_PROFILES[input.kind];
  const memoryRequestedMB = input.memoryRequestedMB ?? profile.memoryMB;
  const pages = Math.ceil(memoryRequestedMB / FRAME_SIZE_MB);

  return {
    pid: input.pid,
    parentPid: input.parentPid ?? null,
    name: input.name ?? input.kind,
    kind: input.kind,
    state: input.state ?? "READY",
    priority: input.priority ?? profile.priority,
    arrivalTick: input.arrivalTick ?? 0,
    burstTicks: input.burstTicks ?? profile.burstTicks,
    remainingTicks: input.remainingTicks ?? input.burstTicks ?? profile.burstTicks,
    quantumUsed: input.quantumUsed ?? 0,
    memoryRequestedMB,
    residentPages: input.residentPages ?? pages,
    swappedPages: input.swappedPages ?? 0,
    cpuTicks: input.cpuTicks ?? 0,
    waitTicks: input.waitTicks ?? 0,
    heldResources: input.heldResources ?? [],
    waitingFor: input.waitingFor ?? null,
    openFileCount: input.openFileCount ?? 0,
    exitReason: input.exitReason ?? null,
    exitCode: input.exitCode ?? null,
    finishedAtTick: input.finishedAtTick ?? null,
    lastTransitionTick: input.lastTransitionTick ?? 0,
  };
}

interface FrameAllocation {
  pid: Pid;
  pages: number;
  startPage?: number;
  loadTick?: Tick;
  lastAccessTick?: Tick;
}

function makeFrames(allocations: readonly FrameAllocation[]): FrameSnapshot[] {
  const frames: FrameSnapshot[] = Array.from({ length: FRAME_COUNT }, (_, index) => ({
    index,
    ownerPid: null,
    virtualPage: null,
    loadTick: null,
    lastAccessTick: null,
  }));

  let nextFrame = 0;

  for (const allocation of allocations) {
    for (let page = 0; page < allocation.pages; page += 1) {
      const frame = frames[nextFrame];

      if (!frame) {
        return frames;
      }

      frame.ownerPid = allocation.pid;
      frame.virtualPage = (allocation.startPage ?? 0) + page;
      frame.loadTick = allocation.loadTick ?? 0;
      frame.lastAccessTick = allocation.lastAccessTick ?? allocation.loadTick ?? 0;
      nextFrame += 1;
    }
  }

  return frames;
}

interface MemoryFixtureInput {
  frames: readonly FrameSnapshot[];
  swappedMB?: number;
  policy?: MemorySnapshot["policy"];
  pageFaults?: number;
  swapsOut?: number;
  swapsIn?: number;
  internalFragmentationMB?: number;
}

function makeMemory(input: MemoryFixtureInput): MemorySnapshot {
  const usedFrames = input.frames.filter((frame) => frame.ownerPid !== null).length;
  const swapUsedMB = input.swappedMB ?? 0;
  const swapFreeSlots = Math.max(
    0,
    SWAP_SLOT_COUNT - Math.ceil(swapUsedMB / FRAME_SIZE_MB),
  );

  return {
    totalMB: MEMORY_TOTAL_MB,
    frameSizeMB: FRAME_SIZE_MB,
    frames: input.frames.map((frame) => ({ ...frame })),
    freeFrames: input.frames.length - usedFrames,
    usedFrames,
    swapTotalMB: SWAP_TOTAL_MB,
    swapUsedMB,
    swapFreeSlots,
    policy: input.policy ?? DEFAULT_PAGE_REPLACEMENT,
    pageFaults: input.pageFaults ?? 0,
    swapsOut: input.swapsOut ?? 0,
    swapsIn: input.swapsIn ?? 0,
    internalFragmentationMB: input.internalFragmentationMB ?? 0,
    externalFragmentationMB: 0,
  };
}

interface ResourceFixtureOverride {
  holders?: readonly Pid[];
  waiters?: readonly Pid[];
}

function makeResources(
  overrides: Partial<Record<ResourceId, ResourceFixtureOverride>> = {},
): ResourceSnapshot[] {
  return RESOURCE_IDS.map((id) => {
    const override = overrides[id];

    return {
      id,
      name: RESOURCE_NAMES[id],
      capacity: 1,
      holders: override?.holders ? [...override.holders] : [],
      waiters: override?.waiters ? [...override.waiters] : [],
    };
  });
}

function makeDeadlock(overrides: Partial<DeadlockSnapshot> = {}): DeadlockSnapshot {
  return {
    detected: overrides.detected ?? false,
    cycle: overrides.cycle ? [...overrides.cycle] : [],
    resources: overrides.resources ? [...overrides.resources] : [],
    detectedAtTick: overrides.detectedAtTick ?? null,
    freezeUntilTick: overrides.freezeUntilTick ?? null,
    victimPid: overrides.victimPid ?? null,
    recoveredAtTick: overrides.recoveredAtTick ?? null,
  };
}

function makeStats(overrides: Partial<KernelStatsSnapshot> = {}): KernelStatsSnapshot {
  return { ...ZERO_STATS, ...overrides };
}

function makeFile(
  name: string,
  path: string,
  sizeBytes: number,
  modifiedAtTick: Tick,
): FileNodeSnapshot {
  return { name, path, type: "file", sizeBytes, modifiedAtTick };
}

function makeDirectory(
  name: string,
  path: string,
  children: FileNodeSnapshot[],
  modifiedAtTick: Tick,
): FileNodeSnapshot {
  return { name, path, type: "directory", sizeBytes: 0, modifiedAtTick, children };
}

function makeFilesystem(tick: Tick): FileNodeSnapshot {
  return makeDirectory(
    "/",
    "/",
    [
      makeDirectory(
        "home",
        "/home",
        [
          makeFile("readme.txt", "/home/readme.txt", 186, tick),
          makeDirectory(
            "notes",
            "/home/notes",
            [
              makeFile("os-notes.txt", "/home/notes/os-notes.txt", 224, tick),
              makeFile(
                "scheduling.txt",
                "/home/notes/scheduling.txt",
                198,
                tick,
              ),
            ],
            tick,
          ),
        ],
        tick,
      ),
      makeDirectory("tmp", "/tmp", [], tick),
    ],
    tick,
  );
}

function makeTimeline(
  endTick: Tick,
  order: readonly (Pid | null)[],
): CpuSlice[] {
  if (order.length === 0) {
    return [{ tick: endTick, pid: null }];
  }

  const count = Math.min(12, Math.max(1, endTick + 1));
  const startTick = endTick - count + 1;

  return Array.from({ length: count }, (_, index) => ({
    tick: startTick + index,
    pid: order[index % order.length] ?? null,
  }));
}

interface SnapshotFixtureInput {
  tick: Tick;
  processes: ProcessSnapshot[];
  scheduler: {
    algorithm: SchedulerAlgorithm;
    readyQueue: Pid[];
    currentPid: Pid | null;
  };
  memory: MemorySnapshot;
  resources: ResourceSnapshot[];
  deadlock: DeadlockSnapshot;
  stats: KernelStatsSnapshot;
  timeline: CpuSlice[];
  lastEventSeq: number;
  booted?: boolean;
}

function makeSnapshot(input: SnapshotFixtureInput): KernelSnapshot {
  return {
    version: KERNEL_VERSION,
    contractVersion: CONTRACT_VERSION,
    booted: input.booted ?? true,
    tick: input.tick,
    mode: "USER",
    activeSyscall: null,
    processes: input.processes,
    scheduler: {
      algorithm: input.scheduler.algorithm,
      quantumTicks: DEFAULT_QUANTUM_TICKS,
      readyQueue: [...input.scheduler.readyQueue],
      currentPid: input.scheduler.currentPid,
    },
    memory: input.memory,
    resources: input.resources,
    deadlock: input.deadlock,
    filesystem: makeFilesystem(input.tick),
    stats: input.stats,
    cpuTimeline: input.timeline.slice(-CPU_TIMELINE_LIMIT),
    lastEventSeq: input.lastEventSeq,
  };
}

function fixtureEvent<K extends KernelEventType>(
  seq: number,
  tick: Tick,
  type: K,
  payload: KernelEventMap[K],
): KernelEvent {
  return { seq, tick, type, payload } as KernelEvent;
}

function bootEvents(tick: Tick): KernelEvent[] {
  return [
    fixtureEvent(1, tick, "kernel:booted", {
      version: KERNEL_VERSION,
      contractVersion: CONTRACT_VERSION,
    }),
    fixtureEvent(2, tick, "kernel:log", {
      level: "info",
      source: "boot",
      message: "Mock kernel booted with seeded files and an empty process table.",
    }),
  ];
}

function bootFixture(): MockScenarioFixture {
  return {
    name: "boot",
    description: "Clean boot: no processes, all frames free, seeded files.",
    snapshot: makeSnapshot({
      tick: 0,
      processes: [],
      scheduler: { algorithm: DEFAULT_SCHEDULER, readyQueue: [], currentPid: null },
      memory: makeMemory({ frames: makeFrames([]) }),
      resources: makeResources(),
      deadlock: makeDeadlock(),
      stats: makeStats(),
      timeline: [{ tick: 0, pid: null }],
      lastEventSeq: 2,
    }),
    events: bootEvents(0),
  };
}

function appsFixture(): MockScenarioFixture {
  const tick = 12;
  const processes: ProcessSnapshot[] = [
    makeProcess({
      pid: 1,
      kind: "task-manager",
      name: "Task Manager",
      state: "RUNNING",
      remainingTicks: 1,
      quantumUsed: 1,
      cpuTicks: 11,
      waitTicks: 0,
    }),
    makeProcess({
      pid: 2,
      kind: "calculator",
      name: "Calculator",
      state: "READY",
      cpuTicks: 6,
      waitTicks: 3,
    }),
    makeProcess({
      pid: 3,
      kind: "terminal",
      name: "Terminal",
      state: "READY",
      cpuTicks: 8,
      waitTicks: 2,
    }),
    makeProcess({
      pid: 4,
      kind: "notepad",
      name: "Notepad",
      state: "READY",
      cpuTicks: 5,
      waitTicks: 4,
    }),
    makeProcess({
      pid: 5,
      kind: "files",
      name: "File Explorer",
      state: "READY",
      cpuTicks: 4,
      waitTicks: 5,
    }),
  ];

  const frames = makeFrames([
    { pid: 1, pages: 2, loadTick: 0 },
    { pid: 2, pages: 1, loadTick: 2 },
    { pid: 3, pages: 2, loadTick: 3 },
    { pid: 4, pages: 2, loadTick: 4 },
    { pid: 5, pages: 2, loadTick: 5 },
  ]);

  return {
    name: "apps",
    description: "Five apps admitted; one runs while the other four wait in READY.",
    snapshot: makeSnapshot({
      tick,
      processes,
      scheduler: {
        algorithm: DEFAULT_SCHEDULER,
        readyQueue: [2, 3, 4, 5],
        currentPid: 1,
      },
      memory: makeMemory({
        frames,
        internalFragmentationMB: 64,
      }),
      resources: makeResources(),
      deadlock: makeDeadlock(),
      stats: makeStats({
        processesCreated: 5,
        contextSwitches: 6,
        cpuBusyTicks: 11,
        cpuIdleTicks: 1,
        averageWaitTicks: 3.2,
        averageTurnaroundTicks: 0,
      }),
      timeline: makeTimeline(tick, [1, 3, 4, 5, 2, 1, 2, 3, 4, 5, 1, 3]),
      lastEventSeq: 20,
    }),
    events: [
      ...bootEvents(0),
      fixtureEvent(3, 1, "process:created", { process: processes[0]! }),
      fixtureEvent(4, 1, "memory:allocated", {
        pid: 1,
        requestedMB: 96,
        allocatedMB: 128,
        frames: [0, 1],
        internalFragmentationMB: 32,
      }),
      fixtureEvent(5, 1, "process:created", { process: processes[1]! }),
      fixtureEvent(6, 1, "memory:allocated", {
        pid: 2,
        requestedMB: 64,
        allocatedMB: 64,
        frames: [2],
        internalFragmentationMB: 0,
      }),
      fixtureEvent(7, 1, "process:created", { process: processes[2]! }),
      fixtureEvent(8, 1, "memory:allocated", {
        pid: 3,
        requestedMB: 96,
        allocatedMB: 128,
        frames: [3, 4],
        internalFragmentationMB: 32,
      }),
      fixtureEvent(9, 1, "process:created", { process: processes[3]! }),
      fixtureEvent(10, 1, "memory:allocated", {
        pid: 4,
        requestedMB: 128,
        allocatedMB: 128,
        frames: [5, 6],
        internalFragmentationMB: 0,
      }),
      fixtureEvent(11, 1, "process:created", { process: processes[4]! }),
      fixtureEvent(12, 1, "memory:allocated", {
        pid: 5,
        requestedMB: 128,
        allocatedMB: 128,
        frames: [7, 8],
        internalFragmentationMB: 0,
      }),
      fixtureEvent(13, 1, "process:dispatched", {
        pid: 1,
        algorithm: "ROUND_ROBIN",
        quantumTicks: DEFAULT_QUANTUM_TICKS,
      }),
      fixtureEvent(14, 5, "process:preempted", { pid: 1, reason: "quantum" }),
      fixtureEvent(15, 5, "process:dispatched", {
        pid: 2,
        algorithm: "ROUND_ROBIN",
        quantumTicks: DEFAULT_QUANTUM_TICKS,
      }),
      fixtureEvent(16, 9, "process:preempted", { pid: 2, reason: "quantum" }),
      fixtureEvent(17, 9, "process:dispatched", {
        pid: 3,
        algorithm: "ROUND_ROBIN",
        quantumTicks: DEFAULT_QUANTUM_TICKS,
      }),
      fixtureEvent(18, 12, "kernel:log", {
        level: "info",
        source: "scheduler",
        message: "Round Robin dispatched PID 1; 4 processes remain ready.",
      }),
      fixtureEvent(19, 12, "kernel:log", {
        level: "info",
        source: "memory",
        message: "9 of 16 frames are resident; 7 frames remain free.",
      }),
      fixtureEvent(20, 12, "kernel:tick", {
        tick: 12,
        runningPid: 1,
        eventCount: 0,
      }),
    ],
  };
}

function memoryPressureFixture(): MockScenarioFixture {
  const tick = 30;
  const processes: ProcessSnapshot[] = [
    makeProcess({
      pid: 1,
      kind: "task-manager",
      name: "Task Manager",
      state: "READY",
      cpuTicks: 18,
      waitTicks: 7,
    }),
    makeProcess({
      pid: 2,
      kind: "calculator",
      name: "Calculator",
      state: "READY",
      cpuTicks: 12,
      waitTicks: 9,
    }),
    makeProcess({
      pid: 3,
      kind: "terminal",
      name: "Terminal",
      state: "READY",
      cpuTicks: 15,
      waitTicks: 8,
    }),
    makeProcess({
      pid: 4,
      kind: "notepad",
      name: "Notepad",
      state: "READY",
      residentPages: 1,
      swappedPages: 1,
      cpuTicks: 10,
      waitTicks: 11,
    }),
    makeProcess({
      pid: 5,
      kind: "files",
      name: "File Explorer",
      state: "READY",
      cpuTicks: 9,
      waitTicks: 12,
    }),
    makeProcess({
      pid: 6,
      kind: "memory-leak",
      name: "Memory Leak",
      state: "RUNNING",
      memoryRequestedMB: 192,
      residentPages: 2,
      swappedPages: 1,
      cpuTicks: 6,
      waitTicks: 1,
    }),
    makeProcess({
      pid: 7,
      kind: "terminal",
      name: "Terminal 2",
      state: "READY",
      cpuTicks: 4,
      waitTicks: 6,
    }),
    makeProcess({
      pid: 8,
      kind: "notepad",
      name: "Notepad 2",
      state: "READY",
      cpuTicks: 3,
      waitTicks: 7,
    }),
    makeProcess({
      pid: 9,
      kind: "calculator",
      name: "Calculator 2",
      state: "READY",
      cpuTicks: 2,
      waitTicks: 8,
    }),
  ];

  const frames = makeFrames([
    { pid: 1, pages: 2, loadTick: 1 },
    { pid: 2, pages: 1, loadTick: 2 },
    { pid: 3, pages: 2, loadTick: 3 },
    { pid: 4, pages: 1, loadTick: 4, lastAccessTick: 24 },
    { pid: 5, pages: 2, loadTick: 5 },
    { pid: 6, pages: 2, loadTick: 6, lastAccessTick: 28 },
    { pid: 7, pages: 2, loadTick: 7 },
    { pid: 8, pages: 2, loadTick: 8 },
    { pid: 9, pages: 1, loadTick: 9 },
  ]);

  return {
    name: "memory-pressure",
    description:
      "Nine processes fill 15 frames; two pages are swapped out and one frame is free.",
    snapshot: makeSnapshot({
      tick,
      processes,
      scheduler: {
        algorithm: DEFAULT_SCHEDULER,
        readyQueue: [1, 2, 3, 4, 5, 7, 8, 9],
        currentPid: 6,
      },
      memory: makeMemory({
        frames,
        swappedMB: 128,
        pageFaults: 7,
        swapsOut: 2,
        swapsIn: 2,
        internalFragmentationMB: 96,
      }),
      resources: makeResources(),
      deadlock: makeDeadlock(),
      stats: makeStats({
        processesCreated: 9,
        contextSwitches: 12,
        cpuBusyTicks: 26,
        cpuIdleTicks: 4,
        pageFaults: 7,
        swapsOut: 2,
        swapsIn: 2,
        averageWaitTicks: 7.5,
        averageTurnaroundTicks: 0,
      }),
      timeline: makeTimeline(tick, [6, 2, 4, 3, 5, 1, 9, 6, 7, 8, 1, 2]),
      lastEventSeq: 10,
    }),
    events: [
      ...bootEvents(0),
      fixtureEvent(3, 18, "memory:page-fault", {
        pid: 4,
        virtualPage: 1,
        frame: 12,
        evicted: { pid: 7, virtualPage: 0, frame: 12 },
      }),
      fixtureEvent(4, 18, "memory:page-swapped-out", {
        pid: 7,
        virtualPage: 0,
        frame: 12,
        swapSlot: 0,
        policy: "FIFO",
      }),
      fixtureEvent(5, 18, "memory:page-swapped-in", {
        pid: 4,
        virtualPage: 1,
        frame: 13,
        swapSlot: 1,
      }),
      fixtureEvent(6, 24, "memory:page-swapped-out", {
        pid: 4,
        virtualPage: 1,
        frame: 13,
        swapSlot: 1,
        policy: "FIFO",
      }),
      fixtureEvent(7, 28, "memory:page-fault", {
        pid: 6,
        virtualPage: 2,
        frame: 14,
        evicted: null,
      }),
      fixtureEvent(8, 30, "kernel:log", {
        level: "warn",
        source: "memory",
        message:
          "FIFO evicted PID 4 page 1 to swap slot 1; 15/16 frames remain used.",
      }),
      fixtureEvent(9, 30, "kernel:log", {
        level: "warn",
        source: "memory",
        message:
          "Memory pressure: 128 MB swapped out. Next allocation may trigger OOM.",
      }),
      fixtureEvent(10, 30, "kernel:tick", {
        tick: 30,
        runningPid: 6,
        eventCount: 0,
      }),
    ],
  };
}

function deadlockFixture(): MockScenarioFixture {
  const tick = 40;
  const processes: ProcessSnapshot[] = [
    makeProcess({
      pid: 1,
      kind: "task-manager",
      name: "Task Manager",
      state: "READY",
      cpuTicks: 22,
      waitTicks: 12,
    }),
    makeProcess({
      pid: 2,
      kind: "calculator",
      name: "Calculator",
      state: "READY",
      cpuTicks: 16,
      waitTicks: 14,
    }),
    makeProcess({
      pid: 3,
      kind: "terminal",
      name: "Terminal",
      state: "READY",
      cpuTicks: 19,
      waitTicks: 13,
    }),
    makeProcess({
      pid: 4,
      kind: "notepad",
      name: "Notepad",
      state: "READY",
      cpuTicks: 14,
      waitTicks: 15,
    }),
    makeProcess({
      pid: 5,
      kind: "files",
      name: "File Explorer",
      state: "READY",
      cpuTicks: 13,
      waitTicks: 16,
    }),
    makeProcess({
      pid: 6,
      kind: "deadlock-a",
      name: "Deadlock A",
      state: "WAITING",
      heldResources: ["R1"],
      waitingFor: {
        kind: "resource",
        resourceId: "R2",
        holderPid: 7,
        queuePosition: 0,
      },
      cpuTicks: 4,
      waitTicks: 9,
      lastTransitionTick: 39,
    }),
    makeProcess({
      pid: 7,
      kind: "deadlock-b",
      name: "Deadlock B",
      state: "WAITING",
      heldResources: ["R2"],
      waitingFor: {
        kind: "resource",
        resourceId: "R1",
        holderPid: 6,
        queuePosition: 0,
      },
      cpuTicks: 3,
      waitTicks: 8,
      lastTransitionTick: 39,
    }),
  ];

  const frames = makeFrames([
    { pid: 1, pages: 2, loadTick: 1 },
    { pid: 2, pages: 1, loadTick: 2 },
    { pid: 3, pages: 2, loadTick: 3 },
    { pid: 4, pages: 2, loadTick: 4 },
    { pid: 5, pages: 2, loadTick: 5 },
    { pid: 6, pages: 1, loadTick: 36 },
    { pid: 7, pages: 1, loadTick: 37 },
  ]);

  return {
    name: "deadlock",
    description:
      "Deadlock A holds R1 and waits for R2; Deadlock B holds R2 and waits for R1.",
    snapshot: makeSnapshot({
      tick,
      processes,
      scheduler: {
        algorithm: DEFAULT_SCHEDULER,
        readyQueue: [1, 2, 3, 4, 5],
        currentPid: null,
      },
      memory: makeMemory({
        frames,
        internalFragmentationMB: 64,
        pageFaults: 3,
      }),
      resources: makeResources({
        R1: { holders: [6], waiters: [7] },
        R2: { holders: [7], waiters: [6] },
      }),
      deadlock: makeDeadlock({
        detected: true,
        cycle: [6, 7],
        resources: ["R1", "R2"],
        detectedAtTick: 39,
        freezeUntilTick: 42,
        victimPid: 7,
      }),
      stats: makeStats({
        processesCreated: 7,
        contextSwitches: 9,
        cpuBusyTicks: 34,
        cpuIdleTicks: 6,
        pageFaults: 3,
        deadlocksDetected: 1,
        averageWaitTicks: 12,
        averageTurnaroundTicks: 0,
      }),
      timeline: makeTimeline(tick, [1, 2, 3, 4, 5, null, null, null, null]),
      lastEventSeq: 13,
    }),
    events: [
      ...bootEvents(0),
      fixtureEvent(3, 36, "process:created", { process: processes[5]! }),
      fixtureEvent(4, 36, "process:created", { process: processes[6]! }),
      fixtureEvent(5, 36, "resource:requested", {
        pid: 6,
        resourceId: "R1",
        granted: true,
        waiting: false,
      }),
      fixtureEvent(6, 36, "resource:granted", { pid: 6, resourceId: "R1" }),
      fixtureEvent(7, 37, "resource:requested", {
        pid: 7,
        resourceId: "R2",
        granted: true,
        waiting: false,
      }),
      fixtureEvent(8, 37, "resource:granted", { pid: 7, resourceId: "R2" }),
      fixtureEvent(9, 38, "resource:requested", {
        pid: 6,
        resourceId: "R2",
        granted: false,
        waiting: true,
      }),
      fixtureEvent(10, 38, "resource:requested", {
        pid: 7,
        resourceId: "R1",
        granted: false,
        waiting: true,
      }),
      fixtureEvent(11, 39, "deadlock:detected", {
        cycle: [6, 7],
        resources: ["R1", "R2"],
        freezeUntilTick: 42,
      }),
      fixtureEvent(12, 39, "kernel:log", {
        level: "error",
        source: "deadlock",
        message:
          "Deadlock detected: PID 6 holds R1 and waits for R2; PID 7 holds R2 and waits for R1.",
      }),
      fixtureEvent(13, 40, "kernel:tick", {
        tick: 40,
        runningPid: null,
        eventCount: 0,
      }),
    ],
  };
}

function recoveryFixture(): MockScenarioFixture {
  const tick = 43;
  const processes: ProcessSnapshot[] = [
    makeProcess({
      pid: 1,
      kind: "task-manager",
      name: "Task Manager",
      state: "READY",
      cpuTicks: 22,
      waitTicks: 14,
    }),
    makeProcess({
      pid: 2,
      kind: "calculator",
      name: "Calculator",
      state: "READY",
      cpuTicks: 16,
      waitTicks: 16,
    }),
    makeProcess({
      pid: 3,
      kind: "terminal",
      name: "Terminal",
      state: "READY",
      cpuTicks: 19,
      waitTicks: 15,
    }),
    makeProcess({
      pid: 4,
      kind: "notepad",
      name: "Notepad",
      state: "READY",
      cpuTicks: 14,
      waitTicks: 17,
    }),
    makeProcess({
      pid: 5,
      kind: "files",
      name: "File Explorer",
      state: "READY",
      cpuTicks: 13,
      waitTicks: 18,
    }),
    makeProcess({
      pid: 6,
      kind: "deadlock-a",
      name: "Deadlock A",
      state: "DONE",
      residentPages: 0,
      swappedPages: 0,
      cpuTicks: 4,
      waitTicks: 9,
      exitReason: "deadlock",
      exitCode: 139,
      finishedAtTick: 42,
      lastTransitionTick: 42,
    }),
    makeProcess({
      pid: 7,
      kind: "deadlock-b",
      name: "Deadlock B",
      state: "RUNNING",
      cpuTicks: 4,
      waitTicks: 8,
      lastTransitionTick: 43,
    }),
  ];

  const frames = makeFrames([
    { pid: 1, pages: 2, loadTick: 1 },
    { pid: 2, pages: 1, loadTick: 2 },
    { pid: 3, pages: 2, loadTick: 3 },
    { pid: 4, pages: 2, loadTick: 4 },
    { pid: 5, pages: 2, loadTick: 5 },
    { pid: 7, pages: 1, loadTick: 43 },
  ]);

  return {
    name: "recovery",
    description:
      "Deadlock recovery killed PID 6, released R1/R2, and resumed PID 7.",
    snapshot: makeSnapshot({
      tick,
      processes,
      scheduler: {
        algorithm: DEFAULT_SCHEDULER,
        readyQueue: [1, 2, 3, 4, 5],
        currentPid: 7,
      },
      memory: makeMemory({
        frames,
        internalFragmentationMB: 64,
        pageFaults: 3,
      }),
      resources: makeResources(),
      deadlock: makeDeadlock({
        detectedAtTick: 39,
        victimPid: 6,
        recoveredAtTick: 42,
      }),
      stats: makeStats({
        processesCreated: 7,
        processesCompleted: 1,
        contextSwitches: 10,
        cpuBusyTicks: 37,
        cpuIdleTicks: 6,
        pageFaults: 3,
        deadlocksDetected: 1,
        deadlocksRecovered: 1,
        averageWaitTicks: 12.6,
        averageTurnaroundTicks: 42,
      }),
      timeline: makeTimeline(tick, [1, 2, 3, 4, 5, null, null, null, 7, 1, 2, 7]),
      lastEventSeq: 10,
    }),
    events: [
      ...bootEvents(0),
      fixtureEvent(3, 39, "deadlock:detected", {
        cycle: [6, 7],
        resources: ["R1", "R2"],
        freezeUntilTick: 42,
      }),
      fixtureEvent(4, 42, "deadlock:recovered", {
        victimPid: 6,
        releasedResources: ["R1"],
        cycle: [6, 7],
      }),
      fixtureEvent(5, 42, "process:killed", {
        pid: 6,
        killedBy: "deadlock",
        exitCode: 139,
      }),
      fixtureEvent(6, 42, "resource:released", { pid: 6, resourceId: "R1" }),
      fixtureEvent(7, 42, "memory:freed", {
        pid: 6,
        freedMB: 64,
        frames: [12],
      }),
      fixtureEvent(8, 42, "kernel:log", {
        level: "warn",
        source: "deadlock",
        message:
          "Recovery killed PID 6 (lowest priority in the cycle) and released R1; PID 7 left the wait queue.",
      }),
      fixtureEvent(9, 43, "process:dispatched", {
        pid: 7,
        algorithm: "ROUND_ROBIN",
        quantumTicks: DEFAULT_QUANTUM_TICKS,
      }),
      fixtureEvent(10, 43, "kernel:tick", {
        tick: 43,
        runningPid: 7,
        eventCount: 0,
      }),
    ],
  };
}

/**
 * Build a fresh copy of every canned scenario. Callers may mutate the result
 * without affecting other tests or UI previews.
 */
export function createMockScenarios(): Record<MockScenarioName, MockScenarioFixture> {
  return {
    boot: bootFixture(),
    apps: appsFixture(),
    "memory-pressure": memoryPressureFixture(),
    deadlock: deadlockFixture(),
    recovery: recoveryFixture(),
  };
}
