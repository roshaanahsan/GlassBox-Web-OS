/**
 * Syscall handlers — INTERFACES.md §12.2.
 *
 * Every app operation lands here after dispatch has validated the caller. Each
 * handler owns one semantic rule set; expected failures return typed errors and
 * never throw. File reads and writes stay synchronous for the data — the
 * process then waits `FILE_IO_LATENCY_TICKS` before it is ready again, which is
 * the documented I/O model.
 */

import {
  type FileHandle,
  type Pid,
  type ProcessKind,
  type ResourceId,
  type SyscallArgs,
  type SyscallData,
  type SyscallName,
  type SyscallResult,
  type Tick,
} from "../../shared/contracts";
import type { KernelLogger } from "../events/logger";
import type { FileSystem, OpenMode } from "../fs/file-system";
import type { MemoryManager } from "../memory/memory-manager";
import type { Pcb } from "../process/pcb";
import type { ProcessManager } from "../process/process-manager";
import { DEFAULT_WORKLOAD_PROFILES } from "../process/workload";
import type { ResourceManager } from "../resources/resource-manager";
import {
  fail,
  isInteger,
  isNonNegativeNumber,
  isPositiveInteger,
  isPositiveNumber,
  notImplemented,
  ok,
} from "./errors";

export interface SyscallHandlerDeps {
  process: ProcessManager;
  memory: MemoryManager;
  resources: ResourceManager;
  filesystem: FileSystem;
  now: () => Tick;
  logger: KernelLogger;
  fileIoLatencyTicks: number;
  /**
   * Runs after a resource request so the facade can rebuild the wait-for graph
   * and reports a cycle at the request that closes it.
   */
  afterResourceRequest?: () => void;
}

export interface SyscallHandlers {
  execute<K extends SyscallName>(pid: Pid, name: K, args: SyscallArgs<K>): SyscallResult<K>;
}

const RESOURCE_IDS: readonly ResourceId[] = ["R1", "R2", "R3"];

function isProcessKind(value: unknown): value is ProcessKind {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(DEFAULT_WORKLOAD_PROFILES, value)
  );
}

function isResourceId(value: unknown): value is ResourceId {
  return typeof value === "string" && (RESOURCE_IDS as readonly string[]).includes(value);
}

function isOpenMode(value: unknown): value is OpenMode {
  return value === "r" || value === "w" || value === "rw";
}

function isHandle(value: unknown): value is FileHandle {
  return isPositiveInteger(value);
}

function isPath(value: unknown): value is string {
  return typeof value === "string";
}

export function createSyscallHandlers(deps: SyscallHandlerDeps): SyscallHandlers {
  const { process, memory, resources, filesystem, now, logger } = deps;

  /** Validate that the caller is live; dispatch normally does this first. */
  function live(pid: Pid): Pcb | null {
    const pcb = process.get(pid);

    return pcb === undefined || pcb.state === "DONE" ? null : pcb;
  }

  /**
   * Park the caller for simulated I/O and return the documented `blocked`
   * result. Only a RUNNING process can block; anything else is a state error.
   */
  function blockForIo<K extends SyscallName>(
    pcb: Pcb,
    operation: "read" | "write" | "sleep",
    wakeAtTick: Tick,
    data: SyscallData<K>,
  ): SyscallResult<K> {
    if (pcb.state !== "RUNNING") {
      return fail(
        "INVALID_STATE",
        `PID ${pcb.pid} is ${pcb.state}; only a RUNNING process can perform blocking I/O.`,
      );
    }

    pcb.waitingFor = { kind: "io", operation, wakeAtTick };

    if (!process.transition(pcb.pid, "WAITING", "yield")) {
      pcb.waitingFor = null;
      return fail("INVALID_STATE", `PID ${pcb.pid} could not enter WAITING.`);
    }

    return ok<K>(data, "blocked");
  }

  /**
   * File I/O from a process that is not on the CPU — F-062. A person can press
   * Save at any moment, so the transfer completes now and the kernel charges the
   * device latency once the scheduler next runs the process. READY never jumps
   * straight to WAITING, so the state machine stays exactly as documented.
   */
  function deferIo<K extends "read" | "write">(
    pcb: Pcb,
    operation: K,
    data: SyscallData<K>,
  ): SyscallResult<K> {
    pcb.pendingIo = operation;
    return ok<K>(data);
  }

  function execute<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K> {
    const pcb = live(pid);

    if (pcb === null) {
      return fail("NOT_FOUND", `PID ${pid} does not exist or has exited.`);
    }

    switch (name) {
      case "spawn": {
        const {
          kind,
          name: requestedName,
          priority,
          memoryMB,
          burstTicks,
          idleTicks,
        } = args as SyscallArgs<"spawn">;

        if (!isProcessKind(kind)) {
          return fail("INVALID_ARGUMENT", `Unknown process kind "${String(kind)}".`);
        }

        if (requestedName !== undefined && typeof requestedName !== "string") {
          return fail("INVALID_ARGUMENT", "spawn name must be a string.");
        }

        if (priority !== undefined && !isInteger(priority)) {
          return fail("INVALID_ARGUMENT", "spawn priority must be an integer.");
        }

        if (memoryMB !== undefined && !isNonNegativeNumber(memoryMB)) {
          return fail("INVALID_ARGUMENT", "spawn memoryMB must be a non-negative number.");
        }

        if (burstTicks !== undefined && !isPositiveInteger(burstTicks)) {
          return fail("INVALID_ARGUMENT", "spawn burstTicks must be a positive integer.");
        }

        if (idleTicks !== undefined && !isNonNegativeNumber(idleTicks)) {
          return fail("INVALID_ARGUMENT", "spawn idleTicks must be a non-negative number.");
        }

        const result = process.spawn(kind, {
          ...(requestedName !== undefined ? { name: requestedName } : {}),
          ...(priority !== undefined ? { priority } : {}),
          ...(memoryMB !== undefined ? { memoryMB } : {}),
          ...(burstTicks !== undefined ? { burstTicks } : {}),
          ...(idleTicks !== undefined ? { idleTicks } : {}),
          parentPid: pid,
        });

        return (
          result.ok ? ok<"spawn">({ pid: result.pid }) : { ok: false, error: result.error }
        ) as SyscallResult<K>;
      }

      case "exit": {
        const { code } = args as SyscallArgs<"exit">;
        const exitCode = code ?? 0;

        if (!isInteger(exitCode) || exitCode < 0) {
          return fail("INVALID_ARGUMENT", "exit code must be a non-negative integer.");
        }

        return process.exit(pid, "normal", exitCode) as SyscallResult<K>;
      }

      case "kill": {
        const { pid: targetPid } = args as SyscallArgs<"kill">;

        if (!isPositiveInteger(targetPid)) {
          return fail("INVALID_ARGUMENT", "kill needs a positive PID.");
        }

        return process.kill(targetPid, "user") as SyscallResult<K>;
      }

      case "yield": {
        if (pcb.state !== "RUNNING") {
          return fail(
            "INVALID_STATE",
            `PID ${pid} is ${pcb.state}; only a RUNNING process can yield.`,
          );
        }

        process.transition(pid, "READY", "yield");
        return ok<"yield">(null) as SyscallResult<K>;
      }

      case "sleep": {
        const { ticks } = args as SyscallArgs<"sleep">;

        if (!isPositiveInteger(ticks)) {
          return fail("INVALID_ARGUMENT", "sleep needs a positive whole number of ticks.");
        }

        return blockForIo<"sleep">(pcb, "sleep", now() + ticks, null) as SyscallResult<K>;
      }

      case "alloc": {
        const { mb } = args as SyscallArgs<"alloc">;

        if (!isPositiveNumber(mb)) {
          return fail("INVALID_ARGUMENT", "alloc needs a positive number of megabytes.");
        }

        const result = memory.grow(pid, mb);

        if (!result.ok) {
          return { ok: false, error: result.error } as SyscallResult<K>;
        }

        pcb.memoryRequestedMB += mb;

        return ok<"alloc">({
          allocatedMB: result.allocatedMB,
          frames: [...result.frames],
          internalFragmentationMB: result.internalFragmentationMB,
        }) as SyscallResult<K>;
      }

      case "free": {
        const { mb } = args as SyscallArgs<"free">;

        if (!isPositiveNumber(mb)) {
          return fail("INVALID_ARGUMENT", "free needs a positive number of megabytes.");
        }

        const result = memory.shrink(pid, mb);
        pcb.memoryRequestedMB = Math.max(0, pcb.memoryRequestedMB - mb);

        return ok<"free">({
          freedMB: result.freedMB,
          frames: [...result.frames],
        }) as SyscallResult<K>;
      }

      case "open": {
        const { path, mode } = args as SyscallArgs<"open">;

        if (!isPath(path) || !isOpenMode(mode)) {
          return fail("INVALID_ARGUMENT", "open needs an absolute path and mode r, w, or rw.");
        }

        return filesystem.open(pid, path, mode) as SyscallResult<K>;
      }

      case "read": {
        const { handle, bytes } = args as SyscallArgs<"read">;

        if (!isHandle(handle)) {
          return fail("INVALID_ARGUMENT", "read needs a positive handle.");
        }

        if (bytes !== undefined && (!isInteger(bytes) || bytes < 0)) {
          return fail("INVALID_ARGUMENT", "read bytes must be a non-negative integer.");
        }

        const result = filesystem.read(pid, handle, bytes);

        if (!result.ok) {
          return result as SyscallResult<K>;
        }

        if (pcb.state !== "RUNNING") {
          return deferIo<"read">(pcb, "read", result.data) as SyscallResult<K>;
        }

        return blockForIo<"read">(
          pcb,
          "read",
          now() + deps.fileIoLatencyTicks,
          result.data,
        ) as SyscallResult<K>;
      }

      case "write": {
        const { handle, data } = args as SyscallArgs<"write">;

        if (!isHandle(handle) || typeof data !== "string") {
          return fail("INVALID_ARGUMENT", "write needs a positive handle and string data.");
        }

        const result = filesystem.write(pid, handle, data);

        if (!result.ok) {
          return result as SyscallResult<K>;
        }

        if (pcb.state !== "RUNNING") {
          return deferIo<"write">(pcb, "write", result.data) as SyscallResult<K>;
        }

        return blockForIo<"write">(
          pcb,
          "write",
          now() + deps.fileIoLatencyTicks,
          result.data,
        ) as SyscallResult<K>;
      }

      case "close": {
        const { handle } = args as SyscallArgs<"close">;

        if (!isHandle(handle)) {
          return fail("INVALID_ARGUMENT", "close needs a positive handle.");
        }

        return filesystem.close(pid, handle) as SyscallResult<K>;
      }

      case "readdir": {
        const { path } = args as SyscallArgs<"readdir">;

        if (!isPath(path)) {
          return fail("INVALID_ARGUMENT", "readdir needs a string path.");
        }

        return filesystem.readdir(path) as SyscallResult<K>;
      }

      case "stat": {
        const { path } = args as SyscallArgs<"stat">;

        if (!isPath(path)) {
          return fail("INVALID_ARGUMENT", "stat needs a string path.");
        }

        return filesystem.stat(path) as SyscallResult<K>;
      }

      case "mkdir": {
        const { path } = args as SyscallArgs<"mkdir">;

        if (!isPath(path)) {
          return fail("INVALID_ARGUMENT", "mkdir needs a string path.");
        }

        return filesystem.mkdir(pid, path) as SyscallResult<K>;
      }

      case "unlink": {
        const { path } = args as SyscallArgs<"unlink">;

        if (!isPath(path)) {
          return fail("INVALID_ARGUMENT", "unlink needs a string path.");
        }

        return filesystem.unlink(pid, path) as SyscallResult<K>;
      }

      case "requestResource": {
        const { resourceId } = args as SyscallArgs<"requestResource">;

        if (!isResourceId(resourceId)) {
          return fail("INVALID_ARGUMENT", `Unknown resource "${String(resourceId)}".`);
        }

        if (pcb.state !== "RUNNING") {
          return fail(
            "INVALID_STATE",
            `PID ${pid} is ${pcb.state}; only a RUNNING process can request a resource.`,
          );
        }

        const result = resources.request(pid, resourceId);

        if (result.ok) {
          deps.afterResourceRequest?.();
        }

        return result as SyscallResult<K>;
      }

      case "releaseResource": {
        const { resourceId } = args as SyscallArgs<"releaseResource">;

        if (!isResourceId(resourceId)) {
          return fail("INVALID_ARGUMENT", `Unknown resource "${String(resourceId)}".`);
        }

        return resources.release(pid, resourceId) as SyscallResult<K>;
      }

      case "listProcesses": {
        return ok<"listProcesses">({
          processes: process.summaries().filter((row) => row.state !== "DONE"),
        }) as SyscallResult<K>;
      }

      case "getpid":
        return ok<"getpid">({ pid }) as SyscallResult<K>;

      case "gettime":
        return ok<"gettime">({ tick: now() }) as SyscallResult<K>;

      case "wait": {
        const { pid: childPid } = args as SyscallArgs<"wait">;

        if (!isPositiveInteger(childPid)) {
          return fail("INVALID_ARGUMENT", "wait needs a positive PID.");
        }

        const child = process.get(childPid);

        if (child === undefined) {
          return fail("NOT_FOUND", `PID ${childPid} does not exist.`);
        }

        if (child.state === "DONE") {
          return ok<"wait">({ childPid: child.pid, state: "DONE" }) as SyscallResult<K>;
        }

        if (pcb.state !== "RUNNING") {
          return fail(
            "INVALID_STATE",
            `PID ${pid} is ${pcb.state}; only a RUNNING process can wait.`,
          );
        }

        pcb.waitingFor = { kind: "child", childPid: child.pid };

        if (!process.transition(pid, "WAITING", "yield")) {
          pcb.waitingFor = null;
          return fail("INVALID_STATE", `PID ${pid} could not enter WAITING.`);
        }

        return ok<"wait">(
          { childPid: child.pid, state: child.state },
          "blocked",
        ) as SyscallResult<K>;
      }

      default:
        logger.warn("syscall", `Syscall "${String(name)}" is not known to this kernel.`);
        return {
          ok: false,
          error: notImplemented(`syscall "${String(name)}"`),
        } as SyscallResult<K>;
    }
  }

  return { execute };
}
