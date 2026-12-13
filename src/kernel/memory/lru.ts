/**
 * LRU page replacement — FEATURES.md F-044, ARCHITECTURE.md §6.6.
 *
 * The victim is the resident page with the oldest `lastAccessTick`, updated by
 * every resident hit and every fault load. Frames are scanned in index order
 * and a later frame can only win with a strictly older access tick, so equal
 * ticks fall back to the lowest frame index. LRU has no state of its own
 * beyond the metadata kept on frames and pages, which is why `reset` is a
 * no-op: the memory manager clears the ticks when it clears the frames.
 */

import type { FrameIndex, FrameSnapshot } from "../../shared/contracts";
import type { PageReplacementPolicyImpl } from "./page-replacement";

export const lruPolicy: PageReplacementPolicyImpl = {
  policy: "LRU",

  selectVictim(frames: readonly FrameSnapshot[]): FrameIndex | null {
    let victim: FrameSnapshot | null = null;

    for (const frame of frames) {
      if (frame.ownerPid === null || frame.lastAccessTick === null) {
        continue;
      }

      if (
        victim === null ||
        victim.lastAccessTick === null ||
        frame.lastAccessTick < victim.lastAccessTick ||
        (frame.lastAccessTick === victim.lastAccessTick && frame.index < victim.index)
      ) {
        victim = frame;
      }
    }

    return victim === null ? null : victim.index;
  },

  reset(): void {
    // LRU keeps no mutable state of its own.
  },
};
