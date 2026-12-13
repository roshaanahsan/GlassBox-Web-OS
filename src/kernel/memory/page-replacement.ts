/**
 * Page-replacement strategy contract — INTERFACES.md §7,
 * ARCHITECTURE.md §6.6.
 *
 * A strategy only chooses a victim frame from the frames it is given; the
 * memory manager owns the mutation, the swap slot, and the events. Keeping the
 * choice pure makes FIFO/LRU independently testable and lets K-012 swap the
 * policy at runtime without touching the page tables.
 */

import type {
  FrameIndex,
  FrameSnapshot,
  PageReplacementPolicy,
  Tick,
} from "../../shared/contracts";
import { fifoPolicy } from "./fifo";
import { lruPolicy } from "./lru";

export interface ReplacementContext {
  tick: Tick;
}

export interface PageReplacementPolicyImpl {
  readonly policy: PageReplacementPolicy;
  /**
   * Choose a resident victim frame, or `null` when none of the supplied frames
   * can be evicted. Free frames are ignored. Ties break by frame index so the
   * choice is deterministic.
   */
  selectVictim(frames: readonly FrameSnapshot[], context: ReplacementContext): FrameIndex | null;
  reset(): void;
}

/**
 * Map a contract policy to its implementation. The exhaustive switch keeps the
 * compiler honest if a future policy is added to `PageReplacementPolicy`.
 */
export function createPageReplacement(policy: PageReplacementPolicy): PageReplacementPolicyImpl {
  switch (policy) {
    case "FIFO":
      return fifoPolicy;
    case "LRU":
      return lruPolicy;
  }
}
