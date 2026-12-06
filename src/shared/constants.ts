/**
 * Shared contract constants — INTERFACES.md §3.
 *
 * This file is the canonical source of every fixed value used by both the
 * kernel and the UI. It is pure TypeScript: no React, DOM, or kernel imports.
 */

export const KERNEL_VERSION = "0.1.0";
export const CONTRACT_VERSION = "1.0.0";

export const TICK_MS_AT_1X = 500; // 2 ticks per second at 1x
export const SPEED_MIN = 0.25;
export const SPEED_MAX = 8;
export const SPEED_DEFAULT = 1;

export const MEMORY_TOTAL_MB = 1024;
export const FRAME_SIZE_MB = 64;
export const FRAME_COUNT = 16; // 1024 / 64
export const SWAP_TOTAL_MB = 2048;
export const SWAP_SLOT_COUNT = 32; // 2048 / 64

export const MAX_PROCESSES = 64;
export const DEFAULT_QUANTUM_TICKS = 4;
export const EVENT_HISTORY_LIMIT = 1000;
export const CPU_TIMELINE_LIMIT = 120;
export const DONE_RETENTION_TICKS = 20;
export const FILE_IO_LATENCY_TICKS = 2;
export const DEADLOCK_FREEZE_TICKS = 3;
export const MAX_FILE_SIZE_BYTES = 65_536;

export const PRIORITY_MIN = 0;
export const PRIORITY_MAX = 9;

export const DEFAULT_SCHEDULER = "ROUND_ROBIN" as const;
export const DEFAULT_PAGE_REPLACEMENT = "FIFO" as const;

export const CHAOS = {
  memoryLeak: { growthMB: 32, intervalTicks: 5 },
  forkBomb: { childrenPerSpawn: 2, intervalTicks: 2 },
  deadlock: { resources: ["R1", "R2"] as const },
} as const;
