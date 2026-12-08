/**
 * Process control block (PCB) — INTERFACES.md §5, ARCHITECTURE.md §6.4.
 *
 * A PCB carries every `ProcessSnapshot` field plus the workload `idleTicks`
 * value that K-005 uses for simulated I/O. The facade never exposes a PCB
 * directly: `toProcessSnapshot` clones it so the UI cannot mutate kernel state.
 */

import { PRIORITY_MAX, PRIORITY_MIN } from "../../shared/constants";
import {
  DEFAULT_WORKLOAD_PROFILES,
  type Pid,
  type ProcessKind,
  type ProcessSnapshot,
  type ProcessSummary,
  type Tick,
  type WaitReason,
} from "../../shared/contracts";

export const PROCESS_NAMES: Record<ProcessKind, string> = {
  "task-manager": "Task Manager",
  calculator: "Calculator",
  terminal: "Terminal",
  notepad: "Notepad",
  files: "File Explorer",
  "memory-leak": "Memory Leak",
  "fork-bomb": "Fork Bomb",
  "fork-bomb-child": "Fork Bomb Child",
  "deadlock-a": "Deadlock A",
  "deadlock-b": "Deadlock B",
};

export interface CreatePcbInput {
  pid: Pid;
  kind: ProcessKind;
  tick: Tick;
  name?: string;
  priority?: number;
  memoryMB?: number;
  burstTicks?: number;
  idleTicks?: number;
  parentPid?: Pid | null;
}

export interface Pcb extends ProcessSnapshot {
  /** Simulated I/O wait length from the workload profile (K-005). */
  readonly idleTicks: number;
}

/** Clamp a requested priority into the `PRIORITY_MIN..PRIORITY_MAX` range. */
export function clampPriority(priority: number): number {
  if (!Number.isFinite(priority)) {
    return PRIORITY_MAX;
  }

  return Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, Math.trunc(priority)));
}

/**
 * Create a process in `NEW`. The process manager admits it to `READY` through
 * the normal transition helper so the lifecycle and events stay consistent.
 */
export function createPcb(input: CreatePcbInput): Pcb {
  const profile = DEFAULT_WORKLOAD_PROFILES[input.kind];
  const burstTicks = Math.max(
    1,
    Math.trunc(input.burstTicks ?? profile.burstTicks),
  );
  const memoryRequestedMB = Math.max(
    0,
    Math.trunc(input.memoryMB ?? profile.memoryMB),
  );

  return {
    pid: input.pid,
    parentPid: input.parentPid ?? null,
    name: input.name ?? PROCESS_NAMES[input.kind],
    kind: input.kind,
    state: "NEW",
    priority: clampPriority(input.priority ?? profile.priority),
    arrivalTick: input.tick,
    burstTicks,
    remainingTicks: burstTicks,
    quantumUsed: 0,
    memoryRequestedMB,
    residentPages: 0,
    swappedPages: 0,
    cpuTicks: 0,
    waitTicks: 0,
    heldResources: [],
    waitingFor: null,
    openFileCount: 0,
    exitReason: null,
    exitCode: null,
    finishedAtTick: null,
    lastTransitionTick: input.tick,
    idleTicks: Math.max(0, Math.trunc(input.idleTicks ?? profile.idleTicks)),
  };
}

/** Deep-copy a wait reason so snapshots never share mutable kernel objects. */
export function cloneWaitReason(wait: WaitReason | null): WaitReason | null {
  if (wait === null) {
    return null;
  }

  switch (wait.kind) {
    case "io":
      return { ...wait };
    case "resource":
      return { ...wait };
    case "child":
      return { ...wait };
    case "deadlock":
      return { ...wait, cycle: [...wait.cycle] };
  }
}

export function toProcessSnapshot(pcb: Pcb): ProcessSnapshot {
  return {
    pid: pcb.pid,
    parentPid: pcb.parentPid,
    name: pcb.name,
    kind: pcb.kind,
    state: pcb.state,
    priority: pcb.priority,
    arrivalTick: pcb.arrivalTick,
    burstTicks: pcb.burstTicks,
    remainingTicks: pcb.remainingTicks,
    quantumUsed: pcb.quantumUsed,
    memoryRequestedMB: pcb.memoryRequestedMB,
    residentPages: pcb.residentPages,
    swappedPages: pcb.swappedPages,
    cpuTicks: pcb.cpuTicks,
    waitTicks: pcb.waitTicks,
    heldResources: [...pcb.heldResources],
    waitingFor: cloneWaitReason(pcb.waitingFor),
    openFileCount: pcb.openFileCount,
    exitReason: pcb.exitReason,
    exitCode: pcb.exitCode,
    finishedAtTick: pcb.finishedAtTick,
    lastTransitionTick: pcb.lastTransitionTick,
  };
}

export function toProcessSummary(pcb: Pcb): ProcessSummary {
  return {
    pid: pcb.pid,
    name: pcb.name,
    state: pcb.state,
    priority: pcb.priority,
    memoryRequestedMB: pcb.memoryRequestedMB,
    cpuTicks: pcb.cpuTicks,
    heldResources: [...pcb.heldResources],
    waitingFor: cloneWaitReason(pcb.waitingFor),
  };
}
