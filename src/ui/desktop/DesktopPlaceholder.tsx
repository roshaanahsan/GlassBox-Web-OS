import { Badge } from "../components/Badge";
import { IconButton } from "../components/IconButton";
import { Panel } from "../components/Panel";
import { Tooltip } from "../components/Tooltip";
import { PanelRightIcon } from "../components/icons";
import styles from "./DesktopPlaceholder.module.css";

export interface DesktopPlaceholderProps {
  xrayOpen: boolean;
  onToggleXRay: () => void;
}

const nextSteps = [
  {
    title: "Runtime provider",
    copy: "One kernel instance, a setTimeout clock driver, and stable snapshot subscriptions.",
  },
  {
    title: "Desktop shell",
    copy: "Boot sequence, window manager, taskbar, and app launcher.",
  },
  {
    title: "X-Ray panels",
    copy: "CPU timeline, memory frames, process states, deadlock graph, and kernel log.",
  },
] as const;

export function DesktopPlaceholder({ xrayOpen, onToggleXRay }: DesktopPlaceholderProps) {
  return (
    <main className={styles.desktop} aria-label="Desktop workspace">
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            GB
          </span>
          <div className={styles.brandCopy}>
            <p className={styles.eyebrow}>GlassBox Web OS</p>
            <h1 className={styles.title}>Desktop</h1>
          </div>
        </div>
        <div className={styles.chromeActions}>
          <Badge tone="info" dot>
            Shell preview
          </Badge>
          <Tooltip label={xrayOpen ? "Hide X-Ray panel" : "Show X-Ray panel"} placement="left">
            <IconButton
              label="Toggle X-Ray panel"
              aria-pressed={xrayOpen}
              variant="secondary"
              onClick={onToggleXRay}
            >
              <PanelRightIcon />
            </IconButton>
          </Tooltip>
        </div>
      </header>

      <div className={styles.canvas}>
        <Panel
          className={styles.hero}
          eyebrow="M0 · Foundation"
          title="A stable shell for the simulation"
          description="The desktop and X-Ray regions are mounted. The runtime, windows, and apps land in the next tasks."
        >
          <ul className={styles.nextSteps}>
            {nextSteps.map((step, index) => (
              <li key={step.title} className={styles.nextStep}>
                <span className={styles.stepIndex} aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className={styles.stepCopy}>
                  <strong className={styles.stepTitle}>{step.title}</strong>
                  <span className={styles.stepText}>{step.copy}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className={styles.heroFooter}>
            <Badge tone="neutral">Kernel offline</Badge>
            <p className={styles.heroNote}>Runtime integration is next</p>
          </div>
        </Panel>
      </div>

      <footer className={styles.statusBar}>
        <span>Kernel: awaiting runtime</span>
        <span>Tick: —</span>
      </footer>
    </main>
  );
}
