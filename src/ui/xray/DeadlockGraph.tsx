import { useId, useMemo, useState, type CSSProperties } from "react";

import type {
  DeadlockSnapshot,
  Pid,
  ProcessSnapshot,
  ResourceId,
  ResourceSnapshot,
  Tick,
} from "../../shared/contracts";
import { cx } from "../components/cx";
import { pidColor } from "../pid-color";
import {
  buildDeadlockGraph,
  computeGraphLayout,
  graphSummary,
  GRAPH_VIEW_SIZE,
  PROCESS_LABEL_LIMIT,
  RESOURCE_NODE_HALF_SIZE,
  trimSegment,
  type GraphProcess,
  type GraphResource,
} from "./deadlock-graph";
import styles from "./DeadlockGraph.module.css";

export interface DeadlockGraphProps {
  processes: readonly ProcessSnapshot[];
  resources: readonly ResourceSnapshot[];
  deadlock: DeadlockSnapshot;
  tick: Tick;
}

type ActiveNode = { kind: "process"; pid: Pid } | { kind: "resource"; id: ResourceId };

const GRAPH_CENTER = GRAPH_VIEW_SIZE / 2;

function formatResource(id: ResourceId, resources: ReadonlyMap<ResourceId, GraphResource>): string {
  const resource = resources.get(id);

  return resource ? `${id} (${resource.name})` : id;
}

function processDescription(
  process: GraphProcess,
  resources: ReadonlyMap<ResourceId, GraphResource>,
): string {
  const state = process.state ?? "state unknown";
  const held =
    process.heldResources.length === 0
      ? "holds no resources"
      : `holds ${process.heldResources.map((id) => formatResource(id, resources)).join(", ")}`;
  const waiting =
    process.waitingFor === null
      ? ""
      : `; waits for ${formatResource(process.waitingFor, resources)}`;

  return `PID ${process.pid}, ${process.name}, ${state}; ${held}${waiting}`;
}

function resourceDescription(resource: GraphResource): string {
  const holders =
    resource.holders.length === 0
      ? "free"
      : `held by ${resource.holders.map((pid) => `PID ${pid}`).join(", ")}`;
  const waiters =
    resource.waiters.length === 0
      ? "no waiters"
      : `waiters ${resource.waiters.map((pid) => `PID ${pid}`).join(", ")}`;

  return `${resource.id}, ${resource.name}; ${holders}; ${waiters}`;
}

function activeDescription(
  active: ActiveNode | null,
  processes: ReadonlyMap<Pid, GraphProcess>,
  resources: ReadonlyMap<ResourceId, GraphResource>,
): string | null {
  if (active === null) {
    return null;
  }

  if (active.kind === "process") {
    const process = processes.get(active.pid);

    return process ? processDescription(process, resources) : null;
  }

  const resource = resources.get(active.id);

  return resource ? resourceDescription(resource) : null;
}

function truncateLabel(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength - 3)}...`;
}

/**
 * Fixed circular resource-allocation graph. Processes occupy the outer ring,
 * resources the inner ring, and edges are rebuilt from the snapshot every tick
 * so the drawing can never disagree with holders/waiters.
 */
export function DeadlockGraph({ processes, resources, deadlock, tick }: DeadlockGraphProps) {
  const markerPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const titleId = `${markerPrefix}-title`;
  const [active, setActive] = useState<ActiveNode | null>(null);

  const model = useMemo(
    () => buildDeadlockGraph(processes, resources, deadlock, tick),
    [processes, resources, deadlock, tick],
  );
  const layout = useMemo(
    () =>
      computeGraphLayout(
        model.processes.map((process) => process.pid),
        model.resources.map((resource) => resource.id),
      ),
    [model],
  );
  const processesByPid = useMemo(
    () => new Map(model.processes.map((process) => [process.pid, process])),
    [model],
  );
  const resourcesById = useMemo(
    () => new Map(model.resources.map((resource) => [resource.id, resource])),
    [model],
  );
  const summary = useMemo(() => graphSummary(model), [model]);
  const detail = activeDescription(active, processesByPid, resourcesById);
  const showProcessLabels = model.processes.length <= PROCESS_LABEL_LIMIT;

  return (
    <section className={styles.graph} aria-label="Deadlock graph">
      <div className={styles.statusRow}>
        {model.detected ? (
          <span className={styles.badge}>DEADLOCK</span>
        ) : (
          <span className={styles.clear}>CLEAR</span>
        )}
        {model.detected && model.freezeUntilTick !== null ? (
          <span className={styles.freeze}>
            {model.freezeRemaining > 0
              ? `Freeze ends at t=${model.freezeUntilTick} - ${model.freezeRemaining} ${
                  model.freezeRemaining === 1 ? "tick" : "ticks"
                } left`
              : `Recovery due at t=${model.freezeUntilTick}`}
          </span>
        ) : null}
      </div>

      <p className={styles.summary}>{summary}</p>

      <div className={styles.canvas}>
        <svg
          className={styles.svg}
          viewBox={`0 0 ${GRAPH_VIEW_SIZE} ${GRAPH_VIEW_SIZE}`}
          preserveAspectRatio="xMidYMid meet"
          role="group"
          aria-labelledby={titleId}
        >
          <title id={titleId}>{summary}</title>
          <defs>
            <marker
              id={`${markerPrefix}-assignment`}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="8"
              markerHeight="8"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path className={styles.arrowAssignment} d="M0,0 L8,4 L0,8 Z" />
            </marker>
            <marker
              id={`${markerPrefix}-request`}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="8"
              markerHeight="8"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path className={styles.arrowRequest} d="M0,0 L8,4 L0,8 Z" />
            </marker>
            <marker
              id={`${markerPrefix}-cycle`}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="8"
              markerHeight="8"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path className={styles.arrowCycle} d="M0,0 L8,4 L0,8 Z" />
            </marker>
          </defs>

          <g aria-hidden="true">
            {model.edges.map((edge, index) => {
              const from =
                edge.kind === "assignment"
                  ? layout.resourcePositions.get(edge.resourceId)
                  : layout.processPositions.get(edge.pid);
              const to =
                edge.kind === "assignment"
                  ? layout.processPositions.get(edge.pid)
                  : layout.resourcePositions.get(edge.resourceId);

              if (!from || !to) {
                return null;
              }

              const segment = trimSegment(
                from,
                to,
                edge.kind === "assignment" ? RESOURCE_NODE_HALF_SIZE : layout.processRadius,
                edge.kind === "assignment" ? layout.processRadius : RESOURCE_NODE_HALF_SIZE,
              );
              const marker = edge.inCycle ? "cycle" : edge.kind;

              return (
                <line
                  key={`${edge.kind}-${edge.resourceId}-${edge.pid}-${index}`}
                  className={cx(
                    styles.edge,
                    edge.kind === "assignment" ? styles.assignment : styles.request,
                    edge.inCycle && styles.cycleEdge,
                  )}
                  x1={segment.x1}
                  y1={segment.y1}
                  x2={segment.x2}
                  y2={segment.y2}
                  markerEnd={`url(#${markerPrefix}-${marker})`}
                  vectorEffect="non-scaling-stroke"
                  data-edge={edge.kind}
                  data-resource={edge.resourceId}
                  data-pid={edge.pid}
                  data-cycle={edge.inCycle ? "true" : undefined}
                />
              );
            })}
          </g>

          <g>
            {model.resources.map((resource) => {
              const position = layout.resourcePositions.get(resource.id);

              if (!position) {
                return null;
              }

              const description = resourceDescription(resource);
              const isActive = active?.kind === "resource" && active.id === resource.id;

              return (
                <g
                  key={resource.id}
                  className={styles.node}
                  transform={`translate(${position.x} ${position.y})`}
                  tabIndex={0}
                  focusable="true"
                  role="img"
                  aria-label={description}
                  data-node="resource"
                  data-resource={resource.id}
                  data-cycle={resource.inCycle ? "true" : undefined}
                  data-active={isActive ? "true" : undefined}
                  onMouseEnter={() => setActive({ kind: "resource", id: resource.id })}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive({ kind: "resource", id: resource.id })}
                  onBlur={() => setActive(null)}
                >
                  <title>{description}</title>
                  <rect
                    className={styles.resourceNode}
                    data-cycle={resource.inCycle ? "true" : undefined}
                    x={-RESOURCE_NODE_HALF_SIZE}
                    y={-RESOURCE_NODE_HALF_SIZE}
                    width={RESOURCE_NODE_HALF_SIZE * 2}
                    height={RESOURCE_NODE_HALF_SIZE * 2}
                    rx={5}
                  />
                  <text className={styles.resourceId} y={3.5}>
                    {resource.id}
                  </text>
                </g>
              );
            })}

            {model.processes.map((process) => {
              const position = layout.processPositions.get(process.pid);

              if (!position) {
                return null;
              }

              const description = processDescription(process, resourcesById);
              const isActive = active?.kind === "process" && active.pid === process.pid;
              const nodeStyle = {
                "--node-color": pidColor(process.pid),
              } as CSSProperties;

              return (
                <g
                  key={process.pid}
                  className={styles.node}
                  transform={`translate(${position.x} ${position.y})`}
                  tabIndex={0}
                  focusable="true"
                  role="img"
                  aria-label={description}
                  data-node="process"
                  data-pid={process.pid}
                  data-cycle={process.inCycle ? "true" : undefined}
                  data-active={isActive ? "true" : undefined}
                  onMouseEnter={() => setActive({ kind: "process", pid: process.pid })}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive({ kind: "process", pid: process.pid })}
                  onBlur={() => setActive(null)}
                >
                  <title>{description}</title>
                  <circle
                    className={styles.processNode}
                    data-cycle={process.inCycle ? "true" : undefined}
                    r={layout.processRadius}
                    style={nodeStyle}
                  />
                  {layout.processRadius >= 9 ? (
                    <text className={styles.processPid} y={3}>
                      {process.pid}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>

          <g aria-hidden="true" className={styles.labels}>
            {model.resources.map((resource) => {
              const position = layout.resourcePositions.get(resource.id);

              if (!position) {
                return null;
              }

              const dx = position.x - GRAPH_CENTER;
              const dy = position.y - GRAPH_CENTER;
              const distance = Math.hypot(dx, dy) || 1;
              const labelDistance = RESOURCE_NODE_HALF_SIZE + 10;
              const anchor = dx > 8 ? "start" : dx < -8 ? "end" : "middle";

              return (
                <text
                  key={resource.id}
                  className={styles.resourceLabel}
                  x={position.x + (dx / distance) * labelDistance}
                  y={position.y + (dy / distance) * labelDistance + 3.5}
                  textAnchor={anchor}
                >
                  {resource.name}
                </text>
              );
            })}

            {showProcessLabels
              ? model.processes.map((process) => {
                  const position = layout.processPositions.get(process.pid);

                  if (!position) {
                    return null;
                  }

                  const labelY =
                    position.y <= GRAPH_VIEW_SIZE / 2
                      ? position.y - layout.processRadius - 7
                      : position.y + layout.processRadius + 12;

                  return (
                    <text
                      key={process.pid}
                      className={styles.processLabel}
                      x={Math.min(GRAPH_VIEW_SIZE - 28, Math.max(28, position.x))}
                      y={labelY}
                      textAnchor="middle"
                      data-label-pid={process.pid}
                    >
                      {truncateLabel(process.name, 12)}
                    </text>
                  );
                })
              : null}
          </g>
        </svg>
      </div>

      {model.detected && model.cyclePids.length > 0 ? (
        <ul className={styles.relations} aria-label="Deadlock cycle">
          {model.cyclePids.map((pid) => {
            const process = processesByPid.get(pid);

            if (!process) {
              return null;
            }

            const held =
              process.heldResources.length === 0
                ? "no resources"
                : process.heldResources.map((id) => formatResource(id, resourcesById)).join(", ");
            const waiting =
              process.waitingFor === null
                ? ""
                : `, waits for ${formatResource(process.waitingFor, resourcesById)}`;

            return (
              <li key={pid}>
                PID {pid} {process.name} holds {held}
                {waiting}.
              </li>
            );
          })}
        </ul>
      ) : null}

      <p className={styles.detail} aria-live="polite">
        {detail ?? "Focus or hover a node for details."}
      </p>

      <ul className={styles.legend} aria-label="Deadlock graph legend">
        <li className={styles.legendItem}>
          <span className={styles.legendProcess} aria-hidden="true" />
          <span>Process</span>
        </li>
        <li className={styles.legendItem}>
          <span className={styles.legendResource} aria-hidden="true" />
          <span>Resource</span>
        </li>
        <li className={styles.legendItem}>
          <span className={styles.legendAssignment} aria-hidden="true" />
          <span>Held</span>
        </li>
        <li className={styles.legendItem}>
          <span className={styles.legendRequest} aria-hidden="true" />
          <span>Requested</span>
        </li>
        <li className={styles.legendItem}>
          <span className={styles.legendCycle} aria-hidden="true" />
          <span>Cycle</span>
        </li>
      </ul>
    </section>
  );
}
