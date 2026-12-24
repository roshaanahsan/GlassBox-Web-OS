import styles from "./SectionNav.module.css";

export const XRAY_SECTIONS = [
  { id: "cpu", label: "CPU" },
  { id: "memory", label: "Memory" },
  { id: "processes", label: "Processes" },
  { id: "log", label: "Log" },
  { id: "deadlock", label: "Deadlock" },
] as const;

export type XRaySectionId = (typeof XRAY_SECTIONS)[number]["id"];

export interface SectionNavProps {
  active: XRaySectionId;
  /** Section that needs attention, marked with a dot and a spoken label. */
  alert: XRaySectionId | null;
  onSelect: (id: XRaySectionId) => void;
}

export function SectionNav({ active, alert, onSelect }: SectionNavProps) {
  return (
    <nav className={styles.nav} aria-label="X-Ray sections">
      {XRAY_SECTIONS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          className={styles.tab}
          aria-current={active === id ? "true" : undefined}
          aria-label={alert === id ? `${label}, needs attention` : undefined}
          data-alert={alert === id ? "true" : undefined}
          onClick={() => onSelect(id)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
