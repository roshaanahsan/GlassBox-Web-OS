import type {
  DeadlockSnapshot,
  Pid,
  ProcessSnapshot,
  ProcessState,
  ResourceId,
  ResourceSnapshot,
  Tick,
} from "../../shared/contracts";

/** Square SVG viewBox used at every panel width; CSS scales it down. */
export const GRAPH_VIEW_SIZE = 320;

const CENTER = GRAPH_VIEW_SIZE / 2;
const PROCESS_RING_RADIUS = 116;
const RESOURCE_RING_RADIUS = 46;

/** Half the side of a resource square node, in viewBox units. */
export const RESOURCE_NODE_HALF_SIZE = 20;

/**
 * One or two processes get a fixed diamond: processes left and right, R1 above,
 * R2 below, and the spare resource between them. Every edge has a clear path,
 * and a process keeps its place while the second one arrives.
 */
const DIAMOND_PROCESS_RADIUS = 25;
const DIAMOND_PROCESSES: readonly Point[] = [
  { x: 54, y: CENTER },
  { x: GRAPH_VIEW_SIZE - 54, y: CENTER },
];
const DIAMOND_RESOURCES: readonly Point[] = [
  { x: CENTER, y: 58 },
  { x: CENTER, y: GRAPH_VIEW_SIZE - 58 },
  { x: CENTER, y: CENTER },
];

/** Process labels are only drawn while they can stay legible. */
export const PROCESS_LABEL_LIMIT = 10;

export interface GraphProcess {
  pid: Pid;
  name: string;
  state: ProcessState | null;
  heldResources: ResourceId[];
  waitingFor: ResourceId | null;
  inCycle: boolean;
}

export interface GraphResource {
  id: ResourceId;
  name: string;
  holders: Pid[];
  waiters: Pid[];
  inCycle: boolean;
}

interface GraphEdgeBase {
  resourceId: ResourceId;
  pid: Pid;
  inCycle: boolean;
}

export type GraphEdge =
  (GraphEdgeBase & { kind: "assignment" }) | (GraphEdgeBase & { kind: "request" });

export interface DeadlockGraphModel {
  processes: GraphProcess[];
  resources: GraphResource[];
  edges: GraphEdge[];
  detected: boolean;
  detectedAtTick: Tick | null;
  freezeUntilTick: Tick | null;
  freezeRemaining: number;
  victimPid: Pid | null;
  recoveredAtTick: Tick | null;
  cyclePids: Pid[];
  cycleResources: ResourceId[];
}

export interface Point {
  x: number;
  y: number;
}

export interface DeadlockGraphLayout {
  processRadius: number;
  processPositions: ReadonlyMap<Pid, Point>;
  resourcePositions: ReadonlyMap<ResourceId, Point>;
}

/**
 * Build the graph exactly from the snapshot's resource holders and waiters.
 * Only processes that hold or wait for a resource are process nodes; the three
 * resource nodes are always present so the graph does not jump between ticks.
 */
export function buildDeadlockGraph(
  processes: readonly ProcessSnapshot[],
  resources: readonly ResourceSnapshot[],
  deadlock: DeadlockSnapshot,
  tick: Tick,
): DeadlockGraphModel {
  const processesByPid = new Map(processes.map((process) => [process.pid, process]));
  const cyclePids = deadlock.detected ? [...deadlock.cycle] : [];
  const cycleResources = deadlock.detected ? [...deadlock.resources] : [];
  const cyclePidSet = new Set(cyclePids);
  const cycleResourceSet = new Set(cycleResources);

  const involvedPids = new Set<Pid>();

  for (const resource of resources) {
    for (const pid of resource.holders) {
      involvedPids.add(pid);
    }
    for (const pid of resource.waiters) {
      involvedPids.add(pid);
    }
  }
  for (const pid of cyclePids) {
    involvedPids.add(pid);
  }

  const graphProcesses: GraphProcess[] = [...involvedPids]
    .sort((left, right) => left - right)
    .map((pid) => {
      const process = processesByPid.get(pid);
      const waitingFor = process?.waitingFor;

      return {
        pid,
        name: process?.name ?? `PID ${pid}`,
        state: process?.state ?? null,
        heldResources: process ? [...process.heldResources] : [],
        waitingFor: waitingFor?.kind === "resource" ? waitingFor.resourceId : null,
        inCycle: cyclePidSet.has(pid),
      };
    });

  const graphResources: GraphResource[] = [...resources]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((resource) => ({
      id: resource.id,
      name: resource.name,
      holders: [...resource.holders].sort((left, right) => left - right),
      waiters: [...resource.waiters].sort((left, right) => left - right),
      inCycle: cycleResourceSet.has(resource.id),
    }));

  const edges: GraphEdge[] = [];

  for (const resource of graphResources) {
    for (const pid of resource.holders) {
      edges.push({
        kind: "assignment",
        resourceId: resource.id,
        pid,
        inCycle: resource.inCycle && cyclePidSet.has(pid),
      });
    }
    for (const pid of resource.waiters) {
      edges.push({
        kind: "request",
        resourceId: resource.id,
        pid,
        inCycle: resource.inCycle && cyclePidSet.has(pid),
      });
    }
  }

  return {
    processes: graphProcesses,
    resources: graphResources,
    edges,
    detected: deadlock.detected,
    detectedAtTick: deadlock.detectedAtTick,
    freezeUntilTick: deadlock.freezeUntilTick,
    freezeRemaining:
      deadlock.detected && deadlock.freezeUntilTick !== null
        ? Math.max(0, deadlock.freezeUntilTick - tick)
        : 0,
    victimPid: deadlock.victimPid,
    recoveredAtTick: deadlock.recoveredAtTick,
    cyclePids,
    cycleResources,
  };
}

/**
 * Keep every process node on one circle. The radius shrinks with the number of
 * participants so the maximum process count cannot overlap, and labels are
 * suppressed once they would collide.
 */
export function processNodeRadius(count: number): number {
  if (count <= 1) {
    return 14;
  }

  const halfChord = PROCESS_RING_RADIUS * Math.sin(Math.PI / count);

  return Math.max(4.5, Math.min(14, halfChord - 3.5));
}

export function computeGraphLayout(
  processPids: readonly Pid[],
  resourceIds: readonly ResourceId[],
): DeadlockGraphLayout {
  if (
    processPids.length <= DIAMOND_PROCESSES.length &&
    resourceIds.length <= DIAMOND_RESOURCES.length
  ) {
    return {
      processRadius: DIAMOND_PROCESS_RADIUS,
      processPositions: new Map(
        processPids.map((pid, index) => [pid, DIAMOND_PROCESSES[index] as Point]),
      ),
      resourcePositions: new Map(
        resourceIds.map((id, index) => [id, DIAMOND_RESOURCES[index] as Point]),
      ),
    };
  }

  const processRadius = processNodeRadius(processPids.length);
  const processPositions = new Map<Pid, Point>();
  const resourcePositions = new Map<ResourceId, Point>();
  // Even process counts start on the horizontal axis so a two-process cycle
  // forms a readable diamond instead of collapsing onto a vertical line.
  const processStart = processPids.length % 2 === 0 ? 0 : -Math.PI / 2;

  processPids.forEach((pid, index) => {
    const angle = processStart + (index * 2 * Math.PI) / Math.max(1, processPids.length);

    processPositions.set(pid, {
      x: CENTER + PROCESS_RING_RADIUS * Math.cos(angle),
      y: CENTER + PROCESS_RING_RADIUS * Math.sin(angle),
    });
  });

  resourceIds.forEach((id, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(1, resourceIds.length);

    resourcePositions.set(id, {
      x: CENTER + RESOURCE_RING_RADIUS * Math.cos(angle),
      y: CENTER + RESOURCE_RING_RADIUS * Math.sin(angle),
    });
  });

  return { processRadius, processPositions, resourcePositions };
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Trim an edge to the outside of both nodes so arrowheads stop at the rim. */
export function trimSegment(from: Point, to: Point, fromRadius: number, toRadius: number): Segment {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);

  if (length === 0) {
    return { x1: from.x, y1: from.y, x2: to.x, y2: to.y };
  }

  const unitX = dx / length;
  const unitY = dy / length;
  const startPadding = fromRadius + 2;
  const endPadding = toRadius + 3;

  return {
    x1: from.x + unitX * startPadding,
    y1: from.y + unitY * startPadding,
    x2: to.x - unitX * endPadding,
    y2: to.y - unitY * endPadding,
  };
}

function plural(count: number, singular: string, pluralWord: string): string {
  return count === 1 ? singular : pluralWord;
}

/** Plain-language summary used visibly and as the SVG description. */
export function graphSummary(model: DeadlockGraphModel): string {
  if (model.detected) {
    const cycleNames = model.cyclePids.map((pid) => {
      const process = model.processes.find((candidate) => candidate.pid === pid);

      return process ? `PID ${pid} (${process.name})` : `PID ${pid}`;
    });
    const detectedAt = model.detectedAtTick === null ? "" : ` at t=${model.detectedAtTick}`;
    const victim = model.victimPid === null ? "" : ` Victim: PID ${model.victimPid}.`;

    return `Deadlock detected${detectedAt}. ${cycleNames.join(" and ")} ${
      cycleNames.length === 2 ? "wait on each other" : "wait in a circle"
    }.${victim}`;
  }

  const recovery =
    model.recoveredAtTick === null
      ? ""
      : ` Last cycle recovered at t=${model.recoveredAtTick}.${
          model.victimPid === null ? "" : ` Victim: PID ${model.victimPid}.`
        }`;

  if (model.processes.length === 0) {
    return recovery.length > 0
      ? `No deadlock detected.${recovery}`
      : "No resource activity yet. Holders and waiters appear here when processes request a resource.";
  }

  const held = model.resources.filter((resource) => resource.holders.length > 0).length;
  const waiting = model.resources.reduce((total, resource) => total + resource.waiters.length, 0);

  return `No deadlock detected. ${held} of ${model.resources.length} resources held; ${waiting} ${plural(
    waiting,
    "process",
    "processes",
  )} waiting.${recovery}`;
}
