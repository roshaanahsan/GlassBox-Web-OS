/**
 * Narrative kernel log helper — FEATURES.md F-039, INTERFACES.md §13.
 *
 * The logger is a thin wrapper over the event bus so every decision a viewer
 * would ask about becomes a `kernel:log` event with the current tick.
 */

import type { KernelEventMap } from "../../shared/contracts";
import type { EventBus } from "./event-bus";

export type LogLevel = KernelEventMap["kernel:log"]["level"];

export interface KernelLogger {
  log(level: LogLevel, source: string, message: string): void;
  info(source: string, message: string): void;
  warn(source: string, message: string): void;
  error(source: string, message: string): void;
}

export function createLogger(bus: EventBus, getTick: () => number): KernelLogger {
  function log(level: LogLevel, source: string, message: string): void {
    bus.emit(getTick(), "kernel:log", { level, source, message });
  }

  return {
    log,
    info: (source, message) => log("info", source, message),
    warn: (source, message) => log("warn", source, message),
    error: (source, message) => log("error", source, message),
  };
}
