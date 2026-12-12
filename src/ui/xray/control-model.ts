/**
 * Pure model for the simulation controls - U-018, FEATURES.md F-077..F-079.
 *
 * The view never guesses control state: pause, speed, scheduler, page policy,
 * and chaos availability all come from the runtime snapshot. Keeping the
 * formatting and guards here makes them testable without a DOM.
 */

import type {
  ActionResult,
  ChaosKind,
  KernelSnapshot,
  PageReplacementPolicy,
  SchedulerAlgorithm,
} from "../../shared/contracts";
import { delayForSpeed } from "../../runtime/clock-driver";
import type { SelectOption } from "../components/Select";

/** The subset of RuntimeActions the control surface needs. */
export interface ControlActions {
  pause(): void;
  resume(): void;
  step(): void;
  setSpeed(speed: number): void;
  setScheduler(algorithm: SchedulerAlgorithm): void;
  setPageReplacement(policy: PageReplacementPolicy): void;
  injectChaos(kind: ChaosKind): ActionResult;
}

export interface ChaosControl {
  kind: ChaosKind;
  label: string;
  disabled: boolean;
  reason: string | null;
}

export interface ChaosFeedback {
  tone: "success" | "error";
  message: string;
}

export const SPEED_STEP = 0.25;

export const SCHEDULER_OPTIONS: readonly SelectOption[] = [
  { value: "ROUND_ROBIN", label: "Round Robin (RR)" },
  { value: "PRIORITY", label: "Priority" },
  { value: "SJF", label: "Shortest Job First (SJF)" },
];

export const PAGE_REPLACEMENT_OPTIONS: readonly SelectOption[] = [
  { value: "FIFO", label: "FIFO - first in, first out" },
  { value: "LRU", label: "LRU - least recently used" },
];

export const CHAOS_LABELS: Record<ChaosKind, string> = {
  "memory-leak": "Memory Leak",
  "fork-bomb": "Fork Bomb",
  "force-deadlock": "Force Deadlock",
};

function formatDelay(delay: number): string {
  if (Number.isInteger(delay)) {
    return String(delay);
  }

  if (Number.isInteger(delay * 10)) {
    return delay.toFixed(1);
  }

  return `~${Math.round(delay)}`;
}

/** `1x - 500 ms/tick`, using the same delay function as the clock driver. */
export function formatSpeedLabel(speed: number): string {
  return `${speed}\u00d7 \u00b7 ${formatDelay(delayForSpeed(speed))} ms/tick`;
}

function hasActiveKind(kernel: KernelSnapshot, kind: ChaosKind): boolean {
  return kernel.processes.some((process) => process.kind === kind && process.state !== "DONE");
}

function resourceBusy(kernel: KernelSnapshot, id: "R1" | "R2"): boolean {
  const resource = kernel.resources.find((entry) => entry.id === id);

  return resource === undefined || resource.holders.length > 0 || resource.waiters.length > 0;
}

/**
 * Mirrors the mock and kernel guard rails so a button is disabled before a
 * click can fail. The returned reason explains why.
 */
export function chaosControls(kernel: KernelSnapshot): readonly ChaosControl[] {
  const memoryLeak = hasActiveKind(kernel, "memory-leak");
  const forkBomb = hasActiveKind(kernel, "fork-bomb");
  const deadlockHandled = kernel.deadlock.detected || kernel.deadlock.freezeUntilTick !== null;
  const resourcesBusy = resourceBusy(kernel, "R1") || resourceBusy(kernel, "R2");

  const bootReason = kernel.booted ? null : "Boot the kernel first.";

  return [
    {
      kind: "memory-leak",
      label: CHAOS_LABELS["memory-leak"],
      disabled: bootReason !== null || memoryLeak,
      reason: bootReason ?? (memoryLeak ? "A Memory Leak scenario is already active." : null),
    },
    {
      kind: "fork-bomb",
      label: CHAOS_LABELS["fork-bomb"],
      disabled: bootReason !== null || forkBomb,
      reason: bootReason ?? (forkBomb ? "A Fork Bomb scenario is already active." : null),
    },
    {
      kind: "force-deadlock",
      label: CHAOS_LABELS["force-deadlock"],
      disabled: bootReason !== null || deadlockHandled || resourcesBusy,
      reason:
        bootReason ??
        (deadlockHandled
          ? "A deadlock is already being handled."
          : resourcesBusy
            ? "R1 and R2 must both be free."
            : null),
    },
  ];
}

/** Run the host action and convert its ActionResult into UI feedback. */
export function feedbackForChaos(
  actions: Pick<ControlActions, "injectChaos">,
  kind: ChaosKind,
): ChaosFeedback {
  const label = CHAOS_LABELS[kind];
  const result = actions.injectChaos(kind);

  if (result.ok) {
    return {
      tone: "success",
      message: `${label} injected. Watch the kernel log for the scenario.`,
    };
  }

  return {
    tone: "error",
    message: result.error?.message ?? `${label} could not be injected.`,
  };
}

export function isSchedulerAlgorithm(value: string): value is SchedulerAlgorithm {
  return value === "ROUND_ROBIN" || value === "PRIORITY" || value === "SJF";
}

export function isPageReplacementPolicy(value: string): value is PageReplacementPolicy {
  return value === "FIFO" || value === "LRU";
}

export function applySpeed(
  actions: Pick<ControlActions, "setSpeed">,
  value: string | number,
): void {
  const speed = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(speed) || speed <= 0) {
    return;
  }

  actions.setSpeed(speed);
}

export function applyScheduler(actions: Pick<ControlActions, "setScheduler">, value: string): void {
  if (isSchedulerAlgorithm(value)) {
    actions.setScheduler(value);
  }
}

export function applyPageReplacement(
  actions: Pick<ControlActions, "setPageReplacement">,
  value: string,
): void {
  if (isPageReplacementPolicy(value)) {
    actions.setPageReplacement(value);
  }
}
