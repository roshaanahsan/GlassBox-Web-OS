import { memo, useMemo, useState } from "react";

import { FRAME_COUNT, SWAP_SLOT_COUNT } from "../../shared/constants";
import type {
  FrameSnapshot,
  MemorySnapshot,
  Pid,
  ProcessSnapshot,
  Tick,
} from "../../shared/contracts";
import { pidColor } from "../pid-color";
import styles from "./MemoryBar.module.css";

export interface MemoryBarProps {
  memory: MemorySnapshot;
  processes: readonly ProcessSnapshot[];
}

const FREE_FRAME: Omit<FrameSnapshot, "index"> = {
  ownerPid: null,
  virtualPage: null,
  loadTick: null,
  lastAccessTick: null,
};

/**
 * Always render exactly `FRAME_COUNT` cells, keyed by frame index. The kernel
 * snapshot already carries all frames, but padding here keeps the layout stable
 * if a partial snapshot ever reaches the panel.
 */
function normalizeFrames(frames: readonly FrameSnapshot[]): FrameSnapshot[] {
  const byIndex = new Map<number, FrameSnapshot>();

  for (const frame of frames) {
    if (
      Number.isInteger(frame.index) &&
      frame.index >= 0 &&
      frame.index < FRAME_COUNT
    ) {
      byIndex.set(frame.index, frame);
    }
  }

  return Array.from(
    { length: FRAME_COUNT },
    (_, index) => byIndex.get(index) ?? { index, ...FREE_FRAME },
  );
}

function tickLabel(tick: Tick | null): string {
  return tick === null ? "—" : `t=${tick}`;
}

function describeFrame(
  frame: FrameSnapshot,
  processNames: ReadonlyMap<Pid, string>,
): string {
  if (frame.ownerPid === null) {
    return `Frame ${frame.index}: free`;
  }

  const name = processNames.get(frame.ownerPid);
  const owner = name
    ? `${name} · PID ${frame.ownerPid}`
    : `PID ${frame.ownerPid}`;
  const page = frame.virtualPage === null ? "—" : String(frame.virtualPage);

  return `Frame ${frame.index}: ${owner} · page ${page} · loaded ${tickLabel(
    frame.loadTick,
  )} · accessed ${tickLabel(frame.lastAccessTick)}`;
}

function swapFillPercent(
  swapUsedMB: number,
  swapTotalMB: number,
): number {
  if (swapTotalMB <= 0) {
    return 0;
  }

  const percent = (swapUsedMB / swapTotalMB) * 100;

  return Math.min(100, Math.max(0, Number(percent.toFixed(2))));
}

/**
 * Physical frames, swap pressure, paging counters, and the page-replacement
 * policy. The colour palette is shared with the CPU timeline so the same PID
 * reads the same everywhere in X-Ray.
 */
export const MemoryBar = memo(function MemoryBar({
  memory,
  processes,
}: MemoryBarProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const frames = useMemo(() => normalizeFrames(memory.frames), [memory.frames]);
  const processNames = useMemo(
    () => new Map(processes.map((process) => [process.pid, process.name])),
    [processes],
  );
  const usedFrames = useMemo(
    () => frames.filter((frame) => frame.ownerPid !== null).length,
    [frames],
  );
  const owners = useMemo(() => {
    const pids = new Set<Pid>();

    for (const frame of frames) {
      if (frame.ownerPid !== null) {
        pids.add(frame.ownerPid);
      }
    }

    return [...pids].sort((left, right) => left - right);
  }, [frames]);
  const usedSwapSlots = Math.min(
    SWAP_SLOT_COUNT,
    Math.max(0, SWAP_SLOT_COUNT - memory.swapFreeSlots),
  );
  const fillPercent = swapFillPercent(memory.swapUsedMB, memory.swapTotalMB);
  const activeFrame =
    activeIndex === null ? null : (frames[activeIndex] ?? null);

  return (
    <div className={styles.memory}>
      <div className={styles.topRow}>
        <p className={styles.summary}>
          {usedFrames} / {FRAME_COUNT} frames used · swap {memory.swapUsedMB} /{" "}
          {memory.swapTotalMB} MB
        </p>
        <span
          className={styles.policy}
          aria-label={`Page replacement policy: ${memory.policy}`}
        >
          {memory.policy}
        </span>
      </div>

      <ol
        className={styles.frames}
        aria-label={`Physical memory frames: ${usedFrames} used, ${
          FRAME_COUNT - usedFrames
        } free`}
      >
        {frames.map((frame) => {
          const label = describeFrame(frame, processNames);
          const ownerPid = frame.ownerPid;
          const active = activeFrame?.index === frame.index;

          return (
            <li
              key={frame.index}
              className={styles.frame}
              data-frame={frame.index}
              data-free={ownerPid === null ? "true" : undefined}
              data-active={active ? "true" : undefined}
              style={
                ownerPid === null
                  ? undefined
                  : { backgroundColor: pidColor(ownerPid) }
              }
              tabIndex={0}
              aria-label={label}
              onFocus={() => setActiveIndex(frame.index)}
              onBlur={() => setActiveIndex(null)}
              onMouseEnter={() => setActiveIndex(frame.index)}
              onMouseLeave={(event) => {
                if (document.activeElement !== event.currentTarget) {
                  setActiveIndex(null);
                }
              }}
            >
              <span className={styles.frameIndex} aria-hidden="true">
                {frame.index}
              </span>
            </li>
          );
        })}
      </ol>

      <p className={styles.detail} data-active={activeFrame ? "true" : undefined}>
        {activeFrame
          ? describeFrame(activeFrame, processNames)
          : "Hover or focus a frame to inspect its page."}
      </p>

      <div className={styles.swap}>
        <div className={styles.swapHeader}>
          <span>Swap</span>
          <span>
            {memory.swapUsedMB} / {memory.swapTotalMB} MB
          </span>
        </div>
        <div
          className={styles.swapTrack}
          role="meter"
          aria-label="Swap usage"
          aria-valuemin={0}
          aria-valuemax={memory.swapTotalMB}
          aria-valuenow={memory.swapUsedMB}
          aria-valuetext={`${memory.swapUsedMB} of ${memory.swapTotalMB} MB used; ${memory.swapFreeSlots} of ${SWAP_SLOT_COUNT} slots free`}
        >
          <span
            className={styles.swapFill}
            style={{ width: `${fillPercent}%` }}
          />
        </div>
        <p className={styles.swapMeta}>
          {usedSwapSlots} / {SWAP_SLOT_COUNT} slots used ·{" "}
          {memory.swapFreeSlots} free
        </p>
      </div>

      <dl className={styles.counters} aria-label="Paging counters">
        <div className={styles.counter}>
          <dt className={styles.counterLabel}>Page faults</dt>
          <dd className={styles.counterValue}>{memory.pageFaults}</dd>
        </div>
        <div className={styles.counter}>
          <dt className={styles.counterLabel}>Swapped out</dt>
          <dd className={styles.counterValue}>{memory.swapsOut}</dd>
        </div>
        <div className={styles.counter}>
          <dt className={styles.counterLabel}>Swapped in</dt>
          <dd className={styles.counterValue}>{memory.swapsIn}</dd>
        </div>
        <div className={styles.counter}>
          <dt className={styles.counterLabel}>Fragmentation</dt>
          <dd
            className={styles.counterValue}
            title={`Internal ${memory.internalFragmentationMB} MB; external ${memory.externalFragmentationMB} MB`}
          >
            {memory.internalFragmentationMB} MB
          </dd>
        </div>
      </dl>

      <ul className={styles.legend} aria-label="Frame owner legend">
        <li className={styles.legendItem}>
          <span
            className={styles.swatch}
            data-free="true"
            aria-hidden="true"
          />
          <span>Free</span>
        </li>
        {owners.map((pid) => {
          const name = processNames.get(pid);

          return (
            <li className={styles.legendItem} key={pid}>
              <span
                className={styles.swatch}
                style={{ backgroundColor: pidColor(pid) }}
                aria-hidden="true"
              />
              {name ? <span>{name}</span> : null}
              <span className={styles.legendPid}>PID {pid}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
});
