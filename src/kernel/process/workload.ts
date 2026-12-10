/**
 * Workload profiles and override resolution — INTERFACES.md §5.1,
 * ARCHITECTURE.md §6.4.
 *
 * The canonical profile table lives in the shared contract so the UI and the
 * mock kernel read the same values. This module adds the kernel-side lookup and
 * resolution rules: explicit spawn overrides win over the profile default, and
 * the resolved values are clamped so a bad request can never create a process
 * with a non-positive burst or a negative memory request.
 */

import { PRIORITY_MAX, PRIORITY_MIN } from "../../shared/constants";
import {
  DEFAULT_WORKLOAD_PROFILES,
  type ProcessKind,
  type WorkloadProfile,
} from "../../shared/contracts";

export { DEFAULT_WORKLOAD_PROFILES };

export interface WorkloadOverrides {
  priority?: number;
  memoryMB?: number;
  burstTicks?: number;
  idleTicks?: number;
}

export interface ResolvedWorkload {
  priority: number;
  burstTicks: number;
  memoryMB: number;
  idleTicks: number;
  memoryAccessEveryTicks: number;
}

/** Clamp a requested priority into the `PRIORITY_MIN..PRIORITY_MAX` range. */
export function clampPriority(priority: number): number {
  if (!Number.isFinite(priority)) {
    return PRIORITY_MAX;
  }

  return Math.min(PRIORITY_MAX, Math.max(PRIORITY_MIN, Math.trunc(priority)));
}

/** Return the immutable workload profile for a process kind. */
export function getWorkloadProfile(kind: ProcessKind): WorkloadProfile {
  return DEFAULT_WORKLOAD_PROFILES[kind];
}

/**
 * Resolve the effective workload for a spawn. Overrides are optional; missing
 * values fall back to the profile. `burstTicks` and `memoryAccessEveryTicks`
 * are at least 1, `idleTicks` and `memoryMB` are at least 0.
 */
export function resolveWorkload(
  kind: ProcessKind,
  overrides: WorkloadOverrides = {},
): ResolvedWorkload {
  const profile = getWorkloadProfile(kind);

  return {
    priority: clampPriority(overrides.priority ?? profile.priority),
    burstTicks: Math.max(1, Math.trunc(overrides.burstTicks ?? profile.burstTicks)),
    memoryMB: Math.max(0, Math.trunc(overrides.memoryMB ?? profile.memoryMB)),
    idleTicks: Math.max(0, Math.trunc(overrides.idleTicks ?? profile.idleTicks)),
    memoryAccessEveryTicks: Math.max(1, Math.trunc(profile.memoryAccessEveryTicks)),
  };
}
