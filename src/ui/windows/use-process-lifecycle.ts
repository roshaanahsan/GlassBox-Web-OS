import { useEffect, useRef } from "react";

import type { KernelEvent, ProcessSnapshot } from "../../shared/contracts";
import {
  collectLifecycleSignals,
  processWindowDeaths,
} from "./process-lifecycle";
import { useWindowActions, useWindows } from "./use-windows";

/**
 * Keep window status in sync with the kernel — F-025.
 *
 * Event processing skips history that predates the desktop mount, then follows
 * the sequence forward. A reset rewinds the kernel sequence, so a lower newest
 * seq clears every window before the post-reset events are applied. Snapshot
 * reconciliation catches deaths whose event has already left the bounded log.
 */
export function useProcessLifecycle(
  processes: readonly ProcessSnapshot[],
  events: readonly KernelEvent[],
): void {
  const windows = useWindows();
  const actions = useWindowActions();
  const lastSeqRef = useRef<number | null>(null);

  // Declared before snapshot reconciliation so event-specific reasons win when
  // both paths observe the same death in one commit.
  useEffect(() => {
    const batch = collectLifecycleSignals(lastSeqRef.current, events);
    lastSeqRef.current = batch.lastSeq;

    if (batch.rewound) {
      // `kernel:reset` rewinds event sequence numbers and clears processes.
      actions.resetWindows();
    }

    for (const signal of batch.signals) {
      if (signal.type === "reset") {
        actions.resetWindows();
      } else {
        actions.terminateProcess(signal.pid, signal.reason);
      }
    }
  }, [actions, events]);

  useEffect(() => {
    for (const death of processWindowDeaths(windows, processes)) {
      actions.terminateProcess(death.pid, death.reason);
    }
  }, [actions, processes, windows]);
}
