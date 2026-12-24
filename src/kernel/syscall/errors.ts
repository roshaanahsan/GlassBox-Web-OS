/**
 * Typed syscall results and argument guards — INTERFACES.md §12.
 *
 * Expected failures are values, never exceptions: every helper here returns a
 * `SyscallResult` the UI can render and the kernel can log. Only genuinely
 * impossible states (a broken invariant) may throw.
 */

import type {
  SyscallData,
  SyscallError,
  SyscallErrorCode,
  SyscallName,
  SyscallOutcome,
  SyscallResult,
} from "../../shared/contracts";

/** Build a successful result, completed unless the call blocked. */
export function ok<K extends SyscallName>(
  data: SyscallData<K>,
  outcome: SyscallOutcome = "completed",
): SyscallResult<K> {
  return { ok: true, data, outcome };
}

/** The failure half of `SyscallResult`, assignable to every syscall's result. */
export type SyscallFailure = { ok: false; error: SyscallError };

/** Build a typed error result. */
export function fail(
  code: SyscallErrorCode,
  message: string,
  details?: Record<string, unknown>,
): SyscallFailure {
  return {
    ok: false,
    error: details === undefined ? { code, message } : { code, message, details },
  };
}

/** The shared `NOT_IMPLEMENTED` error used by pending features and unknown names. */
export function notImplemented(feature: string): SyscallError {
  return {
    code: "NOT_IMPLEMENTED",
    message: `${feature} is not implemented yet; it arrives in a later kernel task.`,
  };
}

/** True for a finite integer. */
export function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value);
}

/** True for a finite integer greater than zero. */
export function isPositiveInteger(value: unknown): value is number {
  return isInteger(value) && value > 0;
}

/** True for a finite number greater than zero. */
export function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** True for a finite, non-negative number. */
export function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
