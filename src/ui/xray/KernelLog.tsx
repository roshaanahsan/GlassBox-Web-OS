import { memo, useEffect, useMemo, useRef, useState } from "react";

import type { KernelEvent } from "../../shared/contracts";
import { buildLogEntries, filterLogEntries, isNearBottom, KERNEL_LOG_LIMIT } from "./kernel-log";
import type { CategoryFilter, LevelFilter, LogEntry } from "./kernel-log";
import styles from "./KernelLog.module.css";

interface KernelLogProps {
  events: readonly KernelEvent[];
}

const LEVEL_OPTIONS: readonly { value: LevelFilter; label: string }[] = [
  { value: "all", label: "All levels" },
  { value: "info", label: "Info" },
  { value: "warn", label: "Warn" },
  { value: "error", label: "Error" },
];

const CATEGORY_OPTIONS: readonly { value: CategoryFilter; label: string }[] = [
  { value: "all", label: "All categories" },
  { value: "process", label: "Process" },
  { value: "scheduler", label: "Scheduler" },
  { value: "paging", label: "Paging" },
  { value: "resources", label: "Resources" },
  { value: "syscalls", label: "Syscalls" },
  { value: "system", label: "System" },
];

type LogRowProps = Pick<LogEntry, "seq" | "tick" | "level" | "category" | "source" | "message">;

/** Primitive props keep existing rows untouched while new events stream in. */
const LogRow = memo(function LogRow({ seq, tick, level, category, source, message }: LogRowProps) {
  return (
    <li
      className={styles.row}
      data-log-row=""
      data-level={level}
      data-category={category}
      title={`Event ${seq}`}
    >
      <span className={styles.tick}>t={tick}</span>
      <p className={styles.message}>
        {message}{" "}
        <span className={styles.level} data-level={level}>
          {level}
        </span>{" "}
        <span className={styles.source}>{source}</span>
      </p>
    </li>
  );
});

/**
 * Bounded decision trace. The newest events sit at the bottom and the list
 * follows them unless the reader scrolls up; the jump button re-enables
 * following. Filtering happens before the 200-row slice, so the retained
 * event window can narrow to matching rows without growing the DOM.
 */
export const KernelLog = memo(function KernelLog({ events }: KernelLogProps) {
  const [level, setLevel] = useState<LevelFilter>("all");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [following, setFollowing] = useState(true);
  const listRef = useRef<HTMLOListElement>(null);
  const entries = useMemo(() => buildLogEntries(events), [events]);
  const filtered = useMemo(
    () => filterLogEntries(entries, level, category),
    [entries, level, category],
  );
  const visible = useMemo(() => filtered.slice(-KERNEL_LOG_LIMIT), [filtered]);
  const lastSeq = visible.length === 0 ? 0 : (visible[visible.length - 1]?.seq ?? 0);

  useEffect(() => {
    if (!following) {
      return;
    }

    const list = listRef.current;

    if (list !== null) {
      list.scrollTop = list.scrollHeight;
    }
  }, [following, lastSeq, level, category]);

  const jumpToLatest = () => {
    setFollowing(true);

    const list = listRef.current;

    if (list !== null) {
      list.scrollTop = list.scrollHeight;
    }
  };

  return (
    <div className={styles.log}>
      <div className={styles.toolbar}>
        <label className={styles.filter}>
          <span className={styles.filterLabel}>Level</span>
          <select
            className={styles.select}
            value={level}
            onChange={(event) => {
              setLevel(event.target.value as LevelFilter);
              setFollowing(true);
            }}
          >
            {LEVEL_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.filter}>
          <span className={styles.filterLabel}>Category</span>
          <select
            className={styles.select}
            value={category}
            onChange={(event) => {
              setCategory(event.target.value as CategoryFilter);
              setFollowing(true);
            }}
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={styles.meta}>
        <span>
          {visible.length === filtered.length
            ? `${visible.length} events`
            : `latest ${visible.length} of ${filtered.length}`}
        </span>
        <span data-following={following ? "true" : "false"}>
          {following ? "Following" : "Paused"}
        </span>
      </div>

      <ol
        className={styles.rows}
        tabIndex={0}
        ref={listRef}
        onScroll={() => {
          const list = listRef.current;

          if (list === null) {
            return;
          }

          const atBottom = isNearBottom({
            scrollHeight: list.scrollHeight,
            scrollTop: list.scrollTop,
            clientHeight: list.clientHeight,
          });

          setFollowing((current) => (current === atBottom ? current : atBottom));
        }}
        aria-label="Kernel log entries, newest last"
      >
        {visible.length === 0 ? (
          <li className={styles.empty}>
            {entries.length === 0 ? "No decisions logged yet." : "No events match these filters."}
          </li>
        ) : (
          visible.map((item) => (
            <LogRow
              key={item.seq}
              seq={item.seq}
              tick={item.tick}
              level={item.level}
              category={item.category}
              source={item.source}
              message={item.message}
            />
          ))
        )}
      </ol>

      <button type="button" className={styles.jump} onClick={jumpToLatest} disabled={following}>
        Jump to latest
      </button>
    </div>
  );
});
