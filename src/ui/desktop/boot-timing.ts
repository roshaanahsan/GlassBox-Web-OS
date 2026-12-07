/**
 * Boot timing — FEATURES.md F-001.
 *
 * The animated boot lasts between one and two seconds. Reduced-motion users
 * still see the boot screen, but it is static and clears quickly instead of
 * playing a long sequence.
 */

export const BOOT_DURATION_MS = 1500;
export const REDUCED_MOTION_BOOT_DURATION_MS = 250;

export function getBootDurationMs(reducedMotion: boolean): number {
  return reducedMotion ? REDUCED_MOTION_BOOT_DURATION_MS : BOOT_DURATION_MS;
}
