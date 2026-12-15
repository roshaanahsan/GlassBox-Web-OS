import { useRef } from "react";

import type {
  KernelEvent,
  Pid,
  RuntimeSnapshot,
} from "../../shared/contracts";
import { IconButton } from "../components/IconButton";
import { Tooltip } from "../components/Tooltip";
import { CloseIcon } from "../components/icons";
import { useDialogFocus } from "../components/use-dialog-focus";
import { Controls } from "./Controls";
import type { ControlActions } from "./control-model";
import { CpuTimeline } from "./CpuTimeline";
import { DeadlockGraph } from "./DeadlockGraph";
import { KernelLog } from "./KernelLog";
import { MemoryBar } from "./MemoryBar";
import { ModeBadge } from "./ModeBadge";
import { ProcessStates } from "./ProcessStates";
import { StatsHeader } from "./StatsHeader";
import { XRaySection } from "./XRaySection";
import styles from "./XRayPanel.module.css";

export interface XRayPanelProps {
  snapshot: RuntimeSnapshot;
  actions: ControlActions;
  onClose: () => void;
  /**
   * Below 1024 px the panel overlays the desktop: it becomes a modal dialog,
   * traps Tab, closes on Escape, and returns focus to the opener.
   */
  modal?: boolean;
  /** Newest-last event stream for the kernel log. */
  events?: readonly KernelEvent[];
  /** Optional: bring the window owned by this process to the front. */
  onSelectProcess?: (pid: Pid) => void;
}

function formatSpeed(speed: number): string {
  return `${speed}×`;
}

/**
 * Shell for every observation panel. The header, stats, and footer stay fixed
 * while the section column scrolls; no component in this file reads kernel
 * internals, only the runtime snapshot supplied by the provider.
 */
export function XRayPanel({
  snapshot,
  actions,
  onClose,
  modal = false,
  events,
  onSelectProcess,
}: XRayPanelProps) {
  const { kernel } = snapshot;
  const panelRef = useRef<HTMLElement | null>(null);

  useDialogFocus({
    active: modal,
    containerRef: panelRef,
    onEscape: onClose,
    trap: true,
    initialFocus: "container",
  });

  return (
    <aside
      ref={panelRef}
      className={styles.panel}
      aria-label="X-Ray panel"
      role={modal ? "dialog" : undefined}
      aria-modal={modal ? "true" : undefined}
      aria-busy={kernel.booted ? undefined : "true"}
      tabIndex={modal ? -1 : undefined}
    >
      <header className={styles.chrome}>
        <div className={styles.titleRow}>
          <div className={styles.titleGroup}>
            <p className={styles.eyebrow}>Observer</p>
            <h2 className={styles.title}>X-Ray</h2>
          </div>
          <div className={styles.headerActions}>
            <ModeBadge mode={kernel.mode} activeSyscall={kernel.activeSyscall} />
            <Tooltip label="Close X-Ray panel" placement="left">
              <IconButton label="Close X-Ray panel" variant="ghost" size="sm" onClick={onClose}>
                <CloseIcon />
              </IconButton>
            </Tooltip>
          </div>
        </div>
        <StatsHeader kernel={kernel} />
      </header>

      <div className={styles.body}>
        <XRaySection eyebrow="Scheduler" title="CPU timeline">
          <CpuTimeline
            slices={kernel.cpuTimeline}
            processes={kernel.processes}
            tick={kernel.tick}
          />
        </XRaySection>
        <XRaySection eyebrow="Paging" title="Memory and swap">
          <MemoryBar memory={kernel.memory} processes={kernel.processes} />
        </XRaySection>
        <XRaySection eyebrow="Lifecycle" title="Process states">
          <ProcessStates
            processes={kernel.processes}
            {...(onSelectProcess ? { onSelectProcess } : {})}
          />
        </XRaySection>
        <XRaySection eyebrow="Decisions" title="Kernel log">
          <KernelLog events={events ?? []} />
        </XRaySection>
        <XRaySection eyebrow="Resources" title="Deadlock graph">
          <DeadlockGraph
            processes={kernel.processes}
            resources={kernel.resources}
            deadlock={kernel.deadlock}
            tick={kernel.tick}
          />
        </XRaySection>
        <XRaySection eyebrow="Simulation" title="Controls">
          <Controls snapshot={snapshot} actions={actions} />
        </XRaySection>
      </div>

      <footer className={styles.footer} aria-label="X-Ray status">
        <span>Observer API · v{kernel.contractVersion}</span>
        <span className={styles.footerStatus}>
          <span
            className={styles.statusDot}
            data-state={kernel.booted ? (snapshot.paused ? "paused" : "running") : "booting"}
            aria-hidden="true"
          />
          <span role="status">
            {kernel.booted ? (snapshot.paused ? "Paused" : "Running") : "Booting"}
          </span>
          <span aria-hidden="true">·</span> {formatSpeed(snapshot.speed)} · seq{" "}
          {kernel.lastEventSeq}
        </span>
      </footer>
    </aside>
  );
}
