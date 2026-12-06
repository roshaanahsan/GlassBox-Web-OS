import { Badge } from "../components/Badge";
import { IconButton } from "../components/IconButton";
import { Panel } from "../components/Panel";
import { Tooltip } from "../components/Tooltip";
import { CloseIcon } from "../components/icons";
import styles from "./XRayPlaceholder.module.css";

export interface XRayPlaceholderProps {
  onClose: () => void;
}

export function XRayPlaceholder({ onClose }: XRayPlaceholderProps) {
  return (
    <aside className={styles.panel} aria-label="X-Ray panel">
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <p className={styles.eyebrow}>Observer</p>
          <h2 className={styles.title}>X-Ray</h2>
        </div>
        <div className={styles.headerActions}>
          <Badge tone="neutral" dot>
            Awaiting runtime
          </Badge>
          <Tooltip label="Close X-Ray panel" placement="left">
            <IconButton label="Close X-Ray panel" variant="ghost" size="sm" onClick={onClose}>
              <CloseIcon />
            </IconButton>
          </Tooltip>
        </div>
      </header>

      <div className={styles.body}>
        <Panel title="CPU timeline" eyebrow="Scheduler">
          <p className={styles.emptyCopy}>
            The CPU timeline will render here when the runtime starts publishing snapshots.
          </p>
        </Panel>

        <Panel title="Memory and swap" eyebrow="Paging">
          <p className={styles.emptyCopy}>
            The frame grid, swap slots, FIFO/LRU state, and page-fault counters will render here.
          </p>
        </Panel>

        <Panel title="Process states" eyebrow="Lifecycle">
          <p className={styles.emptyCopy}>
            New, Ready, Running, Waiting, and Done columns will populate from kernel snapshots.
          </p>
        </Panel>

        <Panel title="Kernel log" eyebrow="Decisions">
          <p className={styles.emptyCopy}>
            Narrative decisions will stream here, capped at 200 rows.
          </p>
        </Panel>
      </div>

      <footer className={styles.footer}>
        <span>Observer API only</span>
        <span>No events yet</span>
      </footer>
    </aside>
  );
}
