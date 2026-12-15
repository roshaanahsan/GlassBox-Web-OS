/**
 * Single validated entry point for every app operation — INTERFACES.md §12,
 * ARCHITECTURE.md §6.9.
 *
 * Dispatch owns the caller check, the mode transition, and the two syscall
 * events. Handlers own the semantics. The mode is `KERNEL` only while a
 * handler runs; `activeSyscall` is non-null for exactly the same interval, so
 * the snapshot can never show a stale kernel-mode row.
 */

import type {
  ActiveSyscallSnapshot,
  ExecutionMode,
  Pid,
  ProcessState,
  SyscallArgs,
  SyscallName,
  SyscallResult,
  Tick,
} from "../../shared/contracts";
import type { EventBus } from "../events/event-bus";
import type { KernelLogger } from "../events/logger";
import type { SyscallHandlers } from "./handlers";

/** The slice of the process manager dispatch needs to validate a caller. */
export interface SyscallProcessPort {
  get(pid: Pid): { state: ProcessState } | undefined;
}

export interface SyscallLayerDeps {
  bus: EventBus;
  now: () => Tick;
  logger: KernelLogger;
  process: SyscallProcessPort;
  handlers: SyscallHandlers;
}

export interface SyscallLayer {
  syscall<K extends SyscallName>(pid: Pid, name: K, args: SyscallArgs<K>): SyscallResult<K>;
  mode(): ExecutionMode;
  activeSyscall(): ActiveSyscallSnapshot | null;
  /** Return to USER mode; reset calls this so a failed run never stays KERNEL. */
  reset(): void;
}

export function createSyscallLayer(deps: SyscallLayerDeps): SyscallLayer {
  const { bus, now, logger, process, handlers } = deps;

  let mode: ExecutionMode = "USER";
  let activeSyscall: ActiveSyscallSnapshot | null = null;

  function setUserMode(): void {
    mode = "USER";
    activeSyscall = null;
    bus.emit(now(), "kernel:mode-changed", { mode: "USER", pid: null, syscall: null });
  }

  function syscall<K extends SyscallName>(
    pid: Pid,
    name: K,
    args: SyscallArgs<K>,
  ): SyscallResult<K> {
    const caller = process.get(pid);

    if (caller === undefined || caller.state === "DONE") {
      const message = `PID ${pid} does not exist or has exited.`;
      logger.warn("syscall", `Syscall "${String(name)}" rejected: ${message}`);
      return { ok: false, error: { code: "NOT_FOUND", message } };
    }

    bus.emit(now(), "syscall:entered", {
      pid,
      name,
      args: { ...(args as Record<string, unknown>) },
    });
    mode = "KERNEL";
    activeSyscall = { pid, name, startedTick: now() };
    bus.emit(now(), "kernel:mode-changed", { mode: "KERNEL", pid, syscall: name });

    let result: SyscallResult<K>;

    try {
      result = handlers.execute(pid, name, args);
    } finally {
      // A handler must never leave the machine in KERNEL mode, even if a bug
      // throws: restore USER before the exception continues.
      setUserMode();
    }

    bus.emit(now(), "syscall:exited", {
      pid,
      name,
      result: result.ok ? (result.outcome === "blocked" ? "blocked" : "ok") : "error",
      errorCode: result.ok ? null : result.error.code,
    });

    if (!result.ok) {
      logger.warn(
        "syscall",
        `Syscall "${String(name)}" by PID ${pid} failed: ${result.error.code} — ${result.error.message}`,
      );
    } else if (result.outcome === "blocked") {
      logger.info("syscall", `PID ${pid} blocked in "${String(name)}" until its I/O completes.`);
    }

    return result;
  }

  return {
    syscall,
    mode: () => mode,
    activeSyscall: () => activeSyscall,
    reset: () => {
      mode = "USER";
      activeSyscall = null;
    },
  };
}
