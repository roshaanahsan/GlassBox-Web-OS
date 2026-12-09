import type { KernelStatsSnapshot } from "../../shared/contracts";

/**
 * CPU utilisation is cumulative busy ticks over busy plus idle ticks. Before
 * the first tick there is no denominator, so return null instead of inventing
 * a 0% reading.
 */
export function cpuUtilisationPercent(
  stats: KernelStatsSnapshot,
): number | null {
  const total = stats.cpuBusyTicks + stats.cpuIdleTicks;

  if (total <= 0) {
    return null;
  }

  return Math.round((stats.cpuBusyTicks / total) * 100);
}

export function formatPercent(value: number | null): string {
  return value === null ? "—" : `${value}%`;
}
