/**
 * Deadlock cycle detection — FEATURES.md F-052, ARCHITECTURE.md §6.7.
 *
 * Single-instance resources make the wait-for graph exact: every cycle is a
 * real deadlock. The detector runs a deterministic white/grey/black DFS in
 * ascending PID order and returns the first cycle it closes, together with the
 * resources the cycle's processes are waiting on.
 *
 * The module is pure: it reads a `WaitForGraph` and returns a value. It never
 * emits, logs, or mutates kernel state; the facade owns detection bookkeeping
 * and the freeze.
 */

import type { Pid, ProcessSnapshot, ResourceId } from "../../shared/contracts";
import type { WaitForGraph } from "./wait-for-graph";

export interface DeadlockCycle {
  /** PIDs in wait order; the edge from the last PID closes the cycle. */
  cycle: Pid[];
  /** Resources waited on by the cycle, deduplicated in cycle order. */
  resources: ResourceId[];
}

const WHITE = 0;
const GREY = 1;
const BLACK = 2;

type Colour = typeof WHITE | typeof GREY | typeof BLACK;

/**
 * Return the first cycle reachable from the graph, or `null` when the graph is
 * acyclic. Starting from the lowest PID and following one edge per node makes
 * the result stable across runs.
 */
export function findDeadlock(graph: WaitForGraph): DeadlockCycle | null {
  const colour = new Map<Pid, Colour>();
  const path: Pid[] = [];

  function colourOf(pid: Pid): Colour {
    return colour.get(pid) ?? WHITE;
  }

  function visit(pid: Pid): Pid[] | null {
    colour.set(pid, GREY);
    path.push(pid);

    const next = graph.edges.get(pid);

    if (next !== undefined) {
      const nextColour = colourOf(next);

      if (nextColour === GREY) {
        // The edge points back into the current recursion path; everything
        // from that node onward forms the cycle.
        const start = path.indexOf(next);
        return path.slice(start === -1 ? 0 : start);
      }

      if (nextColour === WHITE) {
        const cycle = visit(next);

        if (cycle !== null) {
          return cycle;
        }
      }
    }

    path.pop();
    colour.set(pid, BLACK);
    return null;
  }

  for (const pid of graph.nodes) {
    if (colourOf(pid) !== WHITE) {
      continue;
    }

    const cycle = visit(pid);

    if (cycle !== null) {
      return { cycle, resources: resourcesOf(cycle, graph) };
    }
  }

  return null;
}

/** Resources waited on by the cycle, in cycle order and without duplicates. */
function resourcesOf(cycle: readonly Pid[], graph: WaitForGraph): ResourceId[] {
  const seen = new Set<ResourceId>();
  const resources: ResourceId[] = [];

  for (const pid of cycle) {
    const resourceId = graph.resources.get(pid);

    if (resourceId !== undefined && !seen.has(resourceId)) {
      seen.add(resourceId);
      resources.push(resourceId);
    }
  }

  return resources;
}

/**
 * Pick the recovery victim from the cycle using the documented order:
 * lowest priority (largest number), then youngest arrival, then highest PID.
 * Dead rows are ignored. Returns `null` when none of the cycle's processes
 * still exists.
 */
export function selectDeadlockVictim(
  cycle: readonly Pid[],
  processes: readonly ProcessSnapshot[],
): Pid | null {
  const inCycle = new Set(cycle);
  const candidates = processes.filter(
    (process) => process.state !== "DONE" && inCycle.has(process.pid),
  );

  candidates.sort(
    (left, right) =>
      right.priority - left.priority ||
      right.arrivalTick - left.arrivalTick ||
      right.pid - left.pid,
  );

  return candidates[0]?.pid ?? null;
}
