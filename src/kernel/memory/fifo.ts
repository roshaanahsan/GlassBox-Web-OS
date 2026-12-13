/**
 * FIFO page replacement — FEATURES.md F-043, ARCHITECTURE.md §6.6.
 *
 * The victim is the resident page with the oldest `loadTick`. Frames are
 * scanned in index order and a later frame can only win with a strictly older
 * load tick, so equal load ticks (every page loaded by the same allocation)
 * fall back to the lowest frame index. FIFO has no state of its own, which is
 * why `reset` is a no-op.
 */

import type { FrameSnapshot, FrameIndex } from "../../shared/contracts";
import type { PageReplacementPolicyImpl } from "./page-replacement";

export const fifoPolicy: PageReplacementPolicyImpl = {
  policy: "FIFO",

  selectVictim(frames: readonly FrameSnapshot[]): FrameIndex | null {
    let victim: FrameSnapshot | null = null;

    for (const frame of frames) {
      if (frame.ownerPid === null || frame.loadTick === null) {
        continue;
      }

      if (
        victim === null ||
        victim.loadTick === null ||
        frame.loadTick < victim.loadTick ||
        (frame.loadTick === victim.loadTick && frame.index < victim.index)
      ) {
        victim = frame;
      }
    }

    return victim === null ? null : victim.index;
  },

  reset(): void {
    // FIFO keeps no mutable state.
  },
};
