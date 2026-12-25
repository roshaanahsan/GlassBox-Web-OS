import { useCallback, useRef, useState } from "react";

import type { ChaosKind, KernelEvent, Pid, RuntimeSnapshot } from "../../shared/contracts";
import { IconButton } from "../components/IconButton";
import { CloseIcon } from "../components/icons";
import { useDialogFocus } from "../components/use-dialog-focus";
import { cpuOccupant } from "../cpu-occupant";
import { Controls } from "./Controls";
import type { ControlActions } from "./control-model";
import { CpuStage } from "./CpuStage";
import { CpuTimeline } from "./CpuTimeline";
import { DeadlockGraph } from "./DeadlockGraph";
import { KernelLog } from "./KernelLog";
import { MemoryBar } from "./MemoryBar";
import { ModeBadge } from "./ModeBadge";
import { ProcessStates } from "./ProcessStates";
import { SectionNav, XRAY_SECTIONS, type XRaySectionId } from "./SectionNav";
import { StatsHeader } from "./StatsHeader";
import { XRaySection } from "./XRaySection";
import styles from "./XRayPanel.module.css";

const NO_EVENTS: readonly KernelEvent[] = [];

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

/** Where each chaos scenario plays out, so injecting one brings it into view. */
const CHAOS_SECTION: Readonly<Record<ChaosKind, XRaySectionId>> = {
  "memory-leak": "memory",
  "fork-bomb": "processes",
  "force-deadlock": "deadlock",
};

/**
 * Shell for every observation panel. The readings and the control deck stay
 * fixed while the sections scroll between them; no component here reads kernel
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
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState<XRaySectionId>("cpu");

  useDialogFocus({
    active: modal,
    containerRef: panelRef,
    onEscape: onClose,
    trap: true,
    initialFocus: "container",
  });

  const showSection = useCallback((id: XRaySectionId) => {
    const body = bodyRef.current;
    const section = body?.querySelector<HTMLElement>(`[data-section="${id}"]`);

    setActive(id);

    if (body && section && typeof body.scrollTo === "function") {
      body.scrollTo({ top: section.offsetTop - 8, behavior: "smooth" });
    }
  }, []);

  const handleScroll = useCallback(() => {
    const body = bodyRef.current;

    if (body === null) {
      return;
    }

    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 4;
    const line = body.scrollTop + body.clientHeight * 0.3;
    let current: XRaySectionId = "cpu";

    for (const { id } of XRAY_SECTIONS) {
      const section = body.querySelector<HTMLElement>(`[data-section="${id}"]`);

      if (section !== null && (atEnd || section.offsetTop <= line)) {
        current = id;
      }
    }

    setActive(current);
  }, []);

  const showChaos = useCallback(
    (kind: ChaosKind) => showSection(CHAOS_SECTION[kind]),
    [showSection],
  );

  return (
    <aside
      ref={panelRef}
      className={styles.panel}
      aria-label="X-Ray panel"
      data-pace={snapshot.speed > 2 ? "fast" : "normal"}
      role={modal ? "dialog" : undefined}
      aria-modal={modal ? "true" : undefined}
      aria-busy={kernel.booted ? undefined : "true"}
      tabIndex={modal ? -1 : undefined}
    >
      <header className={styles.chrome}>
        <div className={styles.titleRow}>
          <h2 className={styles.title}>X-Ray</h2>
          <ModeBadge mode={kernel.mode} activeSyscall={kernel.activeSyscall} />
          <IconButton label="Close X-Ray panel" variant="ghost" size="sm" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <StatsHeader kernel={kernel} />
        <SectionNav
          active={active}
          alert={kernel.deadlock.detected ? "deadlock" : null}
          onSelect={showSection}
        />
      </header>

      <div className={styles.body} ref={bodyRef} onScroll={handleScroll}>
        <XRaySection id="cpu" title="CPU timeline">
          <CpuStage
            processes={kernel.processes}
            scheduler={kernel.scheduler}
            occupant={cpuOccupant(kernel)}
          />
          <CpuTimeline
            slices={kernel.cpuTimeline}
            processes={kernel.processes}
            tick={kernel.tick}
          />
        </XRaySection>
        <XRaySection id="memory" title="Memory and swap">
          <MemoryBar memory={kernel.memory} processes={kernel.processes} />
        </XRaySection>
        <XRaySection id="processes" title="Process states">
          <ProcessStates
            processes={kernel.processes}
            {...(onSelectProcess ? { onSelectProcess } : {})}
          />
        </XRaySection>
        <XRaySection id="log" title="Kernel log">
          <KernelLog events={events ?? NO_EVENTS} />
        </XRaySection>
        <XRaySection id="deadlock" title="Deadlock graph">
          <DeadlockGraph
            processes={kernel.processes}
            resources={kernel.resources}
            deadlock={kernel.deadlock}
            tick={kernel.tick}
          />
        </XRaySection>
      </div>

      <section className={styles.deck} aria-label="Controls">
        <Controls snapshot={snapshot} actions={actions} onInjected={showChaos} />
      </section>

      <footer className={styles.footer} aria-label="X-Ray status">
        <span className={styles.footerStatus}>
          <span
            className={styles.statusDot}
            data-state={kernel.booted ? (snapshot.paused ? "paused" : "running") : "booting"}
            aria-hidden="true"
          />
          <span role="status">
            {kernel.booted ? (snapshot.paused ? "Paused" : "Running") : "Booting"}
          </span>
          <span>at {snapshot.speed}×</span>
        </span>
        <span>
          Contract v{kernel.contractVersion}, event seq {kernel.lastEventSeq}
        </span>
      </footer>
    </aside>
  );
}
