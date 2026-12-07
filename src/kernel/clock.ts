/**
 * Simulated integer clock — ARCHITECTURE.md §6.2 steps 1–2.
 *
 * The kernel has no timer and no wall clock. The runtime calls `tick()` at the
 * selected cadence, and one call advances the simulated machine by exactly one
 * integer tick. `boot()` and `reset()` both leave the clock booted at tick 0.
 */

export interface SimulatedClock {
  readonly booted: boolean;
  readonly tick: number;

  /** Boot at tick 0. Returns `false` when the clock was already booted. */
  boot(): boolean;

  /** Return to tick 0 and stay booted. */
  reset(): void;

  /**
   * Advance one tick. Returns `false` and changes nothing while the clock is
   * not booted, so a stray tick can never move an un-booted kernel.
   */
  advance(): boolean;
}

export function createClock(): SimulatedClock {
  let booted = false;
  let tick = 0;

  return {
    get booted() {
      return booted;
    },

    get tick() {
      return tick;
    },

    boot() {
      if (booted) {
        return false;
      }

      booted = true;
      tick = 0;
      return true;
    },

    reset() {
      booted = true;
      tick = 0;
    },

    advance() {
      if (!booted) {
        return false;
      }

      tick += 1;
      return true;
    },
  };
}
