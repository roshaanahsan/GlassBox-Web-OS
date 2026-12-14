/**
 * Wait-for graph construction — FEATURES.md F-051, ARCHITECTURE.md §6.7.
 *
 * Every waiting process contributes exactly one outgoing edge to the process
 * that currently holds the resource it is queued on. Because every MVP resource
 * has capacity 1, one holder is enough. Building from the live resource table
 * (not from the `holderPid` captured when the process blocked) keeps an edge
 * correct after a release hands the resource to a new owner.
 *
 * The node order is PID ascending and the resource rows are read in ID order,
 * so the same state always produces the same graph.
 */

import type { Pid, ResourceId, ResourceSnapshot } from "../../shared/contracts";

export interface WaitForGraph {
  /** Waiting PID -> the PID currently holding the resource it waits for. */
  edges: ReadonlyMap<Pid, Pid>;
  /** Waiting PID -> the resource it is queued on. */
  resources: ReadonlyMap<Pid, ResourceId>;
  /** Every PID with an outgoing edge, ascending. */
  nodes: Pid[];
}

/**
 * Build the wait-for graph from one resource snapshot.
 *
 * A process that waits on a free resource has no edge; the resource manager
 * grants free resources immediately, so this only happens for malformed input.
 * If a process appears on more than one queue (not possible through `request`),
 * the first resource in ID order wins so the graph stays a function.
 */
export function buildWaitForGraph(snapshot: readonly ResourceSnapshot[]): WaitForGraph {
  const edges = new Map<Pid, Pid>();
  const resources = new Map<Pid, ResourceId>();
  const ordered = [...snapshot].sort((left, right) => left.id.localeCompare(right.id));

  for (const resource of ordered) {
    const holder = resource.holders[0];

    if (holder === undefined) {
      continue;
    }

    for (const waiter of resource.waiters) {
      if (edges.has(waiter)) {
        continue;
      }

      edges.set(waiter, holder);
      resources.set(waiter, resource.id);
    }
  }

  const nodes = [...edges.keys()].sort((left, right) => left - right);

  return { edges, resources, nodes };
}
