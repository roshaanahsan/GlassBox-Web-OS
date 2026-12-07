/**
 * Typed event bus with a bounded ring buffer — INTERFACES.md §13,
 * ARCHITECTURE.md §6.10.
 *
 * Every emitted event gets a unique, monotonically increasing `seq` that is
 * never reused, even after `clear()`. History is capped at `historyLimit` so
 * long sessions cannot grow without bound.
 */

import type {
  KernelEvent,
  KernelEventMap,
  KernelEventOf,
  KernelEventType,
  Tick,
  Unsubscribe,
} from "../../shared/contracts";

export interface EventBus {
  readonly historyLimit: number;
  readonly lastSeq: number;
  emit<T extends KernelEventType>(
    tick: Tick,
    type: T,
    payload: KernelEventMap[T],
  ): KernelEventOf<T>;
  getEvents(limit?: number): readonly KernelEvent[];
  subscribe(listener: (event: KernelEvent) => void): Unsubscribe;
  /** Drop all buffered events but keep `seq` monotonic. */
  clear(): void;
}

export function createEventBus(historyLimit: number): EventBus {
  if (!Number.isInteger(historyLimit) || historyLimit <= 0) {
    throw new Error(
      `Invalid event history limit: "${historyLimit}" must be a positive integer.`,
    );
  }

  const buffer: Array<KernelEvent | undefined> = new Array(historyLimit).fill(undefined);
  const listeners = new Set<(event: KernelEvent) => void>();

  let start = 0;
  let count = 0;
  let nextSeq = 1;

  function push(event: KernelEvent): void {
    if (count < historyLimit) {
      buffer[(start + count) % historyLimit] = event;
      count += 1;
      return;
    }

    buffer[start] = event;
    start = (start + 1) % historyLimit;
  }

  function toArray(): KernelEvent[] {
    const events: KernelEvent[] = [];

    for (let offset = 0; offset < count; offset += 1) {
      const event = buffer[(start + offset) % historyLimit];
      if (event !== undefined) {
        events.push(event);
      }
    }

    return events;
  }

  function emit<T extends KernelEventType>(
    tick: Tick,
    type: T,
    payload: KernelEventMap[T],
  ): KernelEventOf<T> {
    // TypeScript cannot correlate the generic payload with the final union
    // member, so the construction is asserted once here.
    const event = {
      seq: nextSeq,
      tick,
      type,
      payload,
    } as KernelEventOf<T>;

    nextSeq += 1;

    // Payloads are snapshots: freeze them so listeners cannot mutate history.
    Object.freeze(payload);
    Object.freeze(event);
    push(event);

    for (const listener of [...listeners]) {
      listener(event);
    }

    return event;
  }

  function getEvents(limit?: number): readonly KernelEvent[] {
    const events = toArray();

    if (limit === undefined) {
      return events;
    }
    if (!Number.isFinite(limit) || limit <= 0) {
      return [];
    }

    const requested = Math.floor(limit);
    return requested >= events.length ? events : events.slice(events.length - requested);
  }

  function subscribe(listener: (event: KernelEvent) => void): Unsubscribe {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  }

  function clear(): void {
    buffer.fill(undefined);
    start = 0;
    count = 0;
  }

  return {
    historyLimit,
    get lastSeq() {
      return nextSeq - 1;
    },
    emit,
    getEvents,
    subscribe,
    clear,
  };
}
