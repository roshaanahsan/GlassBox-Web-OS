/**
 * Wall-clock tick driver — ARCHITECTURE.md §6.3, §8.6.
 *
 * The kernel has no timer. This driver owns the `setTimeout` chain and calls
 * `tick()` at the selected cadence. Pause clears the pending timer; step runs
 * exactly one tick while paused; speed changes the delay only.
 */

import {
  SPEED_DEFAULT,
  SPEED_MAX,
  SPEED_MIN,
  TICK_MS_AT_1X,
} from "../shared/constants";

/** Minimal timer surface so tests can drive the clock without wall-clock waits. */
export interface ClockTimers {
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

const defaultTimers: ClockTimers = {
  setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function clampSpeed(speed: number): number {
  if (Number.isNaN(speed)) {
    return SPEED_DEFAULT;
  }

  return Math.min(SPEED_MAX, Math.max(SPEED_MIN, speed));
}

export function delayForSpeed(speed: number, tickMsAt1x = TICK_MS_AT_1X): number {
  return tickMsAt1x / clampSpeed(speed);
}

export interface ClockDriver {
  readonly running: boolean;
  readonly speed: number;
  /** Start the timer chain. Idempotent while running. */
  start(): void;
  /** Resume a paused chain. Alias for `start()`. */
  resume(): void;
  /** Stop the timer chain and clear the pending timeout. */
  pause(): void;
  /** Run one tick while paused. Does nothing while running. */
  step(): void;
  /** Clamp the speed and reschedule with the new delay if running. */
  setSpeed(speed: number): void;
  dispose(): void;
}

export interface ClockDriverOptions {
  tick: () => void;
  speed?: number;
  tickMsAt1x?: number;
  timers?: ClockTimers;
}

export function createClockDriver(options: ClockDriverOptions): ClockDriver {
  const timers = options.timers ?? defaultTimers;
  const tickMsAt1x = options.tickMsAt1x ?? TICK_MS_AT_1X;

  let speed = clampSpeed(options.speed ?? SPEED_DEFAULT);
  let running = false;
  let disposed = false;
  let tickInProgress = false;
  let handle: unknown = null;

  function clearPending(): void {
    if (handle !== null) {
      timers.clearTimeout(handle);
      handle = null;
    }
  }

  function runTick(): void {
    if (tickInProgress || disposed) {
      return;
    }

    tickInProgress = true;
    try {
      options.tick();
    } finally {
      tickInProgress = false;
    }
  }

  function schedule(): void {
    if (!running || disposed || handle !== null) {
      return;
    }

    handle = timers.setTimeout(() => {
      handle = null;

      if (!running || disposed) {
        return;
      }

      try {
        runTick();
      } finally {
        schedule();
      }
    }, delayForSpeed(speed, tickMsAt1x));
  }

  function start(): void {
    if (disposed || running) {
      return;
    }

    running = true;
    schedule();
  }

  function resume(): void {
    start();
  }

  function pause(): void {
    if (disposed) {
      return;
    }

    running = false;
    clearPending();
  }

  function step(): void {
    if (disposed || running) {
      return;
    }

    runTick();
  }

  function setSpeed(nextSpeed: number): void {
    if (disposed) {
      return;
    }

    const next = clampSpeed(nextSpeed);
    if (next === speed) {
      return;
    }

    speed = next;
    if (running) {
      clearPending();
      schedule();
    }
  }

  function dispose(): void {
    if (disposed) {
      return;
    }

    disposed = true;
    running = false;
    clearPending();
  }

  return {
    get running() {
      return running;
    },
    get speed() {
      return speed;
    },
    start,
    resume,
    pause,
    step,
    setSpeed,
    dispose,
  };
}
