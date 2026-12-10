export const PID_COLOR_COUNT = 12;

/** Stable colour slot for a PID across the timeline, memory, and graph. */
export function pidColorIndex(pid: number): number {
  return ((pid % PID_COLOR_COUNT) + PID_COLOR_COUNT) % PID_COLOR_COUNT;
}

export function pidColor(pid: number): string {
  return `var(--pid-color-${pidColorIndex(pid)})`;
}
