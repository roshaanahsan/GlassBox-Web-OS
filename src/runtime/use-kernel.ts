import {
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  KernelEvent,
  Pid,
  ProcessSnapshot,
} from "../shared/contracts";
import { RuntimeActionsContext, RuntimeContext } from "./context";
import type { RuntimeActions, RuntimeController } from "./runtime-controller";

/** The X-Ray log caps its DOM at 200 rows; the hook keeps the same bound. */
export const DEFAULT_EVENT_HOOK_LIMIT = 200;

function useRuntime(): RuntimeController {
  const runtime = useContext(RuntimeContext);

  if (runtime === null) {
    throw new Error("Kernel hooks must be used inside <KernelProvider>.");
  }

  return runtime;
}

export function useSnapshot() {
  const runtime = useRuntime();

  return useSyncExternalStore(
    runtime.subscribe,
    runtime.getSnapshot,
    runtime.getSnapshot,
  );
}

/**
 * Action-only context. Components that call this hook do not subscribe to
 * snapshots and therefore do not re-render on every tick.
 */
export function useKernelActions(): RuntimeActions {
  const actions = useContext(RuntimeActionsContext);

  if (actions === null) {
    throw new Error("useKernelActions must be used inside <KernelProvider>.");
  }

  return actions;
}

function lastSeq(events: readonly KernelEvent[], fallback: number): number {
  const last = events.length > 0 ? events[events.length - 1] : undefined;
  return last?.seq ?? fallback;
}

/**
 * Subscribe to the kernel event stream, keeping only the newest `limit`
 * events. `lastSeq` prevents duplicate rows after a re-subscribe.
 */
export function useEvents(
  limit = DEFAULT_EVENT_HOOK_LIMIT,
): readonly KernelEvent[] {
  const runtime = useRuntime();
  const safeLimit = Math.max(1, Math.floor(limit));
  const [events, setEvents] = useState<readonly KernelEvent[]>(() =>
    runtime.getEvents(safeLimit),
  );
  const lastSeqRef = useRef(0);

  useEffect(() => {
    const initial = runtime.getEvents(safeLimit);
    lastSeqRef.current = lastSeq(initial, 0);
    setEvents(initial);

    return runtime.subscribeEvents((event) => {
      if (event.seq <= lastSeqRef.current) {
        return;
      }

      if (event.type === "kernel:reset") {
        const resetEvents = runtime.getEvents(safeLimit);
        lastSeqRef.current = lastSeq(resetEvents, event.seq);
        setEvents(resetEvents);
        return;
      }

      lastSeqRef.current = event.seq;
      setEvents((current) => {
        const next = [...current, event];
        return next.length > safeLimit
          ? next.slice(next.length - safeLimit)
          : next;
      });
    });
  }, [runtime, safeLimit]);

  return events;
}

export function useProcess(pid: Pid | null): ProcessSnapshot | null {
  const snapshot = useSnapshot();

  if (pid === null) {
    return null;
  }

  return (
    snapshot.kernel.processes.find((process) => process.pid === pid) ?? null
  );
}
