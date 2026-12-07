/**
 * Kernel configuration — INTERFACES.md §15.
 *
 * `createConfig` merges caller overrides over `DEFAULT_KERNEL_CONFIG` and
 * validates the result. Invalid configuration is a developer error, so it
 * throws at creation time instead of failing during a tick.
 */

import {
  DEFAULT_KERNEL_CONFIG,
  type AppKind,
  type KernelConfig,
  type PageReplacementPolicy,
  type SchedulerAlgorithm,
} from "../shared/contracts";

const SCHEDULERS: readonly SchedulerAlgorithm[] = ["ROUND_ROBIN", "PRIORITY", "SJF"];
const PAGE_POLICIES: readonly PageReplacementPolicy[] = ["FIFO", "LRU"];
const APP_KINDS: readonly AppKind[] = [
  "terminal",
  "notepad",
  "calculator",
  "files",
  "task-manager",
];

/**
 * Build a validated kernel configuration.
 *
 * The returned object is frozen so modules cannot mutate shared config state.
 */
export function createConfig(overrides: Partial<KernelConfig> = {}): KernelConfig {
  const config: KernelConfig = { ...DEFAULT_KERNEL_CONFIG, ...overrides };
  // Copy so the shared default array can never be mutated through a config.
  config.initialApps = [...config.initialApps];

  validateConfig(config);

  return Object.freeze(config);
}

function validateConfig(config: KernelConfig): void {
  assertNonEmptyString("version", config.version);
  assertNonEmptyString("contractVersion", config.contractVersion);
  assertNonNegativeInteger("seed", config.seed);
  assertPositiveNumber("tickMsAt1x", config.tickMsAt1x);

  assertPositiveInteger("frameSizeMB", config.frameSizeMB);
  assertPositiveInteger("memoryTotalMB", config.memoryTotalMB);
  assertNonNegativeInteger("swapTotalMB", config.swapTotalMB);

  if (config.memoryTotalMB % config.frameSizeMB !== 0) {
    invalid("memoryTotalMB", `divisible by frameSizeMB (${config.frameSizeMB})`);
  }
  if (config.swapTotalMB % config.frameSizeMB !== 0) {
    invalid("swapTotalMB", `divisible by frameSizeMB (${config.frameSizeMB})`);
  }

  assertPositiveInteger("maxProcesses", config.maxProcesses);
  assertPositiveInteger("defaultQuantumTicks", config.defaultQuantumTicks);
  assertPositiveInteger("eventHistoryLimit", config.eventHistoryLimit);
  assertPositiveInteger("cpuTimelineLimit", config.cpuTimelineLimit);
  assertNonNegativeInteger("doneRetentionTicks", config.doneRetentionTicks);
  assertNonNegativeInteger("fileIoLatencyTicks", config.fileIoLatencyTicks);
  assertNonNegativeInteger("deadlockFreezeTicks", config.deadlockFreezeTicks);

  if (!SCHEDULERS.includes(config.defaultScheduler)) {
    invalid("defaultScheduler", `one of ${SCHEDULERS.join(", ")}`);
  }
  if (!PAGE_POLICIES.includes(config.defaultPageReplacement)) {
    invalid("defaultPageReplacement", `one of ${PAGE_POLICIES.join(", ")}`);
  }

  for (const kind of config.initialApps) {
    if (!APP_KINDS.includes(kind)) {
      invalid("initialApps", `a list of known app kinds (found "${String(kind)}")`);
    }
  }
}

function assertNonEmptyString(field: string, value: string): void {
  if (typeof value !== "string" || value.trim() === "") {
    invalid(field, "a non-empty string");
  }
}

function assertPositiveNumber(field: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    invalid(field, "a positive number");
  }
}

function assertPositiveInteger(field: string, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    invalid(field, "a positive integer");
  }
}

function assertNonNegativeInteger(field: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    invalid(field, "a non-negative integer");
  }
}

function invalid(field: string, rule: string): never {
  throw new Error(`Invalid kernel configuration: "${field}" must be ${rule}.`);
}
