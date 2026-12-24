/**
 * Process control block (PCB) — INTERFACES.md §5, ARCHITECTURE.md §6.4.
 *
 * A PCB carries every `ProcessSnapshot` field plus the workload `idleTicks`
 * used for simulated I/O. The facade never exposes a PCB directly:
 * `toProcessSnapshot` clones it so the UI cannot mutate kernel state.
 */

import {
  type Pid,
  type ProcessKind,
  type ProcessSnapshot,
  type ProcessSummary,
  type Tick,
  type WaitReason,
} from "../../shared/contracts";
import { resolveWorkload } from "./workload";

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
  /** Simulated I/O wait length from the workload profile. */
  readonly idleTicks: number;
  /** Executed ticks between simulated memory accesses (F-049). */
  readonly memoryAccessEveryTicks: number;
  /** Running tick counter that drives the memory-access interval. */
  accessCounter: number;
  /**
   * File I/O requested while the process was off the CPU. The data has already
   * moved; the device latency is charged after its next executed tick.
   */
  pendingIo: "read" | "write" | null;
}

/**
 * Create a process in `NEW`. The process manager admits it to `READY` through
 * the normal transition helper so the lifecycle and events stay consistent.
 */
export function createPcb(input: CreatePcbInput): Pcb {
  const workload = resolveWorkload(input.kind, input);

  return {
    pid: input.pid,
    parentPid: input.parentPid ?? null,
    name: input.name ?? PROCESS_NAMES[input.kind],
    kind: input.kind,
    state: "NEW",
    priority: workload.priority,
    arrivalTick: input.tick,
    burstTicks: workload.burstTicks,
    remainingTicks: workload.burstTicks,
    quantumUsed: 0,
    memoryRequestedMB: workload.memoryMB,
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
    idleTicks: workload.idleTicks,
    memoryAccessEveryTicks: workload.memoryAccessEveryTicks,
    accessCounter: 0,
    pendingIo: null,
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
